import {
  Injectable,
  NotFoundException,
  Inject,
  forwardRef,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  Between,
  Repository,
  In,
  FindOptionsWhere,
  IsNull,
  Not,
} from 'typeorm';
import { IntegrationWhatsappService } from '@modules/integrations/whatsapp/whatsapp.service';
import {
  Ticket,
  TicketChannel as TicketChannelEnum,
  TicketPriorityLevel,
  TicketStatus,
} from '@entities/ticket.entity';
import {
  TicketMessage,
  TicketMessageSender,
  TicketMessageType,
} from '@entities/ticket-message.entity';
import { WhatsappWebhookDto } from '@modules/webhook/dto/handle-incoming-message.dto';
import { CompaniesService } from '@modules/companies/companies.service';
import { CustomersService } from '@modules/customers/customers.service';
import { CreateCustomerDto } from '@modules/customers/dto/create-customer.dto';
import { HttpService } from '@nestjs/axios';
import { lastValueFrom } from 'rxjs';
import { CreateAITicketMessageDto } from './dto/create-ai-ticket-message.dto';
import { AgentsService } from '@modules/agents/agents.service';
import { ChatGateway } from '@gateway/chat.gateway';
import { ChangeTicketStatusDto } from './dto/change-ticket-status.dto';
import { User, UserRole } from '@entities/user.entity';
import { UsersService } from '@modules/users/users.service';
import { SendMessageDto } from './dto/send-message.dto';
import { TeamsService } from '@modules/teams/teams.service';
import { OpenAIService } from '@modules/integrations/openai/openai.service';
import { OpenAIChatMessage } from '@utils/types/openai.types';
import { GetAnalyticsDto } from '@modules/analytics/dto/get-analytics.dto';
import { Customer } from '@entities/customer.entity';
import { WorkflowsService } from '@modules/workflows/workflows.service';
import { Workflow } from '@entities/workflow.entity';
import { TransferTicketDto } from './dto/transfer-ticket.dto';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { UpdateTicketDto } from './dto/update-ticket.dto';
import { FindAllTicketsDto } from './dto/find-all-tickets.dto';
import { IntegrationsService } from '@modules/integrations/integrations.service';
import { IntegrationType } from '@entities/integration.entity';
import { SubscriptionService } from '@modules/subscription/subscription.service';
import { Feature } from '@entities/usage-tracking.entity';
import { UploadFileDto } from '@modules/teams/dto/upload-image.dto';
import { S3Service } from '@config/s3.service';
import { EnumS3Bucket } from '@constants/enum-aws.const';
import { CreateInstanceResponse } from '@utils/types/whatsapp-api.types';
import { CreateTicketDto } from './dto/create-ticket.dto';
import { DeepSeekService } from '@modules/integrations/deepseek/deepseek.service';

interface MessageData {
  content: string;
  type: TicketMessageType;
  mediaUrl?: string;
}

interface MessageBuffer {
  messages: MessageData[];
  timer: NodeJS.Timeout;
  customerId: number;
  companyId: number;
  channel: string;
  customerName: string;
  customerPhone: string;
  newCustomer: boolean;
  customer: Customer;
  workflow: Workflow;
  senderIdentifier: string;
}

@Injectable()
export class TicketsService {
  private readonly logger = new Logger(TicketsService.name);
  private messageBuffers: Map<string, MessageBuffer> = new Map();
  private readonly BUFFER_TIMEOUT = 15000; // 15 segundos

  constructor(
    @InjectRepository(Ticket)
    private readonly ticketRepository: Repository<Ticket>,
    @InjectRepository(TicketMessage)
    private readonly ticketMessageRepository: Repository<TicketMessage>,
    private readonly customersService: CustomersService,
    private readonly companiesService: CompaniesService,
    private readonly agentsService: AgentsService,
    private readonly usersService: UsersService,
    private readonly httpService: HttpService,
    private readonly chatGateway: ChatGateway,
    private readonly teamsService: TeamsService,
    private readonly llmService: OpenAIService,
    @Inject(forwardRef(() => WorkflowsService))
    private readonly workflowsService: WorkflowsService,
    private readonly s3Service: S3Service,
    private readonly eventEmitter: EventEmitter2,
    private readonly integrationsService: IntegrationsService,
    private readonly subscriptionService: SubscriptionService,
    private readonly whatsappService: IntegrationWhatsappService,
    private readonly deepSeekService: DeepSeekService,
  ) {}

  /**
   * Lida com uma mensagem recebida pelo WhatsApp
   * @param createTicketMessageDto Dados da mensagem
   */
  async handleIncomingMessage(
    createTicketMessageDto: WhatsappWebhookDto,
  ): Promise<void> {
    const workflow =
      await this.workflowsService.findOneWorkflowByChannelIdentifier(
        createTicketMessageDto.entry[0].changes[0].value.metadata
          .display_phone_number,
      );

    if (!workflow) {
      throw new NotFoundException('Workflow not found');
    }

    let customer = await this.customersService.findOneByPhone(
      createTicketMessageDto.entry[0].changes[0].value.messages[0].from,
      workflow.companyId,
    );

    if (!customer) {
      customer = await this.customersService.create({
        phone:
          createTicketMessageDto.entry[0].changes[0].value.messages[0].from,
        name: createTicketMessageDto.entry[0].changes[0].value.contacts[0]
          .profile.name,
        companyId: workflow.companyId,
      } as CreateCustomerDto);
    }

    const messageData =
      createTicketMessageDto.entry[0].changes[0].value.messages[0];
    let message: string;

    // Verifica o tipo de mensagem recebida
    let messageObj: MessageData;
    let ratingFromList: number | null = null;
    let replyToMessageId: string | null = null;
    if (messageData.type === 'audio' && messageData.audio) {
      const audioResult = await this.processAudioMessage(
        messageData.audio.id,
        customer.id,
        createTicketMessageDto.entry[0].changes[0].value.contacts[0].profile
          .name,
        createTicketMessageDto.entry[0].changes[0].value.messages[0].from,
        workflow.companyId,
      );

      messageObj = {
        content: audioResult.transcription,
        type: TicketMessageType.AUDIO,
        mediaUrl: audioResult.s3AudioUrl,
      };

      message = audioResult.transcription;
    } else if (messageData.type === 'image' && messageData.image) {
      const imageResult = await this.processImageMessage(
        messageData.image.id,
        customer.id,
        createTicketMessageDto.entry[0].changes[0].value.contacts[0].profile
          .name,
        createTicketMessageDto.entry[0].changes[0].value.messages[0].from,
        workflow.companyId,
        messageData.image.mime_type,
        messageData.image.caption,
      );

      messageObj = {
        content: imageResult.caption,
        type: TicketMessageType.IMAGE,
        mediaUrl: imageResult.s3ImageUrl,
      };

      message = imageResult.caption;
    } else if (messageData.type === 'text' && messageData.text) {
      message = messageData.text.body;
      messageObj = {
        content: message,
        type: TicketMessageType.TEXT,
      };
    } else if (
      messageData.type === 'interactive' &&
      messageData.interactive?.type === 'list_reply'
    ) {
      message = messageData.interactive.list_reply?.title || '';
      messageObj = {
        content: message,
        type: TicketMessageType.TEXT,
      };
      ratingFromList = this.extractRatingFromListReplyId(
        messageData?.interactive?.list_reply?.id || '',
      );
      replyToMessageId = messageData.context?.id ?? null;
    } else {
      throw new Error('Tipo de mensagem não suportado');
    }

    // Verifica se é uma avaliação (número de 1 a 5)
    const isRating = ratingFromList ?? this.isRatingMessage(message);
    if (isRating) {
      let ticketToRate: Ticket | null = null;
      if (replyToMessageId) {
        ticketToRate = await this.ticketRepository.findOne({
          where: { ratingRequestMessageId: replyToMessageId },
          relations: ['customer', 'agent'],
        });
      } else {
        ticketToRate = await this.findRecentClosedTicketWithoutScore(
          customer.id,
          workflow.companyId,
        );
      }

      if (ticketToRate) {
        await this.updateTicketScore(
          ticketToRate.id,
          isRating,
          ticketToRate.companyId,
        );
        await this.sendRatingConfirmationMessage(ticketToRate, isRating);
        return;
      }
    }

    const bufferKey = `${customer.id}-${workflow.companyId}`;

    if (this.messageBuffers.has(bufferKey)) {
      const buffer = this.messageBuffers.get(bufferKey);
      if (buffer) {
        buffer.messages.push(messageObj);
        clearTimeout(buffer.timer);
        buffer.timer = setTimeout(() => {
          this.processBufferedMessages(bufferKey);
        }, this.BUFFER_TIMEOUT);
      }
    } else {
      const buffer: MessageBuffer = {
        messages: [messageObj],
        timer: setTimeout(() => {
          this.processBufferedMessages(bufferKey);
        }, this.BUFFER_TIMEOUT),
        customerId: customer.id,
        customer: customer,
        companyId: workflow.companyId,
        workflow: workflow,
        senderIdentifier:
          createTicketMessageDto.entry[0].changes[0].value.metadata
            .display_phone_number,
        channel:
          createTicketMessageDto.entry[0].changes[0].value.messaging_product,
        customerName:
          createTicketMessageDto.entry[0].changes[0].value.contacts[0].profile
            .name,
        customerPhone:
          createTicketMessageDto.entry[0].changes[0].value.messages[0].from,
        newCustomer: false,
      };
      this.messageBuffers.set(bufferKey, buffer);
    }
  }

