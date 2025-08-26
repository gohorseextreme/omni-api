import { Injectable, Logger } from '@nestjs/common';
import { InstancesService } from '@modules/instances/instances.service';
import { WhatsappApiWebhookEvent } from '@utils/types/whatsapp-api.types';
import { Instance } from '@entities/instances.entity';
import { FlowRegistryService } from '../flow-registry.service';
import { IntegrationWhatsappService } from '@modules/integrations/whatsapp/whatsapp.service';
import { BeautySalonAndClinicWorkflowService } from './beauty-salon-and-clinic.workflow.service';

@Injectable()
export class BeautySalonAndClinicDispatcherService {
  private readonly logger = new Logger(BeautySalonAndClinicDispatcherService.name);

  constructor(
    private readonly instanceServices: InstancesService,
    private readonly beautySalonWorkflowService: BeautySalonAndClinicWorkflowService,
    private readonly flowRegistry: FlowRegistryService,
    private readonly whatsappService: IntegrationWhatsappService,
  ) {
    // Registra todos os workflows de salões e clínicas
    this.initializeWorkflows();
  }

  /**
   * Inicializa os workflows para todos os clientes configurados
   */
  private async initializeWorkflows(): Promise<void> {
    try {
      // Por enquanto, registra apenas o workflow do Roberta Brito
      // No futuro, pode ler dinamicamente do manifest.json
      this.flowRegistry.registerFlow('roberta-brito', this.beautySalonWorkflowService);
      this.logger.log('✅ Workflow beauty-salon-and-clinic inicializado para Roberta Brito');

      // Aqui pode ser expandido para registrar outros clientes dinamicamente
      // const clients = this.configurationService.getAllClients();
      // for (const clientId of clients) {
      //   if (this.configurationService.isClientActive(clientId)) {
      //     this.flowRegistry.registerFlow(clientId, this.beautySalonWorkflowService);
      //   }
      // }

    } catch (error) {
      this.logger.error(`❌ Erro ao inicializar workflows: ${error.message}`, error.stack);
    }
  }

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
      this.logger.error(`[BeautySalonAndClinicDispatcher] Erro no dispatcher: ${error.message}`, error.stack);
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
    const workflow = this.flowRegistry.get(flowKey);

    if (!workflow) {
      this.logger.error(
        `Fluxo não encontrado para flowKey='${flowKey}' (instância ${instance.instanceId})`,
      );
      throw new Error(
        `Fluxo não encontrado para flowKey='${flowKey}' (instância ${instance.instanceId})`,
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

    // Enviar resposta via WhatsApp
    try {
      if (Array.isArray(response)) {
        await this.sendWhatsAppMessages(instance, customerPhone, response);
        this.logger.log(`✅ ${response.length} mensagens enviadas via WhatsApp para ${customerPhone}`);
      } else {
        await this.sendWhatsAppMessage(instance, customerPhone, response);
        this.logger.log(`✅ Mensagem enviada via WhatsApp para ${customerPhone}: ${response.substring(0, 50)}...`);
      }
    } catch (error) {
      this.logger.error(`❌ Erro ao enviar mensagem via WhatsApp: ${error.message}`, error.stack);
      // Não lança erro para não quebrar o fluxo, apenas loga
    }

    return response;
  }

  /**
   * Envia múltiplas mensagens via WhatsApp com delay entre elas
   */
  private async sendWhatsAppMessages(
    instance: Instance,
    customerPhone: string,
    messages: string[]
  ): Promise<void> {
    for (let i = 0; i < messages.length; i++) {
      const message = messages[i].trim();
      if (message.length === 0) continue;

      try {
        await this.sendWhatsAppMessage(instance, customerPhone, message);

        // Aguardar um pequeno delay entre mensagens para parecer mais natural
        if (i < messages.length - 1) {
          await new Promise(resolve => setTimeout(resolve, 1000));
        }

        this.logger.log(`Mensagem ${i + 1}/${messages.length} enviada: ${message.substring(0, 50)}...`);
      } catch (error) {
        this.logger.error(`Erro ao enviar mensagem ${i + 1}: ${error.message}`, error.stack);
        // Continua enviando as próximas mensagens mesmo se uma falhar
      }
    }
  }

  /**
   * Envia mensagem via WhatsApp usando o serviço de integração
   */
  private async sendWhatsAppMessage(
    instance: Instance,
    customerPhone: string,
    messageText: string
  ): Promise<void> {
    // Registrar mensagem da IA no ticket do cliente
    try {
      const ticket = await this.beautySalonWorkflowService.ensureTicketForCustomer(
        instance,
        customerPhone,
      );
      await this.beautySalonWorkflowService.registerAIResponse(
        ticket.id,
        instance.companyId,
        messageText,
      );
    } catch (err) {
      this.logger.warn(`Falha ao registrar mensagem de IA no ticket: ${err.message}`);
    }

    try {
      // Formatar o número do telefone (adicionar @s.whatsapp.net se necessário)
      const formattedPhone = customerPhone.includes('@')
        ? customerPhone
        : `${customerPhone}@s.whatsapp.net`;

      // Preparar payload para envio
      const sendPlainTextDto = {
        number: formattedPhone,
        text: messageText,
        delay: 1000, // Delay de 1 segundo para parecer mais natural
        linkPreview: false,
        mention: false
      };

      // Enviar mensagem via WhatsApp API
      await this.whatsappService.sendPlainText(
        sendPlainTextDto,
        instance.instanceName,
        instance.hash
      );

    } catch (error) {
      this.logger.error(`Erro ao enviar mensagem via WhatsApp: ${error.message}`, error.stack);
      throw error;
    }
  }
}
