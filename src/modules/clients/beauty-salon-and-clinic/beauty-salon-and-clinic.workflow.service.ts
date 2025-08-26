import { Injectable, Logger } from '@nestjs/common';
import { OpenAISDKService, ChatMessage } from '@modules/integrations/openai/openai-sdk.service';
import { GoogleCalendarService } from '@modules/integrations/google-calendar/google-calendar.service';
import { IntegrationWhatsappService } from '@modules/integrations/whatsapp/whatsapp.service';
import { FlowService } from '../flow.service.interface';
import { WhatsappApiWebhookEvent } from '@utils/types/whatsapp-api.types';
import { Instance } from '@entities/instances.entity';
import { KnowledgeBaseService, ServiceKey } from '../services/knowledge-base.service';
import { IntentService } from '../services/intent.service';
import { SchedulingService } from '../services/scheduling.service';
import { ConversationStateService, SessionState } from '../services/conversation-state.service';
import { TicketsService } from '@modules/tickets/tickets.service';
import { TicketMessage } from '@entities/ticket-message.entity';
import { CustomersService } from '@modules/customers/customers.service';
import { CompaniesService } from '@modules/companies/companies.service';
import { ConfigurationService } from '../services/configuration.service';
import { ServiceKey as ManifestServiceKey } from '../types/manifest.types';
import { TicketSessionManagerService } from '../services/ticket-session-manager.service';
import { MessagingService } from '../services/messaging.service';

export interface CustomerInfo {
  name?: string;
  phone?: string;
  preferredService?: string;
  conversationStage: 'greeting' | 'service_selection' | 'scheduling' | 'confirmation' | 'completed';
  appointmentDate?: string;
  appointmentTime?: string;
}

export interface FlowResponse {
  message: string;
  messages?: string[];
  options?: string[];
  nextAction?: string;
  customerInfo?: Partial<CustomerInfo>;
}

@Injectable()
export class BeautySalonAndClinicWorkflowService implements FlowService {
  private readonly logger = new Logger(BeautySalonAndClinicWorkflowService.name);

  constructor(
    private readonly openaiService: OpenAISDKService,
    private readonly calendarService: GoogleCalendarService,
    private readonly whatsappService: IntegrationWhatsappService,
    private readonly configService: ConfigurationService,
    private readonly kb: KnowledgeBaseService,
    private readonly intents: IntentService,
    private readonly scheduling: SchedulingService,
    private readonly state: ConversationStateService,
    private readonly ticketsService: TicketsService,
    private readonly customersService: CustomersService,
    private readonly companiesService: CompaniesService,
    private readonly ticketSession: TicketSessionManagerService,
    private readonly messaging: MessagingService,
  ) {}

  /**
   * Processa a mensagem do usuário e retorna a resposta do workflow
   */
  async processMessage(
    userMessage: string,
    customerInfo: CustomerInfo,
    customerPhone?: string,
    clientId?: string
  ): Promise<FlowResponse> {
    try {
      this.logger.log(`Processando mensagem do cliente: ${userMessage}`);

      // Atualizar informações do cliente
      customerInfo.phone = customerInfo.phone || customerPhone;

      // Determinar o estágio da conversa baseado no contexto
      const context = this.buildContext(userMessage, customerInfo, clientId);

      // Gerar resposta usando OpenAI (agora retorna array)
      const responses = await this.generateResponse(context, clientId);

      // Processar a resposta e atualizar estado
      return await this.processResponse(responses, customerInfo);

    } catch (error) {
      this.logger.error(`Erro ao processar mensagem: ${error.message}`, error.stack);
      return this.getFallbackResponse(clientId);
    }
  }

  /**
   * Constrói o contexto para o OpenAI usando configurações do manifest
   */
  private buildContext(userMessage: string, customerInfo: CustomerInfo, clientId?: string): string {
    const configClientId = clientId || 'roberta-brito';
    return this.configService.buildSystemPrompt(configClientId, {
      customerName: customerInfo.name,
      customerPhone: customerInfo.phone,
      preferredService: customerInfo.preferredService,
      conversationStage: customerInfo.conversationStage,
      appointmentDate: customerInfo.appointmentDate,
      appointmentTime: customerInfo.appointmentTime
    }) + `\n\nMENSAGEM DO CLIENTE: "${userMessage}"\n\nRESPONDA de forma natural, como se estivesse conversando pessoalmente com o cliente.`;
  }

