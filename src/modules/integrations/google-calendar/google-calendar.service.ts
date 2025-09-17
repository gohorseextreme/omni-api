// google-calendar.service.ts
import { Injectable, Logger } from '@nestjs/common';
import { google, calendar_v3 } from 'googleapis';
import { ConfigService } from '@nestjs/config';

export interface CalendarEventInput {
  summary: string;
  description?: string;
  start: { dateTime: string; timeZone: string };
  end: { dateTime: string; timeZone: string };
  attendees?: Array<{ email: string; displayName?: string }>;
}

@Injectable()
export class GoogleCalendarService {
  private readonly logger = new Logger(GoogleCalendarService.name);
  private calendar: calendar_v3.Calendar;
  private calendarId: string;
  private mode: 'oauth' | 'service_account' | 'stub' = 'stub';
  private oauth2?: InstanceType<typeof google.auth.OAuth2>;

  constructor(private readonly config: ConfigService) {
    const calendarId = this.config.get<string>('GOOGLE_CALENDAR_ID') || 'primary';
    this.calendarId = calendarId;
    
    // Preferir OAuth2 (usuário) se variáveis estiverem presentes
    const clientId = this.config.get<string>('GOOGLE_OAUTH_CLIENT_ID');
    const clientSecret = this.config.get<string>('GOOGLE_OAUTH_CLIENT_SECRET');
    const redirectUri = this.config.get<string>('GOOGLE_OAUTH_REDIRECT_URI');
    const refreshToken = this.config.get<string>('GOOGLE_OAUTH_REFRESH_TOKEN');

    if (clientId && clientSecret && redirectUri) {
      this.oauth2 = new google.auth.OAuth2(clientId, clientSecret, redirectUri);
      if (refreshToken) {
        this.oauth2.setCredentials({ refresh_token: refreshToken });
        this.calendar = google.calendar({ version: 'v3', auth: this.oauth2 });
        this.mode = 'oauth';
        this.logger.debug(`Google Calendar autenticado via OAuth2 (refresh token). calendarId=${this.calendarId}`);
        return;
      }
      // Sem refresh token ainda: ficará aguardando exchange via getAuthUrl/exchangeCodeForTokens
      this.mode = 'oauth';
      this.calendar = undefined as unknown as calendar_v3.Calendar;
      this.logger.warn('OAuth2 configurado sem refresh token. Gere o consent URL e troque o code. Variáveis: GOOGLE_OAUTH_CLIENT_ID/SECRET/REDIRECT_URI');
      return;
    }

    // Fallback: Service Account (caso queira manter compatibilidade)
    const serviceAccountJson = this.config.get<string>('GOOGLE_SERVICE_ACCOUNT_JSON');
    if (serviceAccountJson) {
      try {
        const creds = JSON.parse(serviceAccountJson);
        const scopes = ['https://www.googleapis.com/auth/calendar'];
        const auth = new google.auth.JWT(
          creds.client_email,
          undefined,
          creds.private_key,
          scopes,
        );
        this.calendar = google.calendar({ version: 'v3', auth });
        this.mode = 'service_account';
        this.logger.debug(`Google Calendar autenticado via Service Account. calendarId=${this.calendarId}`);
        return;
      } catch (err) {
        this.logger.error('Falha ao configurar Service Account:', err);
      }
    }

    // Stub
    this.calendar = undefined as unknown as calendar_v3.Calendar;
    this.mode = 'stub';
    this.logger.warn('Google Calendar em modo STUB (sem OAuth2 e sem Service Account).');
  }

  async createEvent(event: CalendarEventInput, overrideCalendarId?: string): Promise<{ id: string }> {
    if (!this.calendar) {
      // Fallback stub
      this.logger.debug(`STUB GoogleCalendar.createEvent -> ${JSON.stringify(event)} calendarId=${overrideCalendarId || this.calendarId}`);
      return { id: `evt_${Date.now()}` };
    }

    try {
      this.logger.debug(
        `GoogleCalendar.insert start=${event.start.dateTime} end=${event.end.dateTime} summary="${event.summary}" calendarId=${overrideCalendarId || this.calendarId} mode=${this.mode}`,
      );
      const res = await this.calendar.events.insert({
        calendarId: overrideCalendarId || this.calendarId,
        requestBody: event as calendar_v3.Schema$Event,
      });
      this.logger.debug(`Google raw response status=${res.status} dataId=${res.data.id}`);
      const id = res.data.id || `evt_${Date.now()}`;
      this.logger.debug(`GoogleCalendar.insert success id=${id}`);
      return { id };
    } catch (err) {
      this.logger.error('GoogleCalendar.insert error', err);
      throw err;
    }
  }

  // ===== OAuth2 Helpers =====
  getAuthUrl(): string | null {
    if (!this.oauth2) return null;
    const scopes = ['https://www.googleapis.com/auth/calendar'];
    const url = (this.oauth2 as unknown as { generateAuthUrl: (opts: unknown) => string }).generateAuthUrl({
      access_type: 'offline',
      scope: scopes,
      prompt: 'consent',
    }) as string;
    return url as string;
  }

  async exchangeCodeForTokens(code: string): Promise<{ refreshToken?: string }> {
    if (!this.oauth2) return {};
    const { tokens } = await this.oauth2.getToken(code);
    this.oauth2.setCredentials(tokens);
    if (tokens.refresh_token) {
      this.logger.debug('Refresh token obtido para o Google OAuth2.');
    } else {
      this.logger.warn('Tokens obtidos, mas sem refresh_token (pode já existir).');
    }
    // Atualizar calendar client
    this.calendar = google.calendar({ version: 'v3', auth: this.oauth2 });
    const refreshToken: string | undefined = tokens.refresh_token ?? undefined;
    return { refreshToken };
  }
}
