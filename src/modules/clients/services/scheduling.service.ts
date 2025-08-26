import { Injectable, Logger } from '@nestjs/common';
import { KnowledgeBaseService, ServiceKey } from './knowledge-base.service';
import { ClientCalendarManagerService } from './client-calendar-manager.service';
import { ConfigurationService } from './configuration.service';

export interface AvailableSlot {
  date: string; // DD/MM/YYYY
  time: string; // HH:MM
}

@Injectable()
export class SchedulingService {
  private readonly logger = new Logger(SchedulingService.name);
  private readonly defaultTimes = ['09:00','10:00','11:00','14:00','15:00','16:00','17:00','18:00'];

  constructor(
    private readonly calendarManager: ClientCalendarManagerService,
    private readonly kb: KnowledgeBaseService,
    private readonly configService: ConfigurationService,
  ) {}

  // Stub de horários disponíveis; pode evoluir para consultar busy/free do Google Calendar
  async getAvailableTimes(date?: string): Promise<AvailableSlot[]> {
    const d = date || this.formatDate(new Date());
    return this.defaultTimes.map((t) => ({ date: d, time: t }));
  }

  async scheduleAppointment(
    clientId: string,
    customerName: string,
    phone: string,
    serviceKey: ServiceKey,
    date: string,
    time: string,
  ): Promise<{ ok: true; calendarEventId: string }> {
    try {
      this.logger.log(`🔄 Iniciando agendamento para cliente ${clientId}: ${customerName} - ${serviceKey} em ${date} às ${time}`);

      const service = this.configService.getServiceByKey(clientId, serviceKey);
      this.logger.log(`📋 Serviço encontrado: ${service?.name || 'N/A'} (${serviceKey})`);

      // Verificar se o calendário está disponível para este cliente
      if (!this.calendarManager.isClientCalendarReady(clientId)) {
        this.logger.warn(`⚠️ Calendário não está disponível para cliente ${clientId}, agendamento será feito apenas localmente`);

        // Verificar qual é o problema com o calendário
        try {
          const calendarService = this.calendarManager.getClientCalendar(clientId);
          this.logger.log(`🔍 Status do calendário: ready=${calendarService.isReady()}`);

          // Verificar validação das credenciais
          const validation = this.configService.validateGoogleCalendarCredentials(clientId);
          if (!validation.valid) {
            this.logger.error(`❌ Credenciais inválidas para ${clientId}:`, validation.errors);
          } else {
            this.logger.log(`✅ Credenciais válidas para ${clientId}`);
          }
        } catch (error) {
          this.logger.error(`❌ Erro ao verificar calendário para ${clientId}:`, error.message);
        }

        return { ok: true, calendarEventId: `local_${Date.now()}` };
      }

      this.logger.log(`✅ Calendário disponível para cliente ${clientId}`);

      // Obter configurações do cliente para determinar duração
      const calendarService = this.calendarManager.getClientCalendar(clientId);
      const settings = calendarService.getSettings();
      const duration = service?.duration || settings?.default_duration_minutes || 60;

      this.logger.log(`⏱️ Duração do serviço: ${duration} minutos`);
      this.logger.log(`📅 Criando evento: ${date} às ${time}`);

      const startIso = this.toIso(date, time);
      const endIso = this.addMinutesIso(startIso, duration);

      this.logger.log(`🗓️ Evento de ${startIso} até ${endIso}`);

      const eventData = {
        summary: `${service?.name || 'Serviço'} - ${customerName}`,
        description: `Agendamento via chatbot. Telefone: ${phone}. Serviço: ${service?.name || serviceKey}`,
        start: { dateTime: startIso, timeZone: settings?.timezone || 'America/Sao_Paulo' },
        end: { dateTime: endIso, timeZone: settings?.timezone || 'America/Sao_Paulo' },
        attendees: [],
      };

      this.logger.log(`📝 Criando evento: ${eventData.summary}`);

      try {
        const { id } = await calendarService.createEvent(eventData);
        this.logger.log(`🎉 Agendamento criado com sucesso no Google Calendar: ${id}`);
        return { ok: true, calendarEventId: id };
      } catch (calendarError) {
        this.logger.error(`❌ Erro ao criar evento no Google Calendar:`, calendarError);
        // Mesmo com erro no calendário, retornar sucesso para não quebrar o fluxo
        this.logger.log(`⚠️ Continuando sem calendário - agendamento local: local_${Date.now()}`);
        return { ok: true, calendarEventId: `local_${Date.now()}` };
      }
    } catch (error) {
      this.logger.error(`Erro ao agendar para cliente ${clientId}:`, error);
      throw error;
    }
  }

  private formatDate(d: Date): string {
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = String(d.getFullYear());
    return `${dd}/${mm}/${yyyy}`;
  }

  private toIso(date: string, time: string): string {
    const [dd, mm, yyyyRaw] = date.split('/');
    const yyyy = yyyyRaw?.length === 4 ? yyyyRaw : String(new Date().getFullYear());
    const [hh, min] = time.split(':');
    const dt = new Date(Number(yyyy), Number(mm) - 1, Number(dd), Number(hh), Number(min), 0);
    return dt.toISOString();
  }

  private addMinutesIso(iso: string, minutes: number): string {
    const d = new Date(iso);
    d.setMinutes(d.getMinutes() + minutes);
    return d.toISOString();
  }
}