  /**
   * Constrói o contexto incluindo o histórico da conversa
   */
  private buildContextWithHistory(
    userMessage: string,
    customerInfo: CustomerInfo,
    conversationHistory: TicketMessage[],
    clientId?: string
  ): string {
    const configClientId = clientId || 'roberta-brito';

    // Construir histórico da conversa
    const historyText = conversationHistory.length > 0
      ? `\n\nHISTÓRICO DA CONVERSA:\n${conversationHistory.map(msg => {
          const businessInfo = this.configService.getBusinessInfo(configClientId);
          const sender = msg.senderType === 'CUSTOMER' ? 'Cliente' : businessInfo.personality.name;
          return `${sender}: ${msg.message}`;
        }).join('\n')}`
      : '';

    const baseContext = this.configService.buildSystemPrompt(configClientId, {
      customerName: customerInfo.name,
      customerPhone: customerInfo.phone,
      preferredService: customerInfo.preferredService,
      conversationStage: customerInfo.conversationStage,
      appointmentDate: customerInfo.appointmentDate,
      appointmentTime: customerInfo.appointmentTime
    });

    return baseContext + `${historyText}\n\nMENSAGEM DO CLIENTE: "${userMessage}"\n\nINSTRUÇÕES ADICIONAIS:\n- LEMBRE-SE da conversa anterior e mantenha a continuidade\n\nRESPONDA de forma natural, como se estivesse conversando pessoalmente com o cliente, mantendo o contexto da conversa anterior.`;
  }

  /**
   * Gera resposta usando OpenAI com configurações do manifest
   */
  private async generateResponse(context: string, clientId?: string): Promise<string[]> {
    const configClientId = clientId || 'roberta-brito';
    const aiConfig = this.configService.getAIConfig(configClientId);

    const messages: ChatMessage[] = [
      {
        role: 'system',
        content: `${context}\n\nIMPORTANTE: Responda com um array JSON de mensagens curtas (máximo ${aiConfig.message_chunk_size} caracteres cada). Exemplo: ["Oi! Tudo bem?", "Como posso te ajudar hoje?"]`
      },
      {
        role: 'user',
        content: 'Responda de forma natural e amigável, mantendo o contexto da conversa sobre agendamento de serviços. Use múltiplas mensagens curtas para tornar a conversa mais humanizada.'
      }
    ];

    const response = await this.openaiService.generateChat({
      messages,
      model: aiConfig.model,
      temperature: aiConfig.temperature,
      maxTokens: aiConfig.max_tokens
    });

    try {
      // Tentar fazer parse do JSON
      const parsed = JSON.parse(response);
      if (Array.isArray(parsed)) {
        return parsed.map(msg => msg.toString().trim()).filter(msg => msg.length > 0);
      }
    } catch {
      // Se não for JSON válido, dividir a resposta em mensagens menores
      this.logger.warn('Resposta da IA não é um array JSON válido, dividindo manualmente');
    }

    // Fallback: dividir a resposta em mensagens menores
    return this.splitMessageIntoChunks(response, clientId);
  }

  /**
   * Divide uma mensagem longa em chunks menores usando configurações do manifest
   */
  private splitMessageIntoChunks(message: string, clientId?: string): string[] {
    const configClientId = clientId || 'roberta-brito';
    const aiConfig = this.configService.getAIConfig(configClientId);
    const chunks: string[] = [];
    const sentences = message.split(/[.!?]+/).filter(s => s.trim().length > 0);

    let currentChunk = '';
    for (const sentence of sentences) {
      const trimmed = sentence.trim();
      if (currentChunk.length + trimmed.length + 1 <= aiConfig.message_chunk_size) {
        currentChunk += (currentChunk ? '. ' : '') + trimmed;
      } else {
        if (currentChunk) {
          chunks.push(currentChunk + '.');
          currentChunk = trimmed;
        } else {
          chunks.push(trimmed + '.');
        }
      }
    }

    if (currentChunk) {
      chunks.push(currentChunk + '.');
    }

    return chunks.filter(chunk => chunk.length > 0);
  }