  /**
   * Obtém todos os tickets
   * @param currentUser Usuário atual
   * @returns Tickets
   */
  async findAllTickets(
    currentUser: User,
    findAllTicketsDto: FindAllTicketsDto,
  ) {
    let { limit, page } = findAllTicketsDto;
    const { search } = findAllTicketsDto;
    if (!page) page = '1';
    if (!limit) limit = '1000';
    const skip = (Number(page) - 1) * Number(limit);

    const queryBuilder = this.ticketRepository.createQueryBuilder('ticket');

    queryBuilder
      .leftJoinAndSelect('ticket.customer', 'customer')
      .leftJoinAndSelect('ticket.company', 'company')
      .leftJoinAndSelect('ticket.ticketMessages', 'ticketMessages')
      .leftJoinAndSelect('ticket.area', 'area')
      .leftJoinAndSelect('ticket.agent', 'agent')
      .leftJoinAndSelect('ticket.user', 'user');

    queryBuilder.andWhere('ticket.companyId = :companyId', {
      companyId: currentUser.companyId,
    });

    if (search) {
      queryBuilder.andWhere('customer.name Like :search', {
        search: `%${search}%`,
      });
    }

    if (currentUser.role === UserRole.USER) {
      queryBuilder.andWhere(
        'ticket.userId = :currentUserId AND ticket.areaId IS NULL AND ticket.agentId IS NULL',
        { currentUserId: currentUser.id },
      );
    } else if (currentUser.role === UserRole.MANAGER) {
      if (currentUser.areaId && currentUser.id) {
        queryBuilder.andWhere(
          '(ticket.areaId = :areaId OR ticket.userId = :currentUserId)',
          { areaId: currentUser.areaId, currentUserId: currentUser.id },
        );
      }
    }

    queryBuilder.orderBy('ticket.createdAt', 'DESC');
    queryBuilder.skip(skip).take(Number(limit));

    const tickets = await queryBuilder.getManyAndCount();

    return {
      tickets: tickets[0],
      total: tickets[1],
      totalPages: Math.ceil(tickets[1] / Number(limit)),
    };
  }

  /**
   * Cria uma mensagem para um ticket
   * @param createAITicketMessage Dados da mensagem
   */
  async createAITicketMessage(
    createAITicketMessage: CreateAITicketMessageDto,
  ): Promise<void> {
    const ticket = await this.ticketRepository.findOne({
      where: {
        id: createAITicketMessage.ticketId,
      },
      relations: ['agent', 'customer', 'company'],
    });

    if (!ticket) {
      throw new NotFoundException('Ticket not found');
    }

    try {
      await this.sendMessageToWhatsapp(
        ticket,
        createAITicketMessage.content,
        ticket.agent.name,
      );

      const ticketMessage = this.ticketMessageRepository.create({
        senderIdentifier: createAITicketMessage.senderIdentifier,
        message: createAITicketMessage.content,
        ticketId: createAITicketMessage.ticketId,
        senderName: ticket.agent.name,
        senderType: TicketMessageSender.AI,
        messageType: TicketMessageType.TEXT,
      });
      this.chatGateway.emitNewMessage(ticket.companyId, {
        ...ticketMessage,
        createdAt: new Date(),
      });
      await this.ticketMessageRepository.save(ticketMessage);
    } catch (error) {
      console.error(
        'Erro ao enviar mensagem para WhatsApp:',
        error.response?.data || error.message,
      );
      throw new Error('Falha ao enviar mensagem pelo WhatsApp.');
    }
  }

  /**
   * Obtém as mensagens de um ticket
   * @param ticketId ID do ticket
   * @returns Mensagens do ticket
   */
  async findMessagesByTicket(ticketId: number): Promise<TicketMessage[]> {
    return await this.ticketMessageRepository.find({
      where: { ticketId },
      order: { createdAt: 'ASC' },
    });
  }

  /**
   * Busca ticket aberto (AI/IN_PROGRESS) por telefone
   */
  async findOpenTicketByPhone(
    companyId: number,
    customerPhone: string,
  ): Promise<Ticket | null> {
    const customer = await this.customersService.findOneByPhone(
      customerPhone,
      companyId,
    );
    if (!customer) return null;
    return await this.ticketRepository.findOne({
      where: {
        customerId: customer.id,
        companyId,
        status: In([TicketStatus.AI, TicketStatus.IN_PROGRESS]),
      },
      relations: ['customer', 'ticketMessages'],
      order: { updatedAt: 'DESC' },
    });
  }

  /**
   * Altera o status de um ticket
   * @param changeTicketStatusDto Dados da alteração do status
   * @param currentUser Usuário atual
   * @param ticketId ID do ticket
   * @returns Ticket atualizado
   */
  async changeTicketStatus(
    changeTicketStatusDto: ChangeTicketStatusDto,
    currentUser: User,
    ticketId: number,
  ): Promise<Ticket> {
    const ticket = await this.ticketRepository.findOne({
      where: {
        id: ticketId,
        companyId: currentUser.companyId,
      },
      relations: ['customer', 'agent'],
    });

    if (!ticket) {
      throw new NotFoundException('Ticket not found');
    }

    const oldStatus = ticket.status;
    const messageContent = await this.chooseMessageToSendWhenTicketIsChanged(
      changeTicketStatusDto,
      currentUser,
    );

    const whatsappPayload = {
      messaging_product: 'whatsapp',
      to: ticket.customer.phone,
      type: 'text',
      text: {
        body: messageContent,
      },
    };

    try {
      await lastValueFrom(
        this.httpService.post(
          `https://graph.facebook.com/v19.0/${process.env.META_PHONE_NUMBER_ID}/messages`,
          whatsappPayload,
          {
            headers: {
              Authorization: `Bearer ${process.env.META_ACESS_TOKEN}`,
              'Content-Type': 'application/json',
            },
          },
        ),
      );

      const ticketMessage = this.ticketMessageRepository.create({
        message: messageContent,
        ticketId: ticket.id,
        senderName: ticket.agent?.name || currentUser?.name,
        senderType: TicketMessageSender.AI,
        senderIdentifier: 'OMNIFY',
        messageType: TicketMessageType.TEXT,
      });
      this.chatGateway.emitNewMessage(ticket.companyId, ticketMessage);
      await this.ticketMessageRepository.save(ticketMessage);
    } catch (error) {
      console.error(
        'Erro ao enviar mensagem para WhatsApp:',
        error.response?.data || error.message,
      );
      throw new Error('Falha ao enviar mensagem pelo WhatsApp.');
    }

    // Atualizar propriedades do ticket
    ticket.status = changeTicketStatusDto.status;
    if (changeTicketStatusDto.userId) {
      ticket.userId = changeTicketStatusDto.userId;
      ticket.lastMessageAt = new Date();
    }
    if (changeTicketStatusDto.priorityLevel) {
      ticket.priorityLevel = changeTicketStatusDto.priorityLevel;
    }

    if (changeTicketStatusDto.status === TicketStatus.CLOSED) {
      ticket.closedAt = new Date();
    }

    const updatedTicket = await this.ticketRepository.save(ticket);

    if (changeTicketStatusDto.status === TicketStatus.CLOSED) {
      await this.sendRatingRequestMessage(updatedTicket);
    }

    // Emitir evento de mudança de status
    this.eventEmitter.emit('ticket.status.changed', {
      ticketId: updatedTicket.id,
      companyId: updatedTicket.companyId,
      newStatus: changeTicketStatusDto.status,
      oldStatus: oldStatus,
      changedByUserName: currentUser?.name,
      messageSentToCustomer: messageContent,
      freshdeskTicketId: updatedTicket.freshdeskTicketId,
      newPriorityLevel: changeTicketStatusDto.priorityLevel,
    });

    return updatedTicket;
  }

