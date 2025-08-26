import { InstancesService } from '@modules/instances/instances.service';
import { Injectable, Logger } from '@nestjs/common';
import { WhatsappApiWebhookEvent } from '@utils/types/whatsapp-api.types';
import { Instance } from '@entities/instances.entity';
import { FlowRegistryService } from './flow-registry.service';
import { IntegrationWhatsappService } from '@modules/integrations/whatsapp/whatsapp.service';
import { TicketsService } from '@modules/tickets/tickets.service';
import { CustomersService } from '@modules/customers/customers.service';
import { CompaniesService } from '@modules/companies/companies.service';
import { ConfigurationService } from './services/configuration.service';
import { FlowRegistrationService } from './services/flow-registration.service';
import { TicketSessionManagerService } from './services/ticket-session-manager.service';
import { ConversationStateService } from './services/conversation-state.service';
import { MessagingService } from './services/messaging.service';

@Injectable()
export class ClientFlowDispatcher {
  private readonly logger = new Logger(ClientFlowDispatcher.name);
  private readonly ROBERTA_BRITO_INSTANCE_01 = 'a1452825-1e41-4c7c-96b3-3be7f1cf9d9f';

  constructor(
    private readonly instanceServices: InstancesService,
    private readonly flowRegistry: FlowRegistryService,
    private readonly whatsappService: IntegrationWhatsappService,
    private readonly ticketsService: TicketsService,
    private readonly customersService: CustomersService,
    private readonly companiesService: CompaniesService,
    private readonly configService: ConfigurationService,
    private readonly flowRegistration: FlowRegistrationService,
    private readonly ticketSession: TicketSessionManagerService,
    private readonly state: ConversationStateService,
    private readonly messaging: MessagingService,
  ) {}

  /**
   * Dispatcher principal que recebe webhooks e direciona para o workflow correto
   */
  async dispatchWebhook(webhookEvent: WhatsappApiWebhookEvent) {
    try {
      const instance = await this.instanceServices.findInstanceByInstanceId(
        webhookEvent.data.instanceId,
      );

      if (!instance) {
        this.logger.error(
          `Instância não encontrada: ${webhookEvent.data.instanceId}`,
        );
        throw new Error(
          `Instância ${webhookEvent.data.instanceId} não encontrada`,
        );
      }
      await this.routeToWorkflow(instance, webhookEvent);
    } catch (error) {
      this.logger.error(`[ClientFlowDispatcher] Erro no dispatcher: ${error.message}`, error.stack);
      throw error;
    }
  }

  /**
   * Roteia a mensagem para o workflow específico da instância
   */
  private async routeToWorkflow(
    instance: Instance,
    webhookEvent: WhatsappApiWebhookEvent,
  ) {
    const flowKey = instance.flowKey || 'roberta-brito';
    let workflow = this.flowRegistry.get(flowKey);

    // Se o workflow não foi encontrado, tenta registrá-lo dinamicamente
    if (!workflow) {
      this.logger.warn(
        `Fluxo não encontrado para flowKey='${flowKey}' (instância ${instance.instanceId}). Tentando registrar dinamicamente...`,
      );

      try {
        await this.flowRegistration.reloadClientFlow(flowKey);
        workflow = this.flowRegistry.get(flowKey);

        if (workflow) {
          this.logger.log(`✅ Flow '${flowKey}' registrado dinamicamente com sucesso`);
        }
      } catch (error) {
        this.logger.error(`Erro ao registrar flow dinamicamente: ${error.message}`);
      }
    }

    if (!workflow) {
      // Lista flows disponíveis para diagnóstico
      const availableFlows = this.flowRegistry.getAllTenants();
      this.logger.error(
        `Fluxo não encontrado para flowKey='${flowKey}' (instância ${instance.instanceId}). Flows disponíveis: [${availableFlows.join(', ')}]`,
      );
      throw new Error(
        `Fluxo não encontrado para flowKey='${flowKey}' (instância ${instance.instanceId}). Flows disponíveis: [${availableFlows.join(', ')}]`,
      );
    }

    // Processar a mensagem através do workflow
    const response = await workflow.handleMessage(
      webhookEvent,
      instance,
      { tenantId: flowKey }
    );

    // Extrair o número do telefone do webhook
    const customerPhone = webhookEvent.data.key?.remoteJid?.split('@')[0];
    if (!customerPhone) {
      this.logger.error('Não foi possível extrair o número do telefone do webhook');
      return response; // Retorna apenas o texto sem enviar via WhatsApp
    }

    // Garantir ticket e vincular sessão ao ticket
    try {
      const ticket = await this.ticketSession.ensureActiveTicket(instance, customerPhone);
      this.state.updateInfo(flowKey, customerPhone, { activeTicketId: ticket.id });

      // Enviar resposta via WhatsApp com retries e registrar mensagem no ticket
      if (Array.isArray(response)) {
        for (const msg of response) {
          const messageText = msg.trim();
          if (!messageText) continue;
          await this.messaging.sendTextWithRetry(instance, customerPhone, messageText);
          await this.registerAIResponse(ticket.id, instance.companyId, messageText, flowKey);
          await new Promise((r) => setTimeout(r, 1000));
        }
        this.logger.log(`✅ ${response.length} mensagens enviadas via WhatsApp para ${customerPhone}`);
      } else {
        const messageText = response.trim();
        if (messageText) {
          await this.messaging.sendTextWithRetry(instance, customerPhone, messageText);
          await this.registerAIResponse(ticket.id, instance.companyId, messageText, flowKey);
          this.logger.log(`✅ Mensagem enviada via WhatsApp para ${customerPhone}: ${messageText.substring(0, 50)}...`);
        }
      }
    } catch (error) {
      this.logger.error(`❌ Erro ao enviar mensagem via WhatsApp: ${error.message}`, error.stack);
      // Não lança erro para não quebrar o fluxo, apenas loga
    }

    return response;
  }

  /**
   * Método para obter estatísticas de uso por cliente
   */
  async getClientUsageStats() {
    // Implementar lógica para obter estatísticas de uso
    // Pode incluir número de mensagens processadas, conversões, etc.
    return {
      totalInstances: 0,
      activeWorkflows: 0,
      messagesProcessed: 0,
    };
  }

  /**
   * Envia múltiplas mensagens via WhatsApp com delay entre elas
   */
  // Métodos de envio e ensureTicket foram substituídos pelo MessagingService e TicketSessionManager

  /**
   * Registra resposta da IA no ticket (sem envio ao WhatsApp aqui)
   */
  private async registerAIResponse(
    ticketId: number,
    companyId: number,
    content: string,
    clientId?: string,
  ) {
    // Obter informações do cliente baseado na configuração do manifest
    const configClientId = clientId || 'roberta-brito';

    try {
      const businessInfo = this.configService.getBusinessInfo(configClientId);
      const aiName = businessInfo.personality.name;
      const aiType = `${configClientId.toUpperCase()}_AI`;

      return await this.ticketsService.addAITextMessage(
        companyId,
        ticketId,
        content,
        aiName,
        aiType,
      );
    } catch (error) {
      // Fallback para caso não consiga obter informações do manifest
      this.logger.warn(`Erro ao obter informações do cliente ${configClientId}: ${error.message}`);
      return await this.ticketsService.addAITextMessage(
        companyId,
        ticketId,
        content,
        'Assistente',
        'GENERIC_AI',
      );
    }
  }
}
