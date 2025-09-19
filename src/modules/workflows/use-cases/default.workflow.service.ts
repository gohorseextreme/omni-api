import {
  Injectable,
  Inject,
  forwardRef,
  ForbiddenException,
} from '@nestjs/common';
import { CustomersService } from '@modules/customers/customers.service';
import { CreateCustomerDto } from '@modules/customers/dto/create-customer.dto';
import { TicketsService } from '@modules/tickets/tickets.service';
import {
  TicketMessageSender,
  TicketMessageType,
} from '@entities/ticket-message.entity';
import { WhatsappApiWebhookEvent } from '@utils/types/whatsapp-api.types';
import { TicketStatus } from '@entities/ticket.entity';
import { IntegrationWhatsappService } from '@modules/integrations/whatsapp/whatsapp.service';
import { S3Service } from '@config/s3.service';
import { SubscriptionService } from '@modules/subscription/subscription.service';
import { Feature } from '@entities/usage-tracking.entity';

@Injectable()
export class DefaultWorkflowService {
  constructor(
    private readonly customersService: CustomersService,
    @Inject(forwardRef(() => TicketsService))
    private readonly ticketsService: TicketsService,
    private readonly whatsappService: IntegrationWhatsappService,
    private readonly s3Service: S3Service,
    private readonly subscriptionService: SubscriptionService,
  ) {}

  /**
   * Starts the default workflow
   * @param whatsappApiWebhookEvent WhatsApp API webhook event
   * @param companyId ID da empresa
   * @returns Promise<void>
   */
  async start(
    whatsappApiWebhookEvent: WhatsappApiWebhookEvent,
    companyId: number,
  ) {
    const {
      guestWhatsappNumber,
      guestMessage,
      messageType,
      instanceName,
      senderName,
      senderWhatsappNumber,
      fromMe,
      apiId,
      reactingTo,
      guestCaption,
    } = await this.extractInfo(whatsappApiWebhookEvent);

    const { checkTicketLimit } = await this.checkUsageLimit(companyId);
    if (!checkTicketLimit) {
      throw new ForbiddenException('Usage limit for tickets exceeded');
    }

    const customer = await this.findOrCreateCustomer(
      guestWhatsappNumber,
      senderName,
      companyId,
      instanceName,
      senderWhatsappNumber,
      fromMe,
    );

    const ticket = await this.findOrCreateTicket(
      companyId,
      guestWhatsappNumber,
      customer?.id || undefined,
    );

    return await this.ticketsService.createNewMessage(
      fromMe ? senderWhatsappNumber : guestWhatsappNumber,
      ticket.id,
      guestMessage,
      !fromMe ? TicketMessageSender.CUSTOMER : TicketMessageSender.USER,
      messageType,
      companyId,
      senderName,
      apiId,
      reactingTo,
      guestCaption,
      ticket.ticketMessages,
    );
  }

  /**
   * Encontra ou cria um cliente pelo telefone
   * @param guestWhatsappNumber Número do WhatsApp
   * @param senderName Nome do WhatsApp
   * @param companyId ID da empresa
   * @returns Cliente
   */
  async findOrCreateCustomer(
    guestWhatsappNumber: string,
    senderName: string,
    companyId: number,
    instanceName: string,
    senderWhatsappNumber: string,
    fromMe: boolean,
  ) {
    let customer = await this.customersService.findOneByPhone(
      guestWhatsappNumber,
      companyId,
    );

    if (!customer && !fromMe) {
      customer = await this.customersService.create({
        name: senderName,
        phone: guestWhatsappNumber,
        companyId: companyId,
        instanceName: instanceName,
      } as CreateCustomerDto);
    }

    return customer;
  }

  /**
   * Encontra ou cria um ticket aberto (AI ou IN_PROGRESS) para um cliente pelo telefone
   * @param companyId ID da empresa
   * @param guestWhatsappNumber Número do WhatsApp
   * @param customerId ID do cliente
   * @returns Ticket
   */
  async findOrCreateTicket(
    companyId: number,
    guestWhatsappNumber: string,
    customerId?: number,
  ) {
    let ticket = await this.ticketsService.findOpenTicketByPhone(
      companyId,
      guestWhatsappNumber,
    );

    if (!ticket) {
      ticket = await this.ticketsService.create(
        companyId,
        TicketStatus.IN_PROGRESS,
        customerId || undefined,
      );
    }

    return ticket;
  }