  /**
   * Processa sugestões da OpenAI e envia via gateway
   * @param companyId ID da empresa
   * @param ticketId ID do ticket
   * @param messageId ID da mensagem
   * @param messages Mensagens do ticket
   * @returns void
   */
  private async processSuggestionsAsync(
    companyId: number,
    ticketId: number,
    messageId: number,
    messages: TicketMessage[],
  ): Promise<void> {
    try {
      const suggestions = await this.deepSeekService.generateSuggestions(messages);

      let processedSuggestions: string[] = [];
      if (suggestions) {
        const suggestionLines = suggestions
          .split('\n')
          .filter((line) => line.trim());
        const suggestionPattern = /^\d+\.\s*(.+)$/;

        processedSuggestions = suggestionLines
          .map((line) => {
            const match = line.match(suggestionPattern);
            return match && match[1] ? match[1].trim() : null;
          })
          .filter((suggestion) => suggestion !== null) as string[];
      }

      if (processedSuggestions.length > 0) {
        this.chatGateway.emitSuggestions(companyId, {
          ticketId,
          messageId,
          suggestions: processedSuggestions,
        });
      }
    } catch (error) {
      console.error('Erro ao gerar sugestões:', error);
    }
  }

  /**
   * Envia uma mensagem para um ticket
   * @param ticketId ID do ticket
   * @param sendMessageDto Dados da mensagem
   * @param currentUser Usuário atual
   * @returns Mensagem enviada
   */
  async sendMessage(
    ticketId: number,
    sendMessageDto: SendMessageDto,
    currentUser: User,
  ): Promise<TicketMessage> {
    const ticket = await this.ticketRepository.findOne({
      where: { id: ticketId },
      relations: ['customer', 'agent', 'ticketMessages'],
    });

    if (!ticket) {
      throw new NotFoundException('Ticket not found');
    }

    const ticketMessage = {
      message: sendMessageDto.message,
      senderName: currentUser?.name || undefined,
      ticketId,
      senderType: TicketMessageSender.USER,
      senderIdentifier: 'OMNIFY',
      messageType: TicketMessageType.TEXT,
      apiId: undefined as string | undefined,
    };

    const whatsappApiResponse = await this.sendMessageToWhatsapp(
      ticket,
      sendMessageDto.message,
      currentUser?.name || undefined,
    );

    ticketMessage.apiId = whatsappApiResponse?.key?.id;

    const ticketMessageEntity =
      this.ticketMessageRepository.create(ticketMessage);
    await this.ticketMessageRepository.save(ticketMessageEntity);

    this.chatGateway.emitNewMessage(ticket.companyId, ticketMessageEntity);

    setImmediate(() => {
      this.processSuggestionsAsync(
        ticket.companyId,
        ticketId,
        ticketMessageEntity.id,
        ticket.ticketMessages,
      );

      this.processPriorityLevelAsync(
        ticket.companyId,
        ticketId,
        ticketMessageEntity.id,
        ticket.ticketMessages,
      );
    });

    return ticketMessageEntity;
  }

  async sendImageMessage(
    ticketId: number,
    file: UploadFileDto,
    currentUser: User,
  ): Promise<TicketMessage> {
    const ticket = await this.ticketRepository.findOne({
      where: { id: ticketId },
      relations: ['customer'],
    });

    if (!ticket) {
      throw new NotFoundException('Ticket not found');
    }

    // Upload da imagem para S3
    const s3ImageUrl = await this.s3Service.uploadFile(
      file,
      EnumS3Bucket.WHATSAPP_IMAGES,
    );

    // Converter imagem para base64 para envio via WhatsApp API
    const imageBase64 = file.buffer.toString('base64');

    // Enviar via WhatsApp API da Evolution
    const response = await this.sendImageToWhatsappApi(
      ticket,
      imageBase64,
      file.originalname || 'image.jpg',
      file.mimetype || 'image/jpeg',
      currentUser?.name,
    );

    const ticketMessage = this.ticketMessageRepository.create({
      message: s3ImageUrl,
      senderName: currentUser?.name,
      ticketId,
      senderType: TicketMessageSender.USER,
      senderIdentifier: 'OMNIFY',
      messageType: TicketMessageType.IMAGE,
      apiId: response?.key?.id, // Salvar o ID da API
    });

    await this.ticketMessageRepository.save(ticketMessage);
    this.chatGateway.emitNewMessage(ticket.companyId, ticketMessage);

    return ticketMessage;
  }

  /**
   * Obtém os dados de análise de tickets
   * @param getAnalyticsDto Dados de análise
   * @param companyId ID da empresa
   * @param closeTicket Se o ticket deve ser fechado
   * @returns Dados de análise
   */
  async getTicketsAnalytics(
    getAnalyticsDto: GetAnalyticsDto,
    companyId: number,
    closeTicket: boolean = false,
  ) {
    // Garantir que ambas as datas tenham valores válidos
    if (!getAnalyticsDto.startDate) {
      getAnalyticsDto.startDate = new Date(
        Date.now() - 7 * 24 * 60 * 60 * 1000,
      ).toISOString();
    }

    if (!getAnalyticsDto.endDate) {
      getAnalyticsDto.endDate = new Date(Date.now()).toISOString();
    }

    const where = {
      companyId,
      createdAt: Between(
        new Date(getAnalyticsDto.startDate),
        new Date(getAnalyticsDto.endDate),
      ),
    };

    if (getAnalyticsDto.teamId) {
      where['areaId'] = parseInt(getAnalyticsDto.teamId);
    }

    if (closeTicket) {
      where['status'] = TicketStatus.CLOSED;
    }

    const tickets = await this.ticketRepository.find({
      where,
      relations: {
        company: true,
        customer: true,
        ticketMessages: true,
        area: true,
      },
      order: {
        createdAt: 'DESC',
      },
    });

    const previousPeriodStart = new Date(getAnalyticsDto.startDate);
    previousPeriodStart.setDate(
      previousPeriodStart.getDate() -
        new Date(getAnalyticsDto.startDate).getDate(),
    );
    const previousPeriodEnd = new Date(getAnalyticsDto.endDate);
    previousPeriodEnd.setDate(
      previousPeriodEnd.getDate() - new Date(getAnalyticsDto.endDate).getDate(),
    );

    const previousPeriodWhere = {
      companyId,
      status: TicketStatus.CLOSED,
      createdAt: Between(previousPeriodStart, previousPeriodEnd),
    };

    if (getAnalyticsDto.teamId) {
      previousPeriodWhere['areaId'] = parseInt(getAnalyticsDto.teamId);
    }

    const previousPeriodTickets = await this.ticketRepository.find({
      where: previousPeriodWhere,
    });

    return {
      tickets,
      previousPeriodTickets,
    };
  }

  /**
   * Calcula o tempo médio de resolução de tickets humanos
   * @param companyId ID da empresa
   * @param startDate Data de início
   * @param endDate Data de fim
   * @returns Tempo médio de resolução de tickets humanos
   */
  async calculateAverageHumanResolutionTime(
    companyId: number,
    startDate: Date,
    endDate: Date,
    teamId?: string,
  ) {
    const where = {
      companyId,
      status: TicketStatus.CLOSED,
      agentId: Not(IsNull()), // Tickets COM agente (resolução humana)
      createdAt: Between(startDate, endDate),
    };

    if (teamId) {
      where['areaId'] = parseInt(teamId);
    }

    const tickets = await this.ticketRepository.find({
      where,
    });

    if (tickets.length === 0) {
      return 0;
    }

    // Calcular o tempo médio de resolução de tickets humanos em minutos
    const totalTimeMs = tickets.reduce((acc, ticket) => {
      if (ticket.closedAt && ticket.createdAt) {
        const timeMs = ticket.closedAt.getTime() - ticket.createdAt.getTime();
        return acc + timeMs;
      }
      return acc;
    }, 0);

    // Converter de milissegundos para minutos e arredondar
    const averageTimeMinutes = totalTimeMs / tickets.length / (1000 * 60);
    return Math.round(averageTimeMinutes);
  }

