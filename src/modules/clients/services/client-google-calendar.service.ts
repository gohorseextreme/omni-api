import { Injectable, Logger } from '@nestjs/common';
import { google, calendar_v3 } from 'googleapis';
import { GoogleCalendarSettings, GoogleCalendarIntegration } from '../types/manifest.types';

export interface ClientCalendarEventInput {
  summary: string;
  description?: string;
  start: { dateTime: string; timeZone: string };
  end: { dateTime: string; timeZone: string };
  attendees?: Array<{ email: string; displayName?: string }>;
}

export interface ClientCalendarAvailabilityQuery {
  timeMin: string;
  timeMax: string;
  timeZone?: string;
  items: Array<{ id: string }>;
}

@Injectable()
export class ClientGoogleCalendarService {
  private readonly logger = new Logger(ClientGoogleCalendarService.name);
  private calendar: calendar_v3.Calendar | null = null;
  private oauth2: InstanceType<typeof google.auth.OAuth2> | null = null;
  private isAuthenticated: boolean = false;
  private clientId: string;
  private settings: GoogleCalendarSettings | null = null;

  constructor() {}

  /**
   * Configura o serviço com as credenciais específicas do cliente
   */
  configure(integration: GoogleCalendarIntegration, clientId: string): void {
    this.clientId = clientId;
    this.settings = integration.settings;

    if (!integration.enabled) {
      this.logger.warn(`Google Calendar desabilitado para cliente ${clientId}`);
      return;
    }

    const credentials = integration.credentials;
    this.logger.log(`🔧 Configurando Google Calendar para cliente ${clientId}`);
    this.logger.log(`📋 Client ID: ${credentials.client_id?.substring(0, 20)}...`);
    this.logger.log(`🔑 Refresh Token presente: ${!!credentials.refresh_token}`);

    // Validar credenciais obrigatórias
    if (!credentials.client_id || !credentials.client_secret) {
      this.logger.error(`❌ Credenciais incompletas para cliente ${clientId}`);
      throw new Error(`Credenciais do Google Calendar não configuradas para cliente ${clientId}`);
    }

    try {
      // Configurar OAuth2
      this.oauth2 = new google.auth.OAuth2(
        credentials.client_id,
        credentials.client_secret,
        credentials.redirect_uri
      );

      // Configurar refresh token se disponível
      if (credentials.refresh_token && credentials.refresh_token !== 'SEU_REFRESH_TOKEN_AQUI') {
        this.logger.log(`🔄 Configurando refresh token para cliente ${clientId}`);
        this.oauth2.setCredentials({
          refresh_token: credentials.refresh_token
        });
        this.calendar = google.calendar({ version: 'v3', auth: this.oauth2 });
        this.isAuthenticated = true;
        this.logger.log(`✅ Google Calendar configurado com sucesso para cliente ${clientId}`);
      } else {
        this.logger.warn(`⚠️ Refresh token não configurado para cliente ${clientId}`);
        this.isAuthenticated = false;
      }
    } catch (error) {
      this.logger.error(`❌ Erro ao configurar Google Calendar para cliente ${clientId}:`, error);
      throw error;
    }
  }

  /**
   * Verifica se o serviço está configurado e autenticado
   */
  isReady(): boolean {
    return this.calendar !== null && this.isAuthenticated;
  }

  /**
   * Cria um evento no calendário do cliente
   */
  async createEvent(event: ClientCalendarEventInput): Promise<{ id: string }> {
    if (!this.isReady()) {
      throw new Error(`Google Calendar não configurado para cliente ${this.clientId}`);
    }

    try {
      this.logger.debug(
        `Criando evento no calendário do cliente ${this.clientId}: ${event.summary} em ${event.start.dateTime}`
      );

      const calendarId = this.settings?.timezone || 'primary';

      const response = await this.calendar!.events.insert({
        calendarId: calendarId,
        requestBody: event as calendar_v3.Schema$Event,
      });

      const eventId = response.data.id;
      if (!eventId) {
        throw new Error('Falha ao obter ID do evento criado');
      }

      this.logger.debug(`Evento criado com sucesso: ${eventId}`);
      return { id: eventId };
    } catch (error) {
      this.logger.error(`Erro ao criar evento para cliente ${this.clientId}:`, error);
      throw error;
    }
  }