  /**
   * Extracts information from the WhatsApp API webhook event
   * @param whatsappApiWebhookEvent WhatsApp API webhook event
   * @returns Promise<{ guestWhatsappNumber: string; guestMessage: string; messageType: TicketMessageType; instanceName: string; senderName: string; senderWhatsappNumber: string; fromMe: boolean; apiId: string; reactingTo?: string; guestCaption?: string; }>
   */
  private async extractInfo(
    whatsappApiWebhookEvent: WhatsappApiWebhookEvent,
  ): Promise<{
    guestWhatsappNumber: string;
    guestMessage: string;
    messageType: TicketMessageType;
    instanceName: string;
    senderName: string;
    senderWhatsappNumber: string;
    fromMe: boolean;
    apiId: string;
    reactingTo?: string;
    guestCaption?: string;
  }> {
    const guestWhatsappNumber =
      whatsappApiWebhookEvent.data.key.remoteJid.split('@')[0];
    let guestMessage = whatsappApiWebhookEvent.data.message.conversation || '';
    let reactingTo: string | undefined;
    let guestCaption: string | undefined;

    const instanceName = whatsappApiWebhookEvent.instance;

    const messageType = whatsappApiWebhookEvent.data.message.imageMessage
      ? TicketMessageType.IMAGE
      : whatsappApiWebhookEvent.data.message.audioMessage
        ? TicketMessageType.AUDIO
        : whatsappApiWebhookEvent.data.message.videoMessage
          ? TicketMessageType.VIDEO
          : whatsappApiWebhookEvent.data.message.ptvMessage
            ? TicketMessageType.PVT
            : whatsappApiWebhookEvent.data.message.reactionMessage
              ? TicketMessageType.REACTION
              : TicketMessageType.TEXT;

    if (messageType === TicketMessageType.AUDIO) {
      const audioBuffer = await this.getMediaAsBuffer(
        whatsappApiWebhookEvent.data.key.id,
        instanceName,
      );

      const result = await this.ticketsService.processAudioBuffer(
        audioBuffer,
        `audio_${Date.now()}.ogg`,
      );

      guestMessage = result.s3AudioUrl;
    } else if (messageType === TicketMessageType.IMAGE) {
      const imageBuffer = await this.getMediaAsBuffer(
        whatsappApiWebhookEvent.data.key.id,
        instanceName,
      );

      const imageMessage = whatsappApiWebhookEvent.data.message
        .imageMessage as {
        mimetype?: string;
        caption?: string;
      };

      const extension = imageMessage.mimetype?.split('/')[1] || 'jpg';
      const fileName = `image_${whatsappApiWebhookEvent.data.key.id}_${Date.now()}.${extension}`;

      const result = await this.ticketsService.processImageBuffer(
        imageBuffer,
        fileName,
        imageMessage.mimetype || 'image/jpeg',
      );

      if (imageMessage.caption) {
        guestCaption = imageMessage.caption;
      }
      guestMessage = result.s3ImageUrl;
    } else if (messageType === TicketMessageType.VIDEO) {
      const videoBuffer = await this.getMediaAsBuffer(
        whatsappApiWebhookEvent.data.key.id,
        instanceName,
      );

      const videoMessage = whatsappApiWebhookEvent.data.message
        .videoMessage as {
        mimetype?: string;
        caption?: string;
      };

      // Extrair extensão do mimetype
      const extension = videoMessage.mimetype?.split('/')[1] || 'mp4';
      const fileName = `video_${whatsappApiWebhookEvent.data.key.id}_${Date.now()}.${extension}`;

      const result = await this.ticketsService.processVideoBuffer(
        videoBuffer,
        fileName,
        videoMessage.mimetype || 'video/mp4',
      );

      guestMessage = videoMessage.caption || result.s3VideoUrl;
    } else if (messageType === TicketMessageType.PVT) {
      const videoBuffer = await this.getMediaAsBuffer(
        whatsappApiWebhookEvent.data.key.id,
        instanceName,
      );

      const videoMessage = whatsappApiWebhookEvent.data.message.ptvMessage as {
        mimetype?: string;
        caption?: string;
      };

      // Extrair extensão do mimetype
      const extension = videoMessage.mimetype?.split('/')[1] || 'mp4';
      const fileName = `video_${whatsappApiWebhookEvent.data.key.id}_${Date.now()}.${extension}`;

      const result = await this.ticketsService.processVideoBuffer(
        videoBuffer,
        fileName,
        videoMessage.mimetype || 'video/mp4',
      );

      guestMessage = videoMessage.caption || result.s3VideoUrl;
    } else if (messageType === TicketMessageType.REACTION) {
      const reactionMessage = whatsappApiWebhookEvent.data.message
        .reactionMessage as {
        key?: {
          remoteJid?: string;
          fromMe?: boolean;
          id?: string;
        };
        text?: string;
        senderTimestampMs?: string;
      };

      // Para reações, salvamos o emoji da reação e a informação da mensagem original
      guestMessage = reactionMessage.text || '';
      reactingTo = reactionMessage.key?.id;
    }

    const senderName = whatsappApiWebhookEvent.data.pushName;
    const senderWhatsappNumber = whatsappApiWebhookEvent.sender.split('@')[0];
    const fromMe = whatsappApiWebhookEvent.data.key.fromMe;
    const apiId = whatsappApiWebhookEvent.data.key.id;

    return {
      guestWhatsappNumber,
      guestMessage,
      messageType,
      instanceName,
      senderName,
      senderWhatsappNumber,
      fromMe,
      apiId,
      reactingTo,
      guestCaption,
    };
  }

  /**
   * Obtém mídia como Buffer usando o endpoint de base64 da Evolution API
   * @param messageId ID da mensagem
   * @param instanceName Nome da instância
   * @returns Buffer da mídia descriptografada
   */
  private async getMediaAsBuffer(
    messageId: string,
    instanceName: string,
  ): Promise<Buffer> {
    try {
      const instanceHash =
        process.env.EVOLUTION_API_KEY || '1BA5B943-AB47-41F9-83DD-84BEA362274F';

      const result = await this.whatsappService.getBase64FromMediaMessage(
        messageId,
        instanceName,
        instanceHash,
        false,
      );

      if (!result?.base64) {
        throw new Error('Falha ao obter base64 da mídia');
      }

      const buffer = Buffer.from(result.base64, 'base64');
      return buffer;
    } catch (error) {
      console.error('Erro ao obter mídia como buffer:', error);
      throw new Error('Falha ao obter mídia da Evolution API');
    }
  }

  /**
   * Check if the usage limit for tickets has been reached
   * @param companyId ID da empresa
   * @returns Promise<{ checkTicketLimit: boolean }>
   */
  private async checkUsageLimit(companyId: number) {
    const response = await this.subscriptionService.checkUsageLimit(
      companyId,
      Feature.TICKETS,
    );
    return { checkTicketLimit: response };
  }
}
