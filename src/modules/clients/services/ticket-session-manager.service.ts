import { Injectable, Logger } from '@nestjs/common';
import { TicketsService } from '@modules/tickets/tickets.service';
import { Instance } from '@entities/instances.entity';
import { TicketStatus } from '@entities/ticket.entity';
import { User, UserRole } from '@entities/user.entity';

@Injectable()
export class TicketSessionManagerService {
  private readonly logger = new Logger(TicketSessionManagerService.name);

  // Timers por ticketId para encerramento por inatividade
  private readonly inactivityTimers = new Map<number, NodeJS.Timeout>();
  private readonly INACTIVITY_MS = 60 * 60 * 1000; // 1h
  private readonly ticketCompany = new Map<number, number>();

  constructor(private readonly ticketsService: TicketsService) {}

  /**
   * Garante a existência de um ticket aberto e arma/renova timer de inatividade
   */
  async ensureActiveTicket(
    instance: Instance,
    customerPhone: string,
    customerName?: string,
  ) {
    let ticket = await this.ticketsService.findOpenTicketByPhone(
      instance.companyId,
      customerPhone,
    );
    if (!ticket) {
      // Tenta reabrir o último fechado
      ticket = await this.ticketsService.reopenLastClosedTicketByPhone(
        instance.companyId,
        customerPhone,
      );
    }
    if (!ticket) {
      ticket = await this.ticketsService.findOrCreateOpenTicketByPhone(
        instance.companyId,
        customerPhone,
        customerName || 'Cliente',
        'WHATSAPP_API',
      );
    }
    this.ticketCompany.set(ticket.id, instance.companyId);
    this.registerActivity(ticket.id);
    return ticket;
  }

  /**
   * Registra atividade no ticket (renova timer de inatividade)
   */
  registerActivity(ticketId: number): void {
    this.armInactivityTimer(ticketId);
  }

  /**
   * Encerra ticket explicitamente (ex.: pós-agendamento) e limpa timer
   */
  async closeTicket(
    ticketId: number,
    reason: 'inactive' | 'scheduled' | 'manual' = 'manual',
    companyId?: number,
  ): Promise<void> {
    try {
      this.clearInactivityTimer(ticketId);
      const resolvedCompanyId = companyId ?? this.ticketCompany.get(ticketId);
      if (!resolvedCompanyId) {
        this.logger.warn(`Não foi possível encerrar ticket ${ticketId}: companyId desconhecido.`);
        return;
      }
      await this.ticketsService.changeTicketStatus(
        { status: TicketStatus.CLOSED },
        ({ id: 0, name: 'System', role: UserRole.ADMIN, companyId: resolvedCompanyId } as unknown) as User,
        ticketId,
      );
      this.logger.log(`Ticket ${ticketId} encerrado (${reason}).`);
    } catch (error) {
      this.logger.error(`Erro ao encerrar ticket ${ticketId}: ${error.message}`, error.stack);
    }
  }

  private armInactivityTimer(ticketId: number): void {
    this.clearInactivityTimer(ticketId);
    const timer = setTimeout(() => {
      this.handleInactivityTimeout(ticketId).catch((err) =>
        this.logger.error(`Falha ao processar timeout do ticket ${ticketId}: ${err.message}`),
      );
    }, this.INACTIVITY_MS);
    this.inactivityTimers.set(ticketId, timer);
  }

  private async handleInactivityTimeout(ticketId: number): Promise<void> {
    this.logger.debug(`Encerrando ticket ${ticketId} por inatividade (1h).`);
    const companyId = this.ticketCompany.get(ticketId);
    await this.closeTicket(ticketId, 'inactive', companyId);
  }

  private clearInactivityTimer(ticketId: number): void {
    const timer = this.inactivityTimers.get(ticketId);
    if (timer) {
      clearTimeout(timer);
      this.inactivityTimers.delete(ticketId);
    }
  }
}