  /**
   * Lista eventos do calendário
   */
  async listEvents(options: {
    calendarId?: string;
    timeMin?: string;
    timeMax?: string;
    maxResults?: number;
  } = {}): Promise<calendar_v3.Schema$Event[]> {
    if (!this.isReady()) {
      throw new Error(`Google Calendar não configurado para cliente ${this.clientId}`);
    }

    try {
      const calendarId = options.calendarId || 'primary';
      const response = await this.calendar!.events.list({
        calendarId,
        timeMin: options.timeMin,
        timeMax: options.timeMax,
        maxResults: options.maxResults || 10,
        singleEvents: true,
        orderBy: 'startTime',
      });

      return response.data.items || [];
    } catch (error) {
      this.logger.error(`Erro ao listar eventos para cliente ${this.clientId}:`, error);
      throw error;
    }
  }

  /**
   * Verifica disponibilidade no calendário
   */
  async checkAvailability(query: ClientCalendarAvailabilityQuery): Promise<calendar_v3.Schema$FreeBusyResponse> {
    if (!this.isReady()) {
      throw new Error(`Google Calendar não configurado para cliente ${this.clientId}`);
    }

    try {
      const response = await this.calendar!.freebusy.query({
        requestBody: {
          timeMin: query.timeMin,
          timeMax: query.timeMax,
          timeZone: query.timeZone || this.settings?.timezone || 'America/Sao_Paulo',
          items: query.items,
        },
      });

      return response.data;
    } catch (error) {
      this.logger.error(`Erro ao verificar disponibilidade para cliente ${this.clientId}:`, error);
      throw error;
    }
  }

  /**
   * Atualiza um evento existente
   */
  async updateEvent(eventId: string, event: Partial<ClientCalendarEventInput>): Promise<{ id: string }> {
    if (!this.isReady()) {
      throw new Error(`Google Calendar não configurado para cliente ${this.clientId}`);
    }

    try {
      const calendarId = this.settings?.timezone || 'primary';

      const response = await this.calendar!.events.update({
        calendarId,
        eventId,
        requestBody: event as calendar_v3.Schema$Event,
      });

      return { id: response.data.id || eventId };
    } catch (error) {
      this.logger.error(`Erro ao atualizar evento ${eventId} para cliente ${this.clientId}:`, error);
      throw error;
    }
  }

  /**
   * Remove um evento do calendário
   */
  async deleteEvent(eventId: string): Promise<void> {
    if (!this.isReady()) {
      throw new Error(`Google Calendar não configurado para cliente ${this.clientId}`);
    }

    try {
      const calendarId = this.settings?.timezone || 'primary';

      await this.calendar!.events.delete({
        calendarId,
        eventId,
      });

      this.logger.debug(`Evento ${eventId} removido com sucesso`);
    } catch (error) {
      this.logger.error(`Erro ao remover evento ${eventId} para cliente ${this.clientId}:`, error);
      throw error;
    }
  }

  /**
   * Obtém a URL de autorização OAuth2
   */
  getAuthUrl(): string | null {
    if (!this.oauth2) return null;

    const scopes = ['https://www.googleapis.com/auth/calendar'];
    return this.oauth2.generateAuthUrl({
      access_type: 'offline',
      scope: scopes,
      prompt: 'consent',
    });
  }

  /**
   * Troca código de autorização por tokens
   */
  async exchangeCodeForTokens(code: string): Promise<{ refreshToken?: string }> {
    if (!this.oauth2) {
      throw new Error('OAuth2 não configurado');
    }

    try {
      const { tokens } = await this.oauth2.getToken(code);
      this.oauth2.setCredentials(tokens);

      if (tokens.refresh_token) {
        this.logger.debug('Refresh token obtido com sucesso');
        this.isAuthenticated = true;
        this.calendar = google.calendar({ version: 'v3', auth: this.oauth2 });
      }

      return { refreshToken: tokens.refresh_token || undefined };
    } catch (error) {
      this.logger.error('Erro ao trocar código por tokens:', error);
      throw error;
    }
  }

  /**
   * Obtém as configurações do calendário do cliente
   */
  getSettings(): GoogleCalendarSettings | null {
    return this.settings;
  }

  /**
   * Valida se as configurações estão corretas
   */
  validateConfiguration(): { valid: boolean; errors: string[] } {
    const errors: string[] = [];

    if (!this.settings) {
      errors.push('Configurações não encontradas');
      return { valid: false, errors };
    }

    if (!this.settings.timezone) {
      errors.push('Timezone não configurada');
    }

    if (!this.settings.working_hours?.start || !this.settings.working_hours?.end) {
      errors.push('Horário de funcionamento não configurado');
    }

    if (!this.settings.working_days || this.settings.working_days.length === 0) {
      errors.push('Dias de funcionamento não configurados');
    }

    return { valid: errors.length === 0, errors };
  }
}
