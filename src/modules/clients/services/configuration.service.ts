import { Injectable, Logger } from '@nestjs/common';
import { readFileSync, existsSync } from 'fs';
import { join } from 'path';
import {
  ManifestConfig,
  ClientConfig,
  Service,
  ServiceKey,
  GoogleCalendarIntegration
} from '../types/manifest.types';

@Injectable()
export class ConfigurationService {
  private readonly logger = new Logger(ConfigurationService.name);
  private manifest: ManifestConfig;

  constructor() {
    this.loadManifest();
  }

  /**
   * Carrega o manifest.json com abordagem híbrida (desenvolvimento + produção)
   */
  private loadManifest(): void {
    const possiblePaths = [
      // Desenvolvimento: src/modules/clients/manifest.json
      join(process.cwd(), 'src', 'modules', 'clients', 'manifest.json'),
      // Produção: dist/src/modules/clients/manifest.json
      join(process.cwd(), 'dist', 'src', 'modules', 'clients', 'manifest.json'),
      // Fallback: apenas manifest.json na raiz do projeto
      join(process.cwd(), 'manifest.json'),
      // Fallback adicional: tentar encontrar no diretório atual
      join(__dirname, '..', '..', 'manifest.json')
    ];

    for (const manifestPath of possiblePaths) {
      if (existsSync(manifestPath)) {
        try {
          const manifestContent = readFileSync(manifestPath, 'utf-8');
          this.manifest = JSON.parse(manifestContent);
          this.logger.log(`✅ Manifest carregado com sucesso de: ${manifestPath}`);
          this.logger.log(`📋 Versão: ${this.manifest.version}`);
          this.logger.log(`📋 Clientes configurados: ${Object.keys(this.manifest.clients).join(', ')}`);
          return;
        } catch (error) {
          this.logger.warn(`❌ Erro ao carregar manifest de ${manifestPath}: ${error.message}`);
          continue;
        }
      }
    }

    // Se nenhum caminho funcionou, lançar erro
    this.logger.error('❌ Nenhum caminho válido encontrado para o manifest.json');
    this.logger.error(`📂 Caminhos tentados: ${possiblePaths.join(', ')}`);
    throw new Error('Falha ao carregar configurações do sistema - manifest.json não encontrado');
  }

  /**
   * Obtém a configuração de um cliente específico
   */
  getClientConfig(clientId: string): ClientConfig {
    const clientConfig = this.manifest.clients[clientId];
    if (!clientConfig) {
      throw new Error(`Cliente '${clientId}' não encontrado no manifest`);
    }
    return clientConfig;
  }

  /**
   * Lista todos os clientes configurados
   */
  getAllClients(): string[] {
    return Object.keys(this.manifest.clients);
  }

  /**
   * Verifica se um cliente está ativo
   */
  isClientActive(clientId: string): boolean {
    const clientConfig = this.getClientConfig(clientId);
    return clientConfig.metadata.status === 'active';
  }

  /**
   * Obtém informações do negócio para um cliente
   */
  getBusinessInfo(clientId: string) {
    return this.getClientConfig(clientId).business;
  }

  /**
   * Obtém serviços de um cliente
   */
  getServices(clientId: string): Record<string, Service> {
    return this.getClientConfig(clientId).services;
  }

  /**
   * Obtém um serviço específico por chave
   */
  getServiceByKey(clientId: string, serviceKey: ServiceKey): Service | undefined {
    const services = this.getServices(clientId);
    return services[serviceKey];
  }

  /**
   * Lista serviços formatados para exibição
   */
  getFormattedServicesList(clientId: string): string {
    const services = this.getServices(clientId);
    return Object.values(services)
      .map(service => `• ${service.name} - ${service.price} (${service.duration}min)`)
      .join('\n');
  }

  /**
   * Obtém horários disponíveis para um cliente
   */
  getAvailableTimes(clientId: string): string[] {
    return this.getClientConfig(clientId).schedule.available_times;
  }

  /**
   * Obtém configuração de conversação para um cliente
   */
  getConversationConfig(clientId: string) {
    return this.getClientConfig(clientId).conversation;
  }

  /**
   * Obtém configuração da IA para um cliente
   */
  getAIConfig(clientId: string) {
    return this.getClientConfig(clientId).ai_config;
  }

  /**
   * Obtém base de conhecimento para um cliente
   */
  getKnowledgeBase(clientId: string) {
    return this.getClientConfig(clientId).knowledge_base;
  }

  /**
   * Obtém features habilitadas para um cliente
   */
  getFeatures(clientId: string) {
    return this.getClientConfig(clientId).features;
  }