  /**
   * Transfere um ticket para um novo agente ou equipe
   * @param transferTicketDto Dados da transferência
   * @param currentUser Usuário atual
   * @param ticketId ID do ticket
   * @param whatsappApi Se é para enviar para o WhatsApp API
   */
  async transferTicket(
    transferTicketDto: TransferTicketDto,
    currentUser: User,
    ticketId: number,
  ) {
    let updateQuery = this.ticketRepository
      .createQueryBuilder()
      .update(Ticket)
      .where('id = :ticketId', { ticketId });

    const messageContent = await this.chooseMessageToSendWhenTicketIsChanged(
      transferTicketDto,
      currentUser,
    );

    if (transferTicketDto.userId) {
      const user = await this.usersService.findOneById(
        transferTicketDto.userId,
        currentUser.companyId,
      );
      if (!user) {
        throw new NotFoundException('User not found');
      }

      // Transferir para usuário: limpar area e agent, definir user
      updateQuery = updateQuery.set({
        userId: user.id,
        areaId: () => 'NULL',
        agentId: () => 'NULL',
        priorityLevel: transferTicketDto.priorityLevel,
        status: TicketStatus.IN_PROGRESS,
      });
    } else if (transferTicketDto.teamId) {
      const team = await this.teamsService.findOneById(
        transferTicketDto.teamId,
        currentUser.companyId,
      );
      if (!team) {
        throw new NotFoundException('Team not found');
      }

      // Transferir para área: limpar user e agent, definir area
      updateQuery = updateQuery.set({
        areaId: team.id,
        userId: () => 'NULL',
        agentId: () => 'NULL',
        priorityLevel: transferTicketDto.priorityLevel,
        status: TicketStatus.IN_PROGRESS,
      });
    } else if (transferTicketDto.agentId) {
      const agent = await this.agentsService.findOneById(
        transferTicketDto.agentId,
        currentUser.companyId,
      );
      if (!agent) {
        throw new NotFoundException('Agent not found');
      }

      // Transferir para agente: limpar area e user, definir agent
      updateQuery = updateQuery.set({
        agentId: agent.id,
        areaId: () => 'NULL',
        userId: () => 'NULL',
        priorityLevel: transferTicketDto.priorityLevel,
        status: TicketStatus.AI,
      });
    } else if (transferTicketDto.closeTicket) {
      updateQuery = updateQuery.set({
        status: TicketStatus.CLOSED,
        closedAt: new Date(),
        lastMessageAt: new Date(),
      });
    }

    await this.createNewMessage(
      'OMNIFY',
      ticketId,
      messageContent,
      TicketMessageSender.OMNIFY,
      TicketMessageType.COMMENT,
      currentUser.companyId,
    );

    // const ticket = await this.ticketRepository.findOne({
    //   where: { id: ticketId },
    //   relations: ['customer', 'agent'],
    // });

    // if (!ticket) {
    //   throw new NotFoundException('Ticket not found');
    // }

    return await updateQuery.execute();
  }

  /**
   * Atualiza um ticket
   * @param ticketId ID do ticket
   * @param updateTicketDto Dados da atualização
   */
  async updateTicket(
    ticketId: number,
    updateTicketDto: Partial<UpdateTicketDto>,
  ) {
    return await this.ticketRepository.update(ticketId, updateTicketDto);
  }

  /**
   * Calcula o score de satisfação médio dos tickets
   * @param companyId ID da empresa
   * @param startDate Data de início (opcional)
   * @param endDate Data de fim (opcional)
   * @returns Objeto com estatísticas de satisfação
   */
  async calculateSatisfactionScore(
    companyId: number,
    startDate?: Date,
    endDate?: Date,
    teamId?: string,
  ): Promise<{
    averageScore: number;
    totalRatedTickets: number;
    ratingDistribution: { [key: number]: number };
    satisfactionPercentage: number;
  }> {
    const whereConditions: FindOptionsWhere<Ticket> = {
      companyId,
      status: TicketStatus.CLOSED,
    };

    if (startDate && endDate) {
      whereConditions.createdAt = Between(startDate, endDate);
    }

    if (teamId) {
      whereConditions.areaId = parseInt(teamId);
    }

    const ratedTickets = await this.ticketRepository.find({
      where: whereConditions,
      select: ['score'],
    });

    // Filtrar apenas tickets que foram avaliados (score > 0)
    const actuallyRatedTickets = ratedTickets.filter(
      (ticket) => ticket.score > 0,
    );

    if (actuallyRatedTickets.length === 0) {
      return {
        averageScore: 0,
        totalRatedTickets: 0,
        ratingDistribution: {},
        satisfactionPercentage: 0,
      };
    }

    const totalScore = actuallyRatedTickets.reduce(
      (sum, ticket) => sum + ticket.score,
      0,
    );
    const averageScore = totalScore / actuallyRatedTickets.length;

    // Distribuição das notas
    const ratingDistribution = actuallyRatedTickets.reduce(
      (dist, ticket) => {
        dist[ticket.score] = (dist[ticket.score] || 0) + 1;
        return dist;
      },
      {} as { [key: number]: number },
    );

    // Porcentagem de satisfação (notas 4 e 5)
    const satisfiedCustomers = actuallyRatedTickets.filter(
      (ticket) => ticket.score >= 4,
    ).length;
    const satisfactionPercentage =
      (satisfiedCustomers / actuallyRatedTickets.length) * 100;

    return {
      averageScore: Math.round(averageScore * 100) / 100, // Arredonda para 2 casas decimais
      totalRatedTickets: actuallyRatedTickets.length,
      ratingDistribution,
      satisfactionPercentage: Math.round(satisfactionPercentage * 100) / 100,
    };
  }

  /**
   * Deleta um ticket
   * @param companyId ID da empresa
   * @param id ID do ticket
   */
  async delete(companyId: number, id: string) {
    const ticket = await this.ticketRepository.findOneBy({
      id: parseInt(id),
      companyId,
    });

    if (!ticket) {
      throw new NotFoundException('Ticket not found');
    }

    const ticketMessages = await this.ticketMessageRepository.find({
      where: { ticketId: parseInt(id) },
    });

    ticketMessages.forEach(async (ticketMessage) => {
      if (ticketMessage.messageType === TicketMessageType.AUDIO) {
        await this.s3Service.deleteFile(ticketMessage.message);
      }
      await this.ticketMessageRepository.delete(ticketMessage.id);
    });
    await this.ticketRepository.delete(parseInt(id));
  }

  /**
   * Encontra ou cria um ticket aberto (AI ou IN_PROGRESS) para um cliente pelo telefone
   * Útil para integrações que já possuem o companyId/phone sem o payload do WhatsApp Business
   */
  async findOrCreateOpenTicketByPhone(
    companyId: number,
    customerPhone: string,
    customerName: string,
    // channel: string = 'WHATSAPP_API',
  ): Promise<Ticket> {
    // Garante existência do cliente
    let customer = await this.customersService.findOneByPhone(
      customerPhone,
      companyId,
    );
    if (!customer) {
      customer = await this.customersService.create({
        phone: customerPhone,
        name: customerName,
        companyId,
      } as CreateCustomerDto);
    }

    // Procura ticket aberto
    let ticket = await this.ticketRepository.findOne({
      where: {
        customerId: customer.id,
        companyId,
        status: In([TicketStatus.AI, TicketStatus.IN_PROGRESS]),
      },
      relations: ['customer'],
    });

    // Cria novo se não existir
    if (!ticket) {
      ticket = this.ticketRepository.create({
        status: TicketStatus.AI,
        customerId: customer.id,
        companyId,
        // channel,
        score: 0,
        lastMessageAt: new Date(),
      });
      await this.ticketRepository.save(ticket);
      this.chatGateway.emitNewTicket({ ...ticket, customer });
      this.eventEmitter.emit('ticket.created', {
        ticketId: ticket.id,
        companyId: ticket.companyId,
        customerId: ticket.customerId,
        customerName: customer.name,
        customerPhone: customer.phone,
        initialMessages: [],
      });
    }

    return ticket;
  }

  /**
   * Adiciona mensagem de cliente (texto) a um ticket existente
   */
  async addCustomerTextMessage(
    companyId: number,
    ticketId: number,
    content: string,
    customerPhone: string,
    customerName?: string,
  ): Promise<TicketMessage> {
    return await this.createNewMessage(
      customerPhone,
      ticketId,
      content,
      TicketMessageSender.CUSTOMER,
      TicketMessageType.TEXT,
      companyId,
      customerName,
    );
  }

  /**
   * Adiciona mensagem de IA (texto) a um ticket existente (não envia WhatsApp)
   */
  async addAITextMessage(
    companyId: number,
    ticketId: number,
    content: string,
    senderName?: string,
    senderIdentifier: string = 'OMNIFY',
  ): Promise<TicketMessage> {
    return await this.createNewMessage(
      senderIdentifier,
      ticketId,
      content,
      TicketMessageSender.AI,
      TicketMessageType.TEXT,
      companyId,
      senderName,
    );
  }