  /**
   * Processa a resposta do OpenAI e atualiza o estado
   */
  private async processResponse(responses: string[], customerInfo: CustomerInfo): Promise<FlowResponse> {
    // Combinar todas as mensagens para análise
    const combinedResponse = responses.join(' ');

    // Analisar se a resposta contém informações de agendamento
    const appointmentInfo = this.extractAppointmentInfo(combinedResponse);

    // Atualizar informações do cliente
    if (appointmentInfo.service) {
      customerInfo.preferredService = appointmentInfo.service;
    }
    if (appointmentInfo.date) {
      customerInfo.appointmentDate = appointmentInfo.date;
    }
    if (appointmentInfo.time) {
      customerInfo.appointmentTime = appointmentInfo.time;
    }

    // Determinar próximo estágio
    let nextStage = customerInfo.conversationStage;
    if (appointmentInfo.service && !customerInfo.preferredService) {
      nextStage = 'service_selection';
    } else if (appointmentInfo.date && appointmentInfo.time && customerInfo.preferredService) {
      nextStage = 'confirmation';
    }

    customerInfo.conversationStage = nextStage;

    return {
      message: responses[0], // Retornar apenas a primeira mensagem para compatibilidade
      messages: responses, // Array completo de mensagens
      customerInfo: { conversationStage: nextStage },
      nextAction: this.getNextAction(nextStage)
    };
  }

  /**
   * Extrai informações de agendamento da resposta
   */
  private extractAppointmentInfo(response: string): {
    service?: string;
    date?: string;
    time?: string;
  } {
    const info: { service?: string; date?: string; time?: string } = {};

    // Procurar por datas (formato DD/MM ou DD/MM/YYYY)
    const dateMatch = response.match(/(\d{1,2}\/\d{1,2}(?:\/\d{4})?)/);
    if (dateMatch) {
      info.date = dateMatch[1];
    }

    // Procurar por horários
    const timeMatch = response.match(/(\d{1,2}:\d{2})/);
    if (timeMatch) {
      info.time = timeMatch[1];
    }

    return info;
  }

  /**
   * Determina a próxima ação baseada no estágio
   */
  private getNextAction(stage: string): string {
    switch (stage) {
      case 'greeting':
        return 'ask_service';
      case 'service_selection':
        return 'ask_datetime';
      case 'scheduling':
        return 'confirm_appointment';
      case 'confirmation':
        return 'save_appointment';
      default:
        return 'continue_conversation';
    }
  }

  /**
   * Resposta de fallback em caso de erro usando configurações do manifest
   */
  private getFallbackResponse(clientId?: string): FlowResponse {
    const configClientId = clientId || 'roberta-brito';
    const businessInfo = this.configService.getBusinessInfo(configClientId);

    const fallbackMessages = [
      `Oi! Desculpe, estou um pouco confusa aqui. 😅`,
      'Pode me falar novamente o que você precisa?',
      `Sou ${businessInfo.personality.name} do ${businessInfo.name}, e estou aqui para te ajudar com agendamentos e informações sobre nossos serviços!`
    ];

    return {
      message: fallbackMessages[0],
      messages: fallbackMessages,
      options: ['Ver serviços', 'Agendar horário', 'Falar com atendente']
    };
  }

  /**
   * Inicia uma nova conversa usando configurações do manifest
   */
  async startConversation(customerPhone: string, clientId?: string): Promise<FlowResponse> {
    const configClientId = clientId || 'roberta-brito';

    const customerInfo: CustomerInfo = {
      phone: customerPhone,
      conversationStage: 'greeting'
    };

    const conversationConfig = this.configService.getConversationConfig(configClientId);
    const services = this.configService.getServices(configClientId);

    return {
      message: conversationConfig.welcome_message[0],
      messages: conversationConfig.welcome_message,
      customerInfo,
      options: Object.values(services).map(s => s.name)
    };
  }

