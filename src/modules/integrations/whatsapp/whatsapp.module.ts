import { Module } from '@nestjs/common';
import { IntegrationWhatsappService } from './whatsapp.service';

@Module({
  providers: [IntegrationWhatsappService],
  exports: [IntegrationWhatsappService],
})
export class IntegrationWhatsappModule {}