  /**
   * Faz download de uma mídia a partir de uma URL temporária
   * @param mediaUrl URL temporária da mídia
   * @returns Buffer da mídia
   */
  private async downloadMedia(mediaUrl: string): Promise<Buffer> {
    try {
      const { data } = await lastValueFrom(
        this.httpService.get(mediaUrl, {
          headers: {
            Authorization: `Bearer ${process.env.META_ACESS_TOKEN}`,
          },
          responseType: 'arraybuffer',
        }),
      );

      return Buffer.from(data);
    } catch (error) {
      console.error('Erro ao fazer download da mídia:', error);
      throw new Error('Falha ao fazer download da mídia');
    }
  }

  /**
   * Obtém a URL temporária de uma mídia do WhatsApp
   * @param mediaId ID da mídia
   * @returns URL temporária para download
   */
  private async getWhatsAppMediaUrl(mediaId: string): Promise<string> {
    try {
      const { data } = await lastValueFrom(
        this.httpService.get(`https://graph.facebook.com/v23.0/${mediaId}`, {
          headers: {
            Authorization: `Bearer ${process.env.META_ACESS_TOKEN}`,
          },
        }),
      );

      return data.url;
    } catch (error) {
      console.error('Erro ao obter URL da mídia:', error);
      throw new Error('Falha ao obter URL da mídia do WhatsApp');
    }
  }

  /**
   * Processa buffer de áudio (salva no S3 e transcreve)
   * @param audioBuffer Buffer do áudio
   * @param fileName Nome do arquivo
   * @param companyId ID da empresa
   * @returns Objeto com transcrição e URL do S3
   */
  async processAudioBuffer(
    audioBuffer: Buffer,
    fileName: string,
  ): Promise<{ s3AudioUrl: string }> {
    try {
      console.log('Processing audio buffer:', {
        bufferSize: audioBuffer.length,
        fileName,
      });

      // 1. Salvar no S3
      const s3AudioUrl = await this.s3Service.uploadAudioFile(
        audioBuffer,
        fileName,
      );

      console.log('Audio uploaded to S3:', s3AudioUrl);
      return { s3AudioUrl };
    } catch (error) {
      console.error('Erro ao processar áudio:', error);
      throw new Error('Falha ao processar mensagem de áudio');
    }
  }

  /**
   * Processa buffer de imagem (salva no S3)
   * @param imageBuffer Buffer da imagem
   * @param fileName Nome do arquivo
   * @param mimetype Tipo MIME da imagem
   * @returns Objeto com URL do S3
   */
  async processImageBuffer(
    imageBuffer: Buffer,
    fileName: string,
    mimetype: string,
  ): Promise<{ s3ImageUrl: string }> {
    try {
      console.log('Processing image buffer:', {
        bufferSize: imageBuffer.length,
        fileName,
        mimetype,
      });

      // 1. Criar UploadFileDto
      const uploadFile: UploadFileDto = {
        originalname: fileName,
        buffer: imageBuffer,
        mimetype,
        size: imageBuffer.length,
      };

      // 2. Salvar no S3
      const s3ImageUrl = await this.s3Service.uploadFile(
        uploadFile,
        EnumS3Bucket.WHATSAPP_IMAGES,
      );

      console.log('Image uploaded to S3:', s3ImageUrl);
      return { s3ImageUrl };
    } catch (error) {
      console.error('Erro ao processar imagem:', error);
      throw new Error('Falha ao processar mensagem de imagem');
    }
  }

  /**
   * Processa buffer de vídeo (salva no S3)
   * @param videoBuffer Buffer do vídeo
   * @param fileName Nome do arquivo
   * @param mimetype Tipo MIME do vídeo
   * @returns Objeto com URL do S3
   */
  async processVideoBuffer(
    videoBuffer: Buffer,
    fileName: string,
    mimetype: string,
  ): Promise<{ s3VideoUrl: string }> {
    try {
      console.log('Processing video buffer:', {
        bufferSize: videoBuffer.length,
        fileName,
        mimetype,
      });

      // 1. Criar UploadFileDto
      const uploadFile: UploadFileDto = {
        originalname: fileName,
        buffer: videoBuffer,
        mimetype,
        size: videoBuffer.length,
      };

      // 2. Salvar no S3 (usando bucket de imagens para vídeos também)
      const s3VideoUrl = await this.s3Service.uploadFile(
        uploadFile,
        EnumS3Bucket.WHATSAPP_IMAGES,
      );

      console.log('Video uploaded to S3:', s3VideoUrl);
      return { s3VideoUrl };
    } catch (error) {
      console.error('Erro ao processar vídeo:', error);
      throw new Error('Falha ao processar mensagem de vídeo');
    }
  }

  /**
   * Processa uma mensagem de áudio do WhatsApp
   * @param audioId ID do áudio no WhatsApp
   * @param customerId ID do cliente
   * @param customerName Nome do cliente
   * @param customerPhone Telefone do cliente
   * @param ticketId ID do ticket (se existir)
   * @returns Objeto com transcrição e URL do S3
   */
  private async processAudioMessage(
    audioId: string,
    customerId: number,
    customerName: string,
    customerPhone: string,
    companyId: number,
    ticketId?: number,
  ): Promise<{ transcription: string; s3AudioUrl: string }> {
    try {
      // 1. Obter URL temporária do áudio
      const audioUrl = await this.getWhatsAppMediaUrl(audioId);

      // 2. Fazer download do áudio
      const audioBuffer = await this.downloadMedia(audioUrl);

      // 3. Salvar no S3
      const fileName = `audio_${audioId}_${Date.now()}.ogg`;
      const s3AudioUrl = await this.s3Service.uploadAudioFile(
        audioBuffer,
        fileName,
      );

      // 4. Salvar mensagem de áudio no banco se já tiver ticket
      if (ticketId) {
        await this.createNewMessage(
          customerPhone,
          ticketId,
          s3AudioUrl,
          TicketMessageSender.CUSTOMER,
          TicketMessageType.AUDIO,
          companyId,
          customerName,
        );
      }

      // 5. Transcrever com OpenAI
      const transcription = await this.llmService.transcribeAudio(
        audioBuffer,
        fileName,
      );

      return { transcription, s3AudioUrl };
    } catch (error) {
      console.error('Erro ao processar áudio:', error);
      throw new Error('Falha ao processar mensagem de áudio');
    }
  }

  /**
   * Processa uma mensagem de imagem do WhatsApp
   * @param imageId ID da imagem no WhatsApp
   * @param customerId ID do cliente
   * @param customerName Nome do cliente
   * @param customerPhone Telefone do cliente
   * @param companyId ID da empresa
   * @param mimeType Tipo MIME da imagem
   * @param caption Legenda da imagem
   * @param ticketId ID do ticket (se existir)
   * @returns Objeto com legenda e URL do S3
   */
  private async processImageMessage(
    imageId: string,
    customerId: number,
    customerName: string,
    customerPhone: string,
    companyId: number,
    mimeType?: string,
    caption?: string,
    ticketId?: number,
  ): Promise<{ caption: string; s3ImageUrl: string }> {
    try {
      // 1. Obter URL temporária da imagem
      const imageUrl = await this.getWhatsAppMediaUrl(imageId);

      // 2. Fazer download da imagem
      const imageBuffer = await this.downloadMedia(imageUrl);

      // 3. Salvar no S3
      const extension = mimeType?.split('/')[1] || 'jpg';
      const fileName = `image_${imageId}_${Date.now()}.${extension}`;
      const uploadFile: UploadFileDto = {
        originalname: fileName,
        buffer: imageBuffer,
        mimetype: mimeType || 'image/jpeg',
        size: imageBuffer.length,
      };
      const s3ImageUrl = await this.s3Service.uploadFile(
        uploadFile,
        EnumS3Bucket.WHATSAPP_IMAGES,
      );

      // 4. Salvar mensagem de imagem no banco se já tiver ticket
      if (ticketId) {
        await this.createNewMessage(
          customerPhone,
          ticketId,
          s3ImageUrl,
          TicketMessageSender.CUSTOMER,
          TicketMessageType.IMAGE,
          companyId,
          customerName,
        );
      }

      return { caption: caption || '', s3ImageUrl };
    } catch (error) {
      console.error('Erro ao processar imagem:', error);
      throw new Error('Falha ao processar mensagem de imagem');
    }
  }

