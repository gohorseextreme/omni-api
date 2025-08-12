import { Module } from '@nestjs/common';
import { MailerLiteService } from './mailerlite.service';

@Module({
  providers: [MailerLiteService],
  exports: [MailerLiteService],
})
export class MailerliteModule {}
