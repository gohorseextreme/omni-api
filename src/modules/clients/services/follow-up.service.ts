import { Injectable, Logger } from '@nestjs/common';
import { IntegrationWhatsappService } from '@modules/integrations/whatsapp/whatsapp.service';
import { TextMessagePresence } from '@utils/types/whatsapp-api.types';

@Injectable()
export class FollowUpService {
  private readonly logger = new Logger(FollowUpService.name);
  private readonly timers = new Map<string, NodeJS.Timeout[]>();

  private key(tenantId: string, phone: string): string {
    return `${tenantId}::${phone}`;
  }

  constructor(private readonly whatsapp: IntegrationWhatsappService) {}

  startFollowUps(
    tenantId: string,
    phone: string,
    instance: { instanceName: string; hash: string },
  ): void {
    const key = this.key(tenantId, phone);
    this.cancelFollowUps(tenantId, phone);

    const oneHour = 60 * 60 * 1000;
    const timers: NodeJS.Timeout[] = [];

    const send = async (text: string) => {
      try {
        const formatted = phone.includes('@') ? phone : `${phone}@s.whatsapp.net`;
        await this.whatsapp.sendPlainText(
          {
            number: formatted,
            text,
            options: {
              delay: 800,
              linkPreview: false,
              presence: TextMessagePresence.COMPOSING,
            },
          },
          instance.instanceName,
          instance.hash,
        );
      } catch (err) {
        this.logger.error(`Erro ao enviar follow-up: ${String(err)}`);
      }
    };

    // 1º follow-up: 1 hora após fim
    timers.push(setTimeout(() => {
      void send('Oi! Aqui é do salão Roberta Brito 💖. Posso te ajudar a concluir seu agendamento?');
    }, oneHour));

    // 2º follow-up: 24h após o 1º
    timers.push(setTimeout(() => {
      void send('Passando para lembrar com carinho ✨. Quer avançar com seu horário no Roberta Brito?');
    }, oneHour + 24 * oneHour));

    // 3º follow-up: 3 dias após o 2º
    timers.push(setTimeout(() => {
      void send('Último lembrete 💅. Se preferir, posso te enviar os horários disponíveis para fechar agora.');
    }, oneHour + 24 * oneHour + 3 * 24 * oneHour));

    this.timers.set(key, timers);
  }

  cancelFollowUps(tenantId: string, phone: string): void {
    const key = this.key(tenantId, phone);
    const arr = this.timers.get(key);
    if (arr) {
      arr.forEach((t) => clearTimeout(t));
      this.timers.delete(key);
    }
  }
}