  /**
   * Cria uma nova mensagem para um ticket
   * @param senderIdentifier Identificador do remetente
   * @param ticketId ID do ticket
   * @param message Conteúdo da mensagem
   * @param sender Tipo de remetente
   * @param senderName Nome do remetente
   * @param messageType Tipo de mensagem
   * @param apiId ID da mensagem na API externa
   * @param reactingTo ID da mensagem que está sendo reagida (para reações)
   * @param guestCaption Legenda da mensagem
   */
  async createNewMessage(
    senderIdentifier: string,
    ticketId: number,
    message: string,
    senderType: TicketMessageSender,
    messageType: TicketMessageType,
    companyId: number,
    senderName?: string,
    apiId?: string,
    reactingTo?: string,
    guestCaption?: string,
    messages: TicketMessage[] = [],
  ) {
    const ticketMessage = this.ticketMessageRepository.create({
      senderIdentifier,
      message,
      ticketId,
      senderName,
      senderType,
      messageType,
      apiId,
      reactingTo,
      guestCaption,
    });
    await this.ticketMessageRepository.save(ticketMessage);
    this.chatGateway.emitNewMessage(companyId, ticketMessage);

    setImmediate(() => {
      this.processSuggestionsAsync(
        companyId,
        ticketId,
        ticketMessage.id,
        messages,
      );

      this.processPriorityLevelAsync(
        companyId,
        ticketId,
        ticketMessage.id,
        messages,
      );
    });
    this.eventEmitter.emit('ticket.message.created', {
      ticketId: ticketId,
      companyId: companyId,
      messageContent: message,
      messageType,
      senderType,
      senderName: senderName || null,
      senderIdentifier,
      apiId,
    });
    return ticketMessage;
  }

  /**
   * Solicita a assistência humana para um ticket
   * @param ticketId ID do ticket
   * @param args Prioridade e equipe alvo
   */
  private async requestHumanAssistance(
    ticketId: number,
    args: { priority_level: TicketPriorityLevel; target_team: string },
  ) {
    const ticket = await this.ticketRepository.findOne({
      where: { id: ticketId },
      relations: ['customer', 'agent'],
    });

    if (!ticket) {
      throw new NotFoundException('Ticket not found');
    }

    const team = await this.teamsService.findOneByName(
      args.target_team,
      ticket.companyId,
    );

    if (!team) {
      throw new NotFoundException('Team not found');
    }

    const messageContent = `Seu atendimento será transferido para a equipe ${team.name}. Por gentileza, aguarde um momento até que alguém possa atendê-lo.`;

    await this.createNewMessage(
      ticket.customer.phone,
      ticket.id,
      messageContent,
      TicketMessageSender.AI,
      TicketMessageType.TEXT,
      ticket.companyId,
      ticket.agent.name,
    );

    await this.sendMessageToWhatsapp(ticket, messageContent, ticket.agent.name);

    // const updatedTicket = {
    //   ...ticket,
    //   status: TicketStatus.IN_PROGRESS,
    //   areaId: team.id,
    //   agentId: () => 'NULL',
    //   priorityLevel: args.priority_level,
    // };

    // let updateQuery = this.ticketRepository
    //   .createQueryBuilder()
    //   .update(Ticket)
    //   .where('id = :ticketId', { ticketId: ticket.id });

    // updateQuery = updateQuery.set(updatedTicket);
    // updateQuery.execute();
  }

  /**
   * Cria um novo ticket com base no buffer de mensagens
   * @param buffer Buffer de mensagens
   * @returns Ticket criado
   */
  private async createNewTicket(buffer: MessageBuffer): Promise<Ticket> {
    const messagesArray: OpenAIChatMessage[] = [];
    const { workflowAgent, workflowTeam, workflowUser } = buffer.workflow;

    const ticket: Ticket = this.ticketRepository.create({
      status: workflowAgent?.id ? TicketStatus.AI : TicketStatus.IN_PROGRESS,
      customerId: buffer.customerId,
      companyId: buffer.companyId,
      // channel: buffer.channel,
      areaId: workflowTeam?.id ? workflowTeam?.id : undefined,
      userId: workflowUser?.id ? workflowUser?.id : undefined,
      agentId: workflowAgent?.id ? workflowAgent?.id : undefined,
      score: 5,
    });

    buffer.messages.forEach((messageData) => {
      messagesArray.push({
        role: 'user',
        content: messageData.content,
      });
    });

    const llmThread = await this.llmService.createThreads(messagesArray, {
      companyId: String(buffer.companyId),
    });
    ticket.llmThreadId = llmThread.id;

    await this.ticketRepository.save(ticket);
    this.eventEmitter.emit('ticket.created', {
      ticketId: ticket.id,
      companyId: ticket.companyId,
      customerId: ticket.customerId,
      customerName: buffer.customerName,
      customerPhone: buffer.customerPhone,
      initialMessages: buffer.messages,
    });
    return ticket;
  }

  /**
   * Processa as mensagens armazenadas no buffer
   * @param bufferKey Chave do buffer
   */
  private async processBufferedMessages(bufferKey: string) {
    const buffer = this.messageBuffers.get(bufferKey);
    if (!buffer) return;
    this.messageBuffers.delete(bufferKey);

    let ticket: Ticket | null = await this.ticketRepository.findOne({
      where: {
        customerId: buffer.customerId,
        companyId: buffer.companyId,
        status: In([TicketStatus.AI, TicketStatus.IN_PROGRESS]),
      },
      relations: ['customer'],
    });

    let newTicket = false;
    if (!ticket) {
      await this.subscriptionService.checkUsageLimit(
        buffer.companyId,
        Feature.TICKETS,
      );
      await this.subscriptionService.updateUsage(
        Feature.TICKETS,
        buffer.companyId,
      );
      ticket = await this.createNewTicket(buffer);
      newTicket = true;
    }

    const ticketMessages: TicketMessage[] = [];
    for (const messageData of buffer.messages) {
      if (
        messageData.mediaUrl &&
        messageData.type === TicketMessageType.AUDIO
      ) {
        ticketMessages.push(
          await this.createNewMessage(
            buffer.customerPhone,
            ticket.id,
            messageData.mediaUrl,
            TicketMessageSender.CUSTOMER,
            TicketMessageType.AUDIO,
            ticket.companyId,
            buffer.customerName,
          ),
        );
      } else if (
        messageData.mediaUrl &&
        messageData.type === TicketMessageType.IMAGE
      ) {
        ticketMessages.push(
          await this.createNewMessage(
            buffer.customerPhone,
            ticket.id,
            messageData.mediaUrl,
            TicketMessageSender.CUSTOMER,
            TicketMessageType.IMAGE,
            ticket.companyId,
            buffer.customerName,
          ),
        );
      } else {
        ticketMessages.push(
          await this.createNewMessage(
            buffer.customerPhone,
            ticket.id,
            messageData.content,
            TicketMessageSender.CUSTOMER,
            TicketMessageType.TEXT,
            ticket.companyId,
            buffer.customerName,
          ),
        );
      }
    }

    if (newTicket) {
      this.chatGateway.emitNewTicket({
        ...ticket,
        ticketMessages,
        customer: buffer.customer,
      });
    }

    if (ticket.status === TicketStatus.AI) {
      const concatenatedMessages = buffer.messages
        .map((messageData) => messageData.content)
        .join('\n\n');

      await this.llmService.createMessage(ticket.llmThreadId, {
        role: 'user',
        content: concatenatedMessages,
      });

      let llmAgentMessage;
      try {
        llmAgentMessage = await this.llmService.createAndStreamRun(
          ticket.llmThreadId,
          buffer.workflow.workflowAgent?.llmAssistantId || 'gpt-4o-mini',
        );

        // console.log('llmAgentMessage', JSONllmAgentMessage);

        // await this.createAITicketMessage({
        //   senderIdentifier: buffer.senderIdentifier,
        //   content: JSON.parse(llmAgentMessage.messages[0].content),
        //   ticketId: ticket.id,
        // });
      } catch (error) {
        console.error('Erro ao processar resposta da OpenAI:', error);
        // Em caso de erro, envia uma mensagem padrão
        await this.createAITicketMessage({
          senderIdentifier: buffer.senderIdentifier,
          content:
            'Desculpe, estou enfrentando dificuldades técnicas no momento. Um agente humano será acionado para te ajudar.',
          ticketId: ticket.id,
        });

        // Transfere para atendimento humano
        await this.ticketRepository.save({
          ...ticket,
          status: TicketStatus.IN_PROGRESS,
          priorityLevel: TicketPriorityLevel.HIGH,
        });

        return;
      }

      if (
        typeof llmAgentMessage === 'object' &&
        llmAgentMessage !== null &&
        'action' in llmAgentMessage
      ) {
        switch (llmAgentMessage.action) {
          case 'request_human_assistance':
            const llmAgentMessageWithEnum = {
              ...llmAgentMessage,
              priority_level:
                llmAgentMessage.priority_level === 'low'
                  ? TicketPriorityLevel.LOW
                  : llmAgentMessage.priority_level === 'medium'
                    ? TicketPriorityLevel.MEDIUM
                    : llmAgentMessage.priority_level === 'high'
                      ? TicketPriorityLevel.HIGH
                      : TicketPriorityLevel.CRITICAL,
            };
            await this.requestHumanAssistance(
              ticket.id,
              llmAgentMessageWithEnum,
            );
            break;
          default:
            break;
        }
      } else {
        const jsonMessage = JSON.parse(llmAgentMessage as string);
        for (const message of jsonMessage.messages) {
          await this.createAITicketMessage({
            senderIdentifier: buffer.senderIdentifier,
            content: message.content,
            ticketId: ticket.id,
          });
        }
      }
    }
  }

