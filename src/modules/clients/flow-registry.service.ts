import { Injectable, Logger } from '@nestjs/common';
import { WhatsappApiWebhookEvent } from '@utils/types/whatsapp-api.types';
import { Instance } from '@entities/instances.entity';
import { FlowService } from './flow.service.interface';

// Interface comum para todos os flow services

// Interface legacy para compatibilidade
export interface ClientWorkflow {
  key: string;
  processMessage: (
    resp: WhatsappApiWebhookEvent,
    instance: Instance,
  ) => Promise<string>;
  processHumanResponse?: (
    instance: Instance,
    humanMessage: string,
    customerPhone?: string,
  ) => Promise<void>;
  getSessionStats?: () => unknown;
  getConfig?: () => unknown;
  healthCheck?: () => unknown;
  processMessageWithOrchestrator?: (
    resp: WhatsappApiWebhookEvent,
    instance: Instance,
  ) => Promise<string>;
}

@Injectable()
export class FlowRegistryService {
  private readonly logger = new Logger(FlowRegistryService.name);
  private readonly registry = new Map<string, FlowService>();

  constructor() {}

  /**
   * Registra um flow service para um tenant específico
   */
  registerFlow(tenantId: string, flowService: FlowService): void {
    this.registry.set(tenantId, flowService);
    this.logger.debug(`Flow registrado para tenant: ${tenantId}`);
  }

  /**
   * Obtém o flow service para um tenant
   */
  getFlow(tenantId: string): FlowService | undefined {
    return this.registry.get(tenantId);
  }

  /**
   * Verifica se existe um flow para o tenant
   */
  hasFlow(tenantId: string): boolean {
    return this.registry.has(tenantId);
  }

  /**
   * Lista todos os tenants com flows registrados
   */
  getAllTenants(): string[] {
    return Array.from(this.registry.keys());
  }

  /**
   * Remove um flow do registro
   */
  unregisterFlow(tenantId: string): boolean {
    const deleted = this.registry.delete(tenantId);
    if (deleted) {
      this.logger.debug(`Flow removido para tenant: ${tenantId}`);
    }
    return deleted;
  }

  // Mantém compatibilidade com interface antiga
  register(workflow: ClientWorkflow): void {
    this.registry.set(workflow.key, {
      handleMessage: workflow.processMessage,
      processHumanResponse: workflow.processHumanResponse,
      getSessionStats: workflow.getSessionStats,
      getConfig: workflow.getConfig,
      healthCheck: workflow.healthCheck,
    } as FlowService);
  }

  get(flowKey: string | undefined | null): FlowService | undefined {
    if (!flowKey) return undefined;
    return this.registry.get(flowKey);
  }

  list(): Array<{ key: string } & Record<string, unknown>> {
    return Array.from(this.registry.keys()).map((key) => ({
      key: key,
    }));
  }
}


