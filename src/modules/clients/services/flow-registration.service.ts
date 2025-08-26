import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { FlowRegistryService } from '../flow-registry.service';
import { BeautySalonAndClinicWorkflowService } from '../beauty-salon-and-clinic/beauty-salon-and-clinic.workflow.service';
import { ConfigurationService } from './configuration.service';

@Injectable()
export class FlowRegistrationService implements OnModuleInit {
  private readonly logger = new Logger(FlowRegistrationService.name);

  constructor(
    private readonly flowRegistry: FlowRegistryService,
    private readonly beautySalonWorkflow: BeautySalonAndClinicWorkflowService,
    private readonly configService: ConfigurationService,
  ) {}

  /**
   * Executado quando o módulo é inicializado
   */
  async onModuleInit(): Promise<void> {
    await this.registerFlowsFromManifest();
  }

  /**
   * Registra flows baseado na configuração do manifest
   */
  private async registerFlowsFromManifest(): Promise<void> {
    try {
      this.logger.log('🚀 Iniciando registro de flows baseado no manifest...');

      // Obter todos os clientes do manifest
      const allClients = this.configService.getAllClients();

      for (const clientId of allClients) {
        if (this.configService.isClientActive(clientId)) {
          await this.registerClientFlow(clientId);
        }
      }

      this.logger.log('✅ Registro de flows concluído com sucesso');
    } catch (error) {
      this.logger.error(`❌ Erro ao registrar flows: ${error.message}`, error.stack);
    }
  }

  /**
   * Registra o flow apropriado para um cliente específico
   */
  private async registerClientFlow(clientId: string): Promise<void> {
    try {
      const clientConfig = this.configService.getClientConfig(clientId);
      const businessType = clientConfig.business.type;

      this.logger.debug(`Registrando flow para cliente ${clientId} (tipo: ${businessType})`);

      // Por enquanto, mapeia tipos de negócio para workflows específicos
      switch (businessType) {
        case 'beauty-salon':
        case 'clinic':
        case 'spa':
        case 'barbershop':
          // Todos os tipos de salão/clínica/spa/barbearia usam o mesmo workflow por enquanto
          this.flowRegistry.registerFlow(clientId, this.beautySalonWorkflow);
          this.logger.debug(`✅ Flow beauty-salon registrado para cliente ${clientId}`);
          break;

        default:
          this.logger.warn(`⚠️  Tipo de negócio não suportado: ${businessType} para cliente ${clientId}`);
          // Registra com o workflow genérico como fallback
          this.flowRegistry.registerFlow(clientId, this.beautySalonWorkflow);
          break;
      }
    } catch (error) {
      this.logger.error(`Erro ao registrar flow para cliente ${clientId}: ${error.message}`);
    }
  }

  /**
   * Recarrega flows para um cliente específico (útil para atualizações dinâmicas)
   */
  async reloadClientFlow(clientId: string): Promise<void> {
    try {
      // Remove o flow atual se existir
      this.flowRegistry.unregisterFlow(clientId);

      // Registra novamente
      await this.registerClientFlow(clientId);

      this.logger.log(`🔄 Flow recarregado para cliente ${clientId}`);
    } catch (error) {
      this.logger.error(`Erro ao recarregar flow para cliente ${clientId}: ${error.message}`);
      throw error;
    }
  }

  /**
   * Lista todos os flows registrados
   */
  getRegisteredFlows(): string[] {
    return this.flowRegistry.getAllTenants();
  }

  /**
   * Verifica se um flow está registrado para um cliente
   */
  isFlowRegistered(clientId: string): boolean {
    return this.flowRegistry.hasFlow(clientId);
  }
}