  /**
   * Envia uma imagem via WhatsApp API (Evolution API)
   * @param ticket Ticket
   * @param imageBase64 Imagem em base64
   * @param fileName Nome do arquivo
   * @param mimeType Tipo MIME da imagem
   * @param senderName Nome do remetente
   * @returns Resposta da API
   */
  private async sendImageToWhatsappApi(
    ticket: Ticket,
    imageBase64: string,
    fileName: string,
    mimeType: string,
    senderName?: string,
  ) {
    try {
      const integration =
        await this.integrationsService.findActiveIntegrationByCompanyIdAndType(
          ticket.companyId,
          IntegrationType.WHATSAPP_API,
        );
      const integrationConfig = integration?.config as CreateInstanceResponse;

      if (!integration) {
        throw new NotFoundException('Integration not found');
      }

      let caption: string | undefined;
      if (senderName) {
        caption = `*${senderName}*`;
      }

      const response = await this.whatsappService.sendMedia(
        {
          number: ticket.customer.phone,
          mediatype: 'image',
          mimetype: mimeType,
          caption,
          media: imageBase64,
          fileName,
          delay: 1000,
        },
        integrationConfig.instance.instanceName,
        integrationConfig.hash,
      );

      return response;
    } catch (error) {
      console.error(
        'Erro ao enviar imagem para WhatsApp:',
        error.response?.data || error.message,
      );
      throw new Error('Falha ao enviar imagem pelo WhatsApp.');
    }
  }

  /**
   * Envia uma mensagem para o WhatsApp
   * @param ticket Ticket
   * @param message Conteúdo da mensagem
   * @param senderName Nome do remetente
   */
  private async sendMessageToWhatsapp(
    ticket: Ticket,
    message: string,
    senderName?: string,
  ) {
    let messageFormatted: string;
    if (senderName) {
      messageFormatted = `*${senderName}*\n${message}`;
    } else {
      messageFormatted = message;
    }
    try {
      const integration =
        await this.integrationsService.findActiveIntegrationByCompanyIdAndType(
          ticket.companyId,
          IntegrationType.WHATSAPP_API,
        );
      const integrationConfig = integration?.config as CreateInstanceResponse;

      if (!integration) {
        throw new NotFoundException('Integration not found');
      }

      return await this.whatsappService.sendPlainText(
        {
          number: ticket.customer.phone,
          text: messageFormatted,
        },
        integrationConfig.instance.instanceName,
        integrationConfig.hash,
      );
    } catch (error) {
      console.error(
        'Erro ao enviar mensagem para WhatsApp:',
        error.response?.data || error.message,
      );
      throw new Error('Falha ao enviar mensagem pelo WhatsApp.');
    }
  }

  /**
   * Envia uma reação para uma mensagem específica no WhatsApp
   * @param ticketId ID do ticket
   * @param messageApiId ID da mensagem na API do WhatsApp (apiId)
   * @param reaction Emoji da reação
   * @param customerPhone Telefone do cliente
   * @param senderName Nome do remetente
   */
  async sendReactionToWhatsapp(
    ticketId: number,
    messageApiId: string,
    reaction: string,
    customerPhone: string,
    senderName?: string,
  ) {
    try {
      const ticket = await this.ticketRepository.findOneBy({ id: ticketId });

      if (!ticket) {
        throw new NotFoundException('Ticket not found');
      }

      const integration =
        await this.integrationsService.findActiveIntegrationByCompanyIdAndType(
          ticket.companyId,
          IntegrationType.WHATSAPP_API,
        );
      const integrationConfig = integration?.config as CreateInstanceResponse;

      if (!integration) {
        throw new NotFoundException('Integration not found');
      }

      await this.whatsappService.sendReaction(
        {
          key: {
            remoteJid: `${customerPhone}@s.whatsapp.net`,
            fromMe: true,
            id: messageApiId,
          },
          reaction: reaction,
        },
        integrationConfig.instance.instanceName,
        integrationConfig.hash,
      );

      // Salvar a reação como uma mensagem no banco
      await this.createNewMessage(
        customerPhone,
        ticketId,
        reaction,
        TicketMessageSender.USER,
        TicketMessageType.REACTION,
        ticket.companyId,
        senderName,
        undefined, // apiId será definido pela resposta da API
        messageApiId, // reactingTo - ID da mensagem que foi reagida
      );
    } catch (error) {
      console.error(
        'Erro ao enviar reação para WhatsApp:',
        error.response?.data || error.message,
      );
      throw new Error('Falha ao enviar reação pelo WhatsApp.');
    }
  }

  /**
   * Escolhe a mensagem a ser enviada quando o ticket é alterado
   * @param ticketStatusDto Dados da alteraçã o do ticket
   * @param currentUser Usuário atual
   * @returns Mensagem a ser enviada
   */
  private async chooseMessageToSendWhenTicketIsChanged(
    transferTicketDto: TransferTicketDto,
    currentUser: User,
  ): Promise<string> {
    if (transferTicketDto.closeTicket) {
      return `O atendimento foi encerrado por ${currentUser?.name} às ${new Date().toLocaleString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`;
    }

    if (transferTicketDto.userId) {
      return `O atendimento foi transferido para ${currentUser?.name} às ${new Date().toLocaleString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`;
    }

    if (transferTicketDto.teamId) {
      const team = await this.teamsService.findOneById(
        transferTicketDto.teamId,
        currentUser.companyId,
      );
      if (!team) {
        throw new NotFoundException('Team not found');
      }
      return `O atendimento foi transferido para a equipe ${team.name} às ${new Date().toLocaleString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`;
    }

    if (transferTicketDto.agentId) {
      const agent = await this.agentsService.findOneById(
        transferTicketDto.agentId,
        currentUser.companyId,
      );
      if (!agent) {
        throw new NotFoundException('Agent not found');
      }
      return `O atendimento foi transferido para ${agent.name} às ${new Date().toLocaleString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`;
    }

    return '';
  }

  /**
   * Verifica se uma mensagem é uma avaliação (número de 1 a 5)
   * @param message Conteúdo da mensagem
   * @returns Número da avaliação ou null se não for uma avaliação
   */
  private isRatingMessage(message: string): number | null {
    const cleanMessage = message.trim();
    const rating = parseInt(cleanMessage, 10);

    if (rating >= 1 && rating <= 5 && cleanMessage === rating.toString()) {
      return rating;
    }

    return null;
  }

  /**
   * Extrai a nota de uma resposta interativa do WhatsApp
   * @param id ID enviado pelo WhatsApp (ex: rating_5)
   * @returns Número da avaliação ou null se não for válido
   */
  private extractRatingFromListReplyId(id: string): number | null {
    const match = id.match(/^rating_(\d)$/);
    if (match) {
      const rating = parseInt(match[1], 10);
      if (rating >= 1 && rating <= 5) {
        return rating;
      }
    }
    return null;
  }

  /**
   * Busca um ticket fechado recentemente sem score
   * @param customerId ID do cliente
   * @param companyId ID da empresa
   * @returns Ticket fechado recente ou null
   */
  private async findRecentClosedTicketWithoutScore(
    customerId: number,
    companyId: number,
  ): Promise<Ticket | null> {
    return await this.ticketRepository.findOne({
      where: {
        customerId,
        companyId,
        status: TicketStatus.CLOSED,
        score: 0, // Assumindo que tickets sem avaliação têm score 0
      },
      relations: ['customer', 'agent'],
      order: { updatedAt: 'DESC' },
    });
  }

  /**
   * Atualiza o score de um ticket
   * @param ticketId ID do ticket
   * @param score Score da avaliação
   */
  private async updateTicketScore(
    ticketId: number,
    score: number,
    companyId: number,
  ): Promise<void> {
    await this.ticketRepository.update(ticketId, {
      score,
      ratingRequestMessageId: null,
    });
    this.chatGateway.emitTicketUpdated({ ticketId, score, companyId });
  }