  /**
   * Monta o system prompt personalizado para um cliente
   */
  buildSystemPrompt(clientId: string, context: {
    customerName?: string;
    customerPhone?: string;
    preferredService?: string;
    conversationStage?: string;
    appointmentDate?: string;
    appointmentTime?: string;
  }): string {
    const clientConfig = this.getClientConfig(clientId);
    const servicesList = this.getFormattedServicesList(clientId);
    const availableTimes = this.getAvailableTimes(clientId).join(', ');

    let prompt = clientConfig.ai_config.system_prompt_template;

    // Substituir placeholders
    prompt = prompt.replace('{personality_name}', clientConfig.business.personality.name);
    prompt = prompt.replace('{personality_tone}', clientConfig.business.personality.tone);
    prompt = prompt.replace('{business_name}', clientConfig.business.name);
    prompt = prompt.replace('{services_list}', servicesList);
    prompt = prompt.replace('{available_times}', availableTimes);
    prompt = prompt.replace('{customer_name}', context.customerName || 'não identificado');
    prompt = prompt.replace('{customer_phone}', context.customerPhone || 'não informado');
    prompt = prompt.replace('{preferred_service}', context.preferredService || 'não definido');
    prompt = prompt.replace('{conversation_stage}', context.conversationStage || 'greeting');
    prompt = prompt.replace('{appointment_date}', context.appointmentDate || 'não definida');
    prompt = prompt.replace('{appointment_time}', context.appointmentTime || 'não definido');

    return prompt;
  }

  /**
   * Obtém resposta off-topic para um cliente
   */
  getOffTopicRedirect(clientId: string): string {
    const knowledgeBase = this.getKnowledgeBase(clientId);
    const responses = knowledgeBase.off_topic_responses;
    return responses[Math.floor(Math.random() * responses.length)];
  }

  /**
   * Obtém resposta para pergunta de preço
   */
  getPriceInquiryResponse(clientId: string, serviceKey?: ServiceKey): string {
    const knowledgeBase = this.getKnowledgeBase(clientId);

    if (serviceKey) {
      const service = this.getServiceByKey(clientId, serviceKey);
      if (service) {
        return `O ${service.name} tem ${service.price}. Quer que eu te mostre os horários disponíveis para agendar?`;
      }
    }

    const all = this.getFormattedServicesList(clientId);
    const response = knowledgeBase.price_inquiries[Math.floor(Math.random() * knowledgeBase.price_inquiries.length)];
    return `${response}\n\n${all}`;
  }

  /**
   * Obtém resposta para pergunta de disponibilidade
   */
  getAvailabilityResponse(clientId: string, serviceKey?: ServiceKey): string {
    const knowledgeBase = this.getKnowledgeBase(clientId);

    if (!serviceKey) {
      const list = this.getFormattedServicesList(clientId);
      const response = knowledgeBase.availability_responses[Math.floor(Math.random() * knowledgeBase.availability_responses.length)];
      return `${response}\n\n${list}`;
    }

    // Implementar lógica de disponibilidade por serviço
    const service = this.getServiceByKey(clientId, serviceKey);
    if (!service) {
      const list = this.getFormattedServicesList(clientId);
      return `Qual serviço você gostaria?\n\n${list}`;
    }

    // Por enquanto, usar horários padrão
    const availableTimes = this.getAvailableTimes(clientId).join(' | ');
    return `Para ${service.name}, tenho estes horários: ${availableTimes}. Qual você prefere?`;
  }

  /**
   * Obtém a integração do Google Calendar para um cliente
   */
  getGoogleCalendarIntegration(clientId: string): GoogleCalendarIntegration | null {
    const clientConfig = this.getClientConfig(clientId);
    return clientConfig.integrations?.google_calendar || null;
  }

  /**
   * Verifica se o Google Calendar está habilitado para um cliente
   */
  isGoogleCalendarEnabled(clientId: string): boolean {
    const integration = this.getGoogleCalendarIntegration(clientId);
    return integration?.enabled || false;
  }

  /**
   * Obtém as credenciais do Google Calendar para um cliente
   */
  getGoogleCalendarCredentials(clientId: string) {
    const integration = this.getGoogleCalendarIntegration(clientId);
    if (!integration) {
      throw new Error(`Integração Google Calendar não configurada para cliente ${clientId}`);
    }
    return integration.credentials;
  }

  /**
   * Obtém as configurações do Google Calendar para um cliente
   */
  getGoogleCalendarSettings(clientId: string) {
    const integration = this.getGoogleCalendarIntegration(clientId);
    if (!integration) {
      throw new Error(`Integração Google Calendar não configurada para cliente ${clientId}`);
    }
    return integration.settings;
  }

  /**
   * Valida se as credenciais do Google Calendar estão completas
   */
  validateGoogleCalendarCredentials(clientId: string): { valid: boolean; errors: string[] } {
    const errors: string[] = [];

    try {
      const credentials = this.getGoogleCalendarCredentials(clientId);

      if (!credentials.client_id) {
        errors.push('Client ID não configurado');
      }

      if (!credentials.client_secret) {
        errors.push('Client Secret não configurado');
      }

      if (!credentials.redirect_uri) {
        errors.push('Redirect URI não configurado');
      }

      if (!credentials.calendar_id) {
        errors.push('Calendar ID não configurado');
      }

      return { valid: errors.length === 0, errors };
    } catch (error) {
      errors.push(`Erro ao validar credenciais: ${error.message}`);
      return { valid: false, errors };
    }
  }
}