  /**
   * Lista todos os serviços disponíveis usando configurações do manifest
   */
  getServicesList(clientId?: string): string {
    const configClientId = clientId || 'roberta-brito';
    return this.configService.getFormattedServicesList(configClientId);
  }

  /**
   * Lista horários disponíveis usando configurações do manifest
   */
  getAvailableTimes(clientId?: string): string[] {
    const configClientId = clientId || 'roberta-brito';
    return this.configService.getAvailableTimes(configClientId);
  }

  /**
   * Envia múltiplas mensagens sequencialmente para o WhatsApp
   */
  private async sendMultipleMessages(
    messages: string[],
    instance: Instance,
    customerPhone: string,
    ticketId: number,
    clientId?: string
  ): Promise<void> {
    const configClientId = clientId || 'roberta-brito';
    const aiConfig = this.configService.getAIConfig(configClientId);

    for (let i = 0; i < messages.length; i++) {
      const message = messages[i].trim();
      if (message.length === 0) continue;

      try {
        // Enviar mensagem via WhatsApp
        await this.whatsappService.sendPlainText(
          {
            number: customerPhone,
            text: message
          },
          instance.instanceName,
          instance.hash
        );

        // Registrar a resposta da IA no ticket
        await this.registerAIResponse(ticketId, instance.companyId, message);

        // Aguardar um pequeno delay entre mensagens para parecer mais natural
        if (i < messages.length - 1) {
          await new Promise(resolve => setTimeout(resolve, aiConfig.delay_between_messages));
        }

        this.logger.log(`Mensagem ${i + 1}/${messages.length} enviada: ${message.substring(0, 50)}...`);
      } catch (error) {
        this.logger.error(`Erro ao enviar mensagem ${i + 1}: ${error.message}`, error.stack);
        // Continua enviando as próximas mensagens mesmo se uma falhar
      }
    }
  }

