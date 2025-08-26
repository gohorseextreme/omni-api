/* eslint-disable @typescript-eslint/no-explicit-any */
import { WhatsappApiWebhookEvent } from '@utils/types/whatsapp-api.types';
import { Instance } from '@entities/instances.entity';

/**
 * Interface comum para todos os flow services
 * Define o contrato que todos os flows de cliente devem implementar
 */
export interface FlowService {
  // Método principal que todos os flows devem implementar
  handleMessage(
    message: WhatsappApiWebhookEvent,
    instance: Instance,
    context?: {
      tenantId: string;
      [key: string]: any;
    }
  ): Promise<string | string[]>;

  // Métodos opcionais para funcionalidades avançadas
  processHumanResponse?: (
    instance: Instance,
    humanMessage: string,
    customerPhone?: string,
  ) => Promise<void>;

  getSessionStats?: () => any;
  getConfig?: () => any;
  healthCheck?: () => any;
}

/**
 * Contexto passado para os flow services
 */
export interface FlowContext {
  tenantId: string;
  companyId: string | number;
  customerPhone: string;
  [key: string]: any;
}
