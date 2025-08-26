import { Injectable, Logger } from '@nestjs/common';
import { IntegrationWhatsappService } from '@modules/integrations/whatsapp/whatsapp.service';
import { Instance } from '@entities/instances.entity';
import type { TextMessageOptionsDto } from '@modules/integrations/dto/whatsapp-api-integration.dto';

@Injectable()
export class MessagingService {
  private readonly logger = new Logger(MessagingService.name);

  constructor(private readonly whatsapp: IntegrationWhatsappService) {}

  /**
   * Envia texto com até 2 tentativas e logs detalhados
   */
  async sendTextWithRetry(instance: Instance, number: string, text: string, attempts: number = 2): Promise<void> {
    const formatted = number.includes('@') ? number : `${number}@s.whatsapp.net`;
    let lastError: unknown = null;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      try {
        const options: Partial<TextMessageOptionsDto> = { delay: 500, linkPreview: false };
        await this.whatsapp.sendPlainText(
          { number: formatted, text, options },
          instance.instanceName,
          instance.hash,
        );
        this.logger.log(`[sendTextWithRetry] Enviado para ${formatted} (tentativa ${attempt}/${attempts})`);
        return;
      } catch (error) {
        lastError = error;
        this.logger.warn(`[sendTextWithRetry] Falha tentativa ${attempt}/${attempts} para ${formatted}: ${error?.message || error}`);
        if (attempt < attempts) {
          await new Promise((r) => setTimeout(r, 750));
        }
      }
    }
    this.logger.error(`[sendTextWithRetry] Erro definitivo ao enviar para ${formatted}: ${lastError instanceof Error ? lastError.message : String(lastError)}`);
    throw lastError instanceof Error ? lastError : new Error('Falha ao enviar mensagem');
  }
}