  /**
   * Implementação da interface FlowService
   * Método principal que processa mensagens do WhatsApp
   */
  async handleMessage(
    message: WhatsappApiWebhookEvent,
    instance: Instance,
    _context?: { tenantId: string; [key: string]: unknown }
  ): Promise<string | string[]> {
    try {
      if (instance?.instanceId) {
        this.logger.log(`Processando mensagem para instância: ${instance.instanceId}`);
      }
      const tenantId = String(_context?.tenantId || instance.flowKey || 'roberta-brito');

      // Extrair informações da mensagem do WhatsApp
      const customerPhone = message.data.key?.remoteJid?.split('@')[0]; // Remove @s.whatsapp.net
      const customerName = message.data.pushName || 'Cliente';
      const messageText = message.data.message?.conversation || '';

      if (!customerPhone || !messageText) {
        this.logger.warn('Mensagem inválida recebida:', message);
        return 'Desculpe, não consegui entender sua mensagem. Pode tentar novamente?';
      }

      // Garantir ticket e registrar mensagem do cliente
      const ticket = await this.ticketSession.ensureActiveTicket(instance, customerPhone, customerName);
      this.ticketSession.registerActivity(ticket.id);
      this.state.updateInfo(tenantId, customerPhone, { activeTicketId: ticket.id });
      await this.ticketsService.addCustomerTextMessage(
        instance.companyId,
        ticket.id,
        messageText,
        customerPhone,
        customerName,
      );

      // Recuperar histórico completo da conversa
      const conversationHistory = await this.ticketsService.findMessagesByTicket(ticket.id);
      // Filtrar histórico para ignorar ciclos anteriores ao marcador de reabertura
      const markerIndex = conversationHistory
        .map((m, idx) => ({ m, idx }))
        .filter(({ m }) => m.message === 'TICKET_REOPEN_MARKER')
        .map(({ idx }) => idx)
        .pop();
      const effectiveHistory = typeof markerIndex === 'number'
        ? conversationHistory.slice(markerIndex + 1)
        : conversationHistory;

      // Estado da conversa (memória) + monitor de inatividade
      const session = this.state.getOrCreateSession(
        tenantId,
        customerPhone,
        customerName,
        { instanceName: instance.instanceName, hash: instance.hash },
      );
      this.state.updateActivity(tenantId, customerPhone, { instanceName: instance.instanceName, hash: instance.hash });

      // Restaurar estado da conversa baseado no histórico
      this.restoreConversationState(conversationHistory, session, tenantId);

      // Classificação de intenção com modelo rápido (fallback avançado dentro do IntentService)
      const intent = await this.intents.classify(messageText);

      switch (intent.intent) {
        case 'off_topic': {
          const responseMessage = this.configService.getOffTopicRedirect(tenantId);
          return this.splitMessageIntoChunks(responseMessage, tenantId);
        }
        case 'faq_price': {
          const responseMessage = this.configService.getPriceInquiryResponse(tenantId, intent.serviceKey);
          return this.splitMessageIntoChunks(responseMessage, tenantId);
        }
        case 'choose_service': {
          if (intent.serviceKey) {
            session.preferredService = intent.serviceKey;
          }
          const date = undefined;
          const slots = await this.scheduling.getAvailableTimes(date);
          const times = Array.from(new Set(slots.map(s => s.time))).slice(0, 6).join(' | ');
          const service = this.configService.getServiceByKey(tenantId, session.preferredService as ManifestServiceKey);
          const message = `Perfeito! Para ${service?.name || 'o serviço escolhido'}, tenho estes horários hoje: ${times}. Algum funciona para você?`;
          return this.splitMessageIntoChunks(message, tenantId);
        }
        case 'ask_availability': {
          const message = this.configService.getAvailabilityResponse(tenantId, intent.serviceKey);
          if (intent.serviceKey) session.preferredService = intent.serviceKey;
          return this.splitMessageIntoChunks(message, tenantId);
        }
        case 'schedule': {
          if (intent.serviceKey) session.preferredService = intent.serviceKey;
          const missing: string[] = [];
          if (!session.preferredService) missing.push('serviço');
          if (!intent.date) missing.push('data');
          if (!intent.time) missing.push('horário');
          if (missing.length) {
            const message = `Para agendar preciso de ${missing.join(', ')}. Pode me informar?`;
            return this.splitMessageIntoChunks(message, tenantId);
          }
          const service = this.configService.getServiceByKey(tenantId, session.preferredService as ManifestServiceKey);
          const serviceName = service?.name || 'Serviço';
          const businessInfo = this.configService.getBusinessInfo(tenantId);
          try {
            const { ok } = await this.scheduling.scheduleAppointment(
              tenantId,
              customerName,
              customerPhone,
              session.preferredService as ServiceKey,
              intent.date!,
              intent.time!,
            );
            if (ok) {
              this.state.markScheduled(tenantId, customerPhone);
              this.state.endSessionWithInstance(session, instance, 'scheduled');
              this.ticketSession.closeTicket(ticket.id, 'scheduled');
              const message = `Agendamento confirmado! ${serviceName} em ${intent.date} às ${intent.time}. Te esperamos no ${businessInfo.name}. Qualquer coisa estou por aqui! ✨`;
              return this.splitMessageIntoChunks(message, tenantId);
            }
          } catch (err) {
            this.logger.error('Erro ao agendar', err as Error);
            const message = `Tive um probleminha ao confirmar no sistema. Quer tentar um outro horário ou posso verificar e te retorno já?`;
            return this.splitMessageIntoChunks(message, tenantId);
          }
          const message = `Consegui suas informações. Quer tentar um outro horário?`;
          return this.splitMessageIntoChunks(message, tenantId);
        }
        case 'greeting': {
          const list = this.configService.getFormattedServicesList(tenantId);
          const message = `Posso te ajudar com:\n${list}\n\nQual serviço você gostaria hoje?`;
          return this.splitMessageIntoChunks(message, tenantId);
        }
        default: {
          // Usar contexto com histórico da conversa para manter a memória
          const context = this.buildContextWithHistory(
            messageText,
            {
              name: customerName,
              phone: customerPhone,
              conversationStage: session.stage || 'greeting'
            },
            effectiveHistory,
            tenantId
          );

          const aiConfig = this.configService.getAIConfig(tenantId);
          const response = await this.openaiService.generateChat({
            messages: [
              {
                role: 'system',
                content: `${context}\n\nIMPORTANTE: Responda com um array JSON de mensagens curtas (máximo ${aiConfig.message_chunk_size} caracteres cada). Exemplo: ["Oi! Tudo bem?", "Como posso te ajudar hoje?"]`
              },
              { role: 'user', content: messageText },
            ],
            model: aiConfig.model,
            temperature: aiConfig.temperature,
            maxTokens: aiConfig.max_tokens,
          });

          try {
            // Tentar fazer parse do JSON
            const parsed = JSON.parse(response);
            if (Array.isArray(parsed)) {
              const messages = parsed.map(msg => msg.toString().trim()).filter(msg => msg.length > 0);
              return messages.length > 0 ? messages : [response];
            }
          } catch {
            // Se não for JSON válido, dividir a resposta em mensagens menores
            this.logger.warn('Resposta da IA não é um array JSON válido, dividindo manualmente');
          }

          // Fallback: dividir a resposta em mensagens menores
          const chunks = this.splitMessageIntoChunks(response, tenantId);
          return chunks.length > 0 ? chunks : [response];
        }
      }
    } catch (error) {
      this.logger.error(`Erro ao processar mensagem via FlowService: ${error.message}`, error.stack);
      const errorMessage = 'Desculpe, houve um problema técnico. Tente novamente em alguns instantes. 😔';
      return this.splitMessageIntoChunks(errorMessage);
    }
  }

