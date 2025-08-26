import { Injectable, Logger } from '@nestjs/common';
import { Instance } from '@entities/instances.entity';
import { FollowUpService } from './follow-up.service';
import { ServiceKey } from './knowledge-base.service';

export type ConversationStage =
  | 'greeting'
  | 'service_selection'
  | 'scheduling'
  | 'confirmation'
  | 'completed';

export interface SessionState {
  tenantId: string;
  phone: string;
  name?: string;
  instanceName?: string;
  instanceHash?: string;
  activeTicketId?: number;
  preferredService?: ServiceKey;
  appointmentDate?: string;
  appointmentTime?: string;
  stage: ConversationStage;
  hasAppointment: boolean;
  lastActiveAtMs: number;
  closedAtMs?: number;
  closedReason?: 'inactive' | 'scheduled' | 'user_end';
}

@Injectable()
export class ConversationStateService {
  private readonly logger = new Logger(ConversationStateService.name);
  private readonly sessions = new Map<string, SessionState>();
  private readonly inactivityTimers = new Map<string, NodeJS.Timeout>();

  private readonly INACTIVITY_MS = 60 * 60 * 1000; // 1h

  constructor(private readonly followUps: FollowUpService) {}

  private makeKey(tenantId: string, phone: string): string {
    return `${tenantId}::${phone}`;
  }

  getOrCreateSession(
    tenantId: string,
    phone: string,
    name?: string,
    instance?: { instanceName: string; hash: string },
  ): SessionState {
    const key = this.makeKey(tenantId, phone);
    const existing = this.sessions.get(key);
    if (existing) {
      if (instance) {
        existing.instanceName = instance.instanceName;
        existing.instanceHash = instance.hash;
      }
      return existing;
    }
    const session: SessionState = {
      tenantId,
      phone,
      name,
      instanceName: instance?.instanceName,
      instanceHash: instance?.hash,
      stage: 'greeting',
      hasAppointment: false,
      lastActiveAtMs: Date.now(),
    };
    this.sessions.set(key, session);
    this.armInactivityTimer(session);
    return session;
  }

  updateActivity(tenantId: string, phone: string, instance?: { instanceName: string; hash: string }): void {
    const key = this.makeKey(tenantId, phone);
    const s = this.sessions.get(key);
    if (!s) return;
    s.lastActiveAtMs = Date.now();
    if (instance) {
      s.instanceName = instance.instanceName;
      s.instanceHash = instance.hash;
    }
    this.armInactivityTimer(s);
  }

  setStage(tenantId: string, phone: string, stage: ConversationStage): void {
    const s = this.getOrCreateSession(tenantId, phone);
    s.stage = stage;
    this.armInactivityTimer(s);
  }

  updateInfo(
    tenantId: string,
    phone: string,
    info: Partial<Pick<SessionState, 'preferredService' | 'appointmentDate' | 'appointmentTime' | 'name' | 'activeTicketId'>>,
  ): void {
    const s = this.getOrCreateSession(tenantId, phone);
    Object.assign(s, info);
    this.armInactivityTimer(s);
  }

  markScheduled(tenantId: string, phone: string): void {
    const s = this.getOrCreateSession(tenantId, phone);
    s.hasAppointment = true;
  }

  endSession(
    tenantId: string,
    phone: string,
    reason: SessionState['closedReason'],
    instance: Instance,
  ): void {
    const key = this.makeKey(tenantId, phone);
    const s = this.sessions.get(key);
    if (!s) return;
    s.closedAtMs = Date.now();
    s.closedReason = reason;
    this.clearInactivityTimer(key);

    // Follow-ups somente se não agendado
    if (!s.hasAppointment) {
      this.followUps.startFollowUps(tenantId, phone, instance);
    } else {
      this.followUps.cancelFollowUps(tenantId, phone);
    }
  }

  getSession(tenantId: string, phone: string): SessionState | undefined {
    return this.sessions.get(this.makeKey(tenantId, phone));
  }

  private armInactivityTimer(session: SessionState): void {
    const key = this.makeKey(session.tenantId, session.phone);
    this.clearInactivityTimer(key);
    const timer = setTimeout(() => {
      this.logger.debug(`Sessão inativa por 1h: ${key}`);
      if (session.instanceName && session.instanceHash) {
        this.followUps.startFollowUps(session.tenantId, session.phone, {
          instanceName: session.instanceName,
          hash: session.instanceHash,
        });
      }
      session.closedAtMs = Date.now();
      session.closedReason = 'inactive';
    }, this.INACTIVITY_MS);
    this.inactivityTimers.set(key, timer);
  }

  endSessionWithInstance(session: SessionState, instance: Instance, reason: SessionState['closedReason']): void {
    this.endSession(session.tenantId, session.phone, reason, instance);
  }

  private clearInactivityTimer(key: string): void {
    const t = this.inactivityTimers.get(key);
    if (t) {
      clearTimeout(t);
      this.inactivityTimers.delete(key);
    }
  }
}


