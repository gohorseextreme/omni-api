import { Injectable, Logger } from '@nestjs/common';
import { ClientGoogleCalendarService } from './client-google-calendar.service';
import { ConfigurationService } from './configuration.service';

@Injectable()
export class ClientCalendarManagerService {
  private readonly logger = new Logger(ClientCalendarManagerService.name);
  private calendarInstances: Map<string, ClientGoogleCalendarService> = new Map();

  constructor(
    private readonly configService: ConfigurationService,
  ) {}

  /**
   * Obtém ou cria uma instância do serviço de calendário para um cliente específico
   */
  getClientCalendar(clientId: string): ClientGoogleCalendarService {
    if (this.calendarInstances.has(clientId)) {
      return this.calendarInstances.get(clientId)!;
    }

    // Criar nova instância para o cliente
    const calendarService = new ClientGoogleCalendarService();

    // Verificar se o Google Calendar está habilitado para este cliente
    if (!this.configService.isGoogleCalendarEnabled(clientId)) {
      this.logger.warn(`Google Calendar não está habilitado para cliente ${clientId}`);
      this.calendarInstances.set(clientId, calendarService);
      return calendarService;
    }

    try {
      // Validar credenciais antes de configurar
      const validation = this.configService.validateGoogleCalendarCredentials(clientId);
      if (!validation.valid) {
        this.logger.error(`Credenciais inválidas para cliente ${clientId}:`, validation.errors);
        throw new Error(`Credenciais do Google Calendar inválidas para cliente ${clientId}: ${validation.errors.join(', ')}`);
      }

      // Obter integração e configurar o serviço
      const integration = this.configService.getGoogleCalendarIntegration(clientId);
      if (integration) {
        calendarService.configure(integration, clientId);
        this.logger.log(`✅ Serviço Google Calendar configurado para cliente ${clientId}`);
      }

      this.calendarInstances.set(clientId, calendarService);
      return calendarService;

    } catch (error) {
      this.logger.error(`Erro ao configurar Google Calendar para cliente ${clientId}:`, error);
      // Ainda assim armazenar a instância para evitar tentar configurar novamente
      this.calendarInstances.set(clientId, calendarService);
      throw error;
    }
  }

  /**
   * Verifica se o calendário está pronto para uso para um cliente específico
   */
  isClientCalendarReady(clientId: string): boolean {
    try {
      const calendar = this.getClientCalendar(clientId);
      return calendar.isReady();
    } catch (error) {
      this.logger.debug(`Calendário não está pronto para cliente ${clientId}:`, error.message);
      return false;
    }
  }

  /**
   * Remove uma instância do cache (útil para recarregar configurações)
   */
  clearClientCalendar(clientId: string): void {
    if (this.calendarInstances.has(clientId)) {
      this.calendarInstances.delete(clientId);
      this.logger.log(`Instância do calendário removida do cache para cliente ${clientId}`);
    }
  }

  /**
   * Lista todos os clientes com calendários configurados
   */
  getConfiguredClients(): string[] {
    return Array.from(this.calendarInstances.keys());
  }

  /**
   * Recarrega a configuração de um cliente específico
   */
  reloadClientConfiguration(clientId: string): void {
    this.clearClientCalendar(clientId);
    // Próxima chamada irá recriar com as novas configurações
    this.logger.log(`Configuração recarregada para cliente ${clientId}`);
  }

  /**
   * Valida configurações de todos os clientes com Google Calendar habilitado
   */
  validateAllConfigurations(): { clientId: string; valid: boolean; errors: string[] }[] {
    const results: { clientId: string; valid: boolean; errors: string[] }[] = [];
    const allClients = this.configService.getAllClients();

    for (const clientId of allClients) {
      if (this.configService.isGoogleCalendarEnabled(clientId)) {
        const validation = this.configService.validateGoogleCalendarCredentials(clientId);
        results.push({
          clientId,
          valid: validation.valid,
          errors: validation.errors
        });
      }
    }

    return results;
  }

  /**
   * Obtém estatísticas dos calendários configurados
   */
  getCalendarStats(): {
    totalConfigured: number;
    ready: number;
    notReady: number;
    clients: Array<{
      clientId: string;
      ready: boolean;
      enabled: boolean;
    }>;
  } {
    const allClients = this.configService.getAllClients();
    const stats = {
      totalConfigured: 0,
      ready: 0,
      notReady: 0,
      clients: [] as Array<{
        clientId: string;
        ready: boolean;
        enabled: boolean;
      }>
    };

    for (const clientId of allClients) {
      const enabled = this.configService.isGoogleCalendarEnabled(clientId);
      if (enabled) {
        stats.totalConfigured++;
        const ready = this.isClientCalendarReady(clientId);
        if (ready) {
          stats.ready++;
        } else {
          stats.notReady++;
        }

        stats.clients.push({
          clientId,
          ready,
          enabled
        });
      }
    }

    return stats;
  }
}
