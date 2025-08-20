import { Module } from '@nestjs/common';
import { MailerLiteService } from 'src/integrations/mailerlite/mailerlite.service';

@Module({
  providers: [MailerLiteService],
  exports: [MailerLiteService],
})
export class MailerliteModule {}