  /**
   * Envia uma mensagem interativa solicitando a avaliação do atendimento
   * @param ticket Ticket fechado
   */
  private async sendRatingRequestMessage(ticket: Ticket): Promise<void> {
    const payload = {
      messaging_product: 'whatsapp',
      to: ticket.customer.phone,
      type: 'interactive',
      interactive: {
        type: 'list',
        header: { type: 'text', text: 'Como você avalia nosso atendimento?' },
        body: { text: 'Sua opinião é muito importante para nós.' },
        action: {
          button: 'Avaliar',
          sections: [
            {
              title: 'Escolha uma opção',
              rows: [
                { id: 'rating_5', title: '5 - Excelente' },
                { id: 'rating_4', title: '4 - Bom' },
                { id: 'rating_3', title: '3 - Regular' },
                { id: 'rating_2', title: '2 - Ruim' },
                { id: 'rating_1', title: '1 - Péssimo' },
              ],
            },
          ],
        },
      },
    };

    try {
      const integration =
        await this.integrationsService.findActiveIntegrationByCompanyIdAndType(
          ticket.companyId,
          IntegrationType.WHATSAPP,
        );
      const integrationConfig = integration?.config as {
        access_token: string;
        waba_id: string;
        phoneNumbers: { data: { id: string }[] };
      };

      const response = await lastValueFrom(
        this.httpService.post(
          `https://graph.facebook.com/v22.0/${integrationConfig.phoneNumbers.data[0].id}/messages`,
          payload,
          {
            headers: {
              Authorization: `Bearer ${process.env.META_ACESS_TOKEN}`,
              'Content-Type': 'application/json',
            },
          },
        ),
      );

      const messageId = response?.data?.messages?.[0]?.id;
      if (messageId) {
        await this.ticketRepository.update(ticket.id, {
          ratingRequestMessageId: messageId,
        });
      }
    } catch (error) {
      console.error(
        'Erro ao enviar mensagem de avaliação para WhatsApp:',
        error.response?.data || error.message,
      );
    }
  }

  /**
   * Envia mensagem de confirmação da avaliação
   * @param ticket Ticket avaliado
   * @param rating Nota da avaliação
   */
  private async sendRatingConfirmationMessage(
    ticket: Ticket,
    rating: number,
  ): Promise<void> {
    const ratingText = {
      1: 'Péssimo',
      2: 'Ruim',
      3: 'Regular',
      4: 'Bom',
      5: 'Excelente',
    };

    const message = `Obrigado pela sua avaliação! Você nos deu nota ${rating} (${ratingText[rating]}).
    
${rating >= 4 ? 'Ficamos felizes que você tenha gostado do nosso atendimento! 🎉' : 'Obrigado pelo feedback! Vamos trabalhar para melhorar ainda mais nosso atendimento. 💪'}

Se precisar de mais alguma coisa, estaremos aqui para ajudar!`;

    await this.sendMessageToWhatsapp(ticket, message, 'Sistema de Avaliação');
  }

  async createCustomerTicketMessage(
    createCustomerTicketMessage: CreateAITicketMessageDto,
  ) {
    const message = this.ticketMessageRepository.create({
      ticketId: createCustomerTicketMessage.ticketId,
      senderIdentifier: TicketMessageSender.CUSTOMER,
      message: createCustomerTicketMessage.content,
      senderType: TicketMessageSender.CUSTOMER,
      messageType: TicketMessageType.TEXT,
    });
    await this.ticketMessageRepository.save(message);
  }

  async findAllTicketsByCustomerId(customerId: number): Promise<Ticket[]> {
    return await this.ticketRepository.find({
      where: {
        customerId,
      },
    });
  }

  async create(
    companyId: number,
    status: TicketStatus,
    customerId?: number,
  ): Promise<Ticket> {
    const ticket = this.ticketRepository.create({
      status: status,
      channel: TicketChannelEnum.WHATSAPP_API,
      score: 0,
      customerId: customerId,
      companyId: companyId,
    });

    try {
      if (customerId) {
        const customer = await this.customersService.findOneById(
          customerId.toString(),
        );
        if (customer) {
          ticket.customer = customer;
        }
      }
      await this.ticketRepository.save(ticket);
      await this.subscriptionService.updateUsage(Feature.TICKETS, companyId);
      // console.log('emitNewTicket', { ...ticket, customer: ticket.customer });
      // this.chatGateway.emitNewTicket({ ...ticket, customer: ticket.customer });
      // this.eventEmitter.emit('ticket.created', {
      //   ticketId: ticket.id,
      //   companyId: ticket.companyId,
      //   customerId: ticket.customerId,
      // });
      return ticket;
    } catch (error) {
      console.error('Erro ao criar ticket:', error);
      throw new Error('Falha ao criar ticket.');
    }
  }

  async openTicketAndCreateCustomer(createTicketDto: CreateTicketDto) {
    const { companyId, phone, name, instanceName, message } = createTicketDto;
    let customer = await this.customersService.findOneByPhone(
      phone,
      companyId!,
    );

    if (!customer) {
      customer = await this.customersService.create({
        name: name,
        phone: phone,
        companyId: companyId,
        instanceName,
      } as CreateCustomerDto);
    }

    let ticket = await this.findOpenTicketByPhone(companyId!, phone);

    if (!ticket) {
      ticket = await this.create(
        companyId!,
        TicketStatus.IN_PROGRESS,
        customer.id,
      );
    }

    return { ticket, customer, message };
  }

  /**
   * Processa o nível de prioridade do ticket usando IA de forma assíncrona
   * @param companyId ID da empresa
   * @param ticketId ID do ticket
   * @param messageId ID da mensagem
   * @param messages Array de mensagens do ticket
   */
  private async processPriorityLevelAsync(
    companyId: number,
    ticketId: number,
    messageId: number,
    messages: TicketMessage[],
  ): Promise<void> {
    try {
      // Buscar o ticket com todas as informações necessárias
      const ticket = await this.ticketRepository.findOne({
        where: { id: ticketId, companyId },
        relations: ['ticketMessages'],
      });

      if (!ticket) {
        this.logger.warn(`Ticket ${ticketId} não encontrado para análise de prioridade`);
        return;
      }

      // Verificar regra obrigatória: ticket deve estar IN_PROGRESS com userId, areaId e agentId vazios
      if (
        ticket.status !== TicketStatus.IN_PROGRESS ||
        ticket.userId !== null ||
        ticket.areaId !== null ||
        ticket.agentId !== null
      ) {
        this.logger.debug(
          `Ticket ${ticketId} não atende aos critérios para geração de prioridade com IA. Status: ${ticket.status}, userId: ${ticket.userId}, areaId: ${ticket.areaId}, agentId: ${ticket.agentId}`
        );
        return;
      }

      // Usar as mensagens passadas como parâmetro ou buscar do ticket se não fornecidas
      const ticketMessages = messages && messages.length > 0 
        ? messages 
        : ticket.ticketMessages || [];

      if (ticketMessages.length === 0) {
        this.logger.debug(`Ticket ${ticketId} não possui mensagens para análise de prioridade`);
        return;
      }

      this.logger.log(`Iniciando análise de prioridade para ticket ${ticketId} com ${ticketMessages.length} mensagens`);

      // Gerar nova prioridade usando IA
      const newPriority = await this.deepSeekService.generateTicketPriority(
        ticket.priorityLevel,
        ticketMessages
      );

      // Verificar se a prioridade realmente mudou antes de atualizar
      if (ticket.priorityLevel !== newPriority) {
        // Atualizar o ticket com a nova prioridade
        await this.ticketRepository.update(ticketId, {
          priorityLevel: newPriority,
        });

        this.logger.log(
          `Prioridade do ticket ${ticketId} atualizada de ${ticket.priorityLevel || 'null'} para ${newPriority}`
        );

        // Emitir evento para atualizar o frontend em tempo real
        this.chatGateway.emitTicketUpdated({
          ticketId,
          priority: newPriority,
          companyId,
        });

        // Emitir evento para analytics/auditoria
        this.eventEmitter.emit('ticket.priority.updated', {
          ticketId,
          companyId,
          oldPriority: ticket.priorityLevel,
          newPriority,
          messageId,
          updatedBy: 'AI',
        });
      } else {
        this.logger.debug(`Prioridade do ticket ${ticketId} mantida em ${newPriority}`);
      }
    } catch (error) {
      this.logger.error(
        `Erro ao processar prioridade do ticket ${ticketId}: ${error.message}`,
        error.stack,
      );
      // Não propagar o erro para não afetar o fluxo principal
    }
  }
}
