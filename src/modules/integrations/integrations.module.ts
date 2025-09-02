import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { ConfigModule } from '@nestjs/config';
import { OpenAIService } from './openai/openai.service';
import { OpenAISDKService } from './openai/openai-sdk.service';
import { IntegrationWhatsappService } from './whatsapp/whatsapp.service';
import { IntegrationWhatsappModule } from './whatsapp/whatsapp.module';
import { GoogleCalendarService } from './google-calendar/google-calendar.service';
import { DeepSeekService } from './deepseek/deepseek.service';

@Module({
  imports: [
    HttpModule,
    ConfigModule,
    IntegrationWhatsappModule,
  ],
  providers: [
    OpenAIService,
    OpenAISDKService,
    IntegrationWhatsappService,
    GoogleCalendarService,
    DeepSeekService,
  ],
  exports: [
    OpenAIService,
    OpenAISDKService,
    DeepSeekService,
    IntegrationWhatsappService,
    GoogleCalendarService,
  ],
})
export class IntegrationsModule {}