  // Garante a existência de um ticket aberto para o cliente da instância
  async ensureTicketForCustomer(
    instance: Instance,
    customerPhone: string,
    customerName?: string,
  ) {
    return await this.ticketSession.ensureActiveTicket(
      instance,
      customerPhone,
      customerName,
    );
  }

  // Registra resposta da IA no ticket (sem envio ao WhatsApp aqui)
  async registerAIResponse(
    ticketId: number,
    companyId: number,
    content: string,
  ) {
    return await this.ticketsService.addAITextMessage(
      companyId,
      ticketId,
      content,
      'Roberta',
      'ROBERTA_BRITO_AI',
    );
  }

  // Restaura o estado da conversa baseado no histórico das mensagens
  private restoreConversationState(
    conversationHistory: TicketMessage[],
    session: SessionState,
    clientId?: string
  ): void {
    if (conversationHistory.length === 0) return;

    // Analisar as mensagens mais recentes para determinar o estado atual
    const recentMessages = conversationHistory.slice(-10); // Últimas 10 mensagens

    for (const message of recentMessages.reverse()) {
      // Procurar por menções a serviços específicos
      if (message.senderType === 'CUSTOMER') {
        const services = this.configService.getServices(clientId || 'roberta-brito');
        for (const [key, service] of Object.entries(services)) {
          if (message.message.toLowerCase().includes(service.name.toLowerCase())) {
            session.preferredService = key as ServiceKey;
            break;
          }
        }

        // Procurar por datas
        const dateMatch = message.message.match(/(\d{1,2}\/\d{1,2}(?:\/\d{4})?)/);
        if (dateMatch) {
          session.appointmentDate = dateMatch[1];
        }

        // Procurar por horários
        const timeMatch = message.message.match(/(\d{1,2}:\d{2})/);
        if (timeMatch) {
          session.appointmentTime = timeMatch[1];
        }
      }
    }

    // Determinar o estágio baseado nas informações coletadas
    if (session.appointmentDate && session.appointmentTime && session.preferredService) {
      session.stage = 'confirmation';
    } else if (session.preferredService) {
      session.stage = 'scheduling';
    } else if (session.stage !== 'greeting') {
      session.stage = 'service_selection';
    }
  }
}
