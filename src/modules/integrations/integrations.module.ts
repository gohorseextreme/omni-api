import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { ConfigModule } from '@nestjs/config';
import { OpenAIService } from './openai/openai.service';
import { OpenAISDKService } from './openai/openai-sdk.service';
import { IntegrationWhatsappService } from './whatsapp/whatsapp.service';
import { GoogleCalendarService } from './google-calendar/google-calendar.service';
import { DeepSeekService } from './deepseek/deepseek.service';
import { IntegrationsController } from './integrations.controller';
import { JwtModule } from '@nestjs/jwt';
import { SubscriptionModule } from '@modules/subscription/subscription.module';
import { IntegrationsService } from './integrations.service';
import { Integration } from '@entities/integration.entity';
import { TypeOrmModule } from '@nestjs/typeorm';

@Module({
  imports: [
    HttpModule,
    ConfigModule,
    JwtModule,
    SubscriptionModule,
    TypeOrmModule.forFeature([Integration]),
  ],
  controllers: [IntegrationsController],
  providers: [
    OpenAIService,
    OpenAISDKService,
    IntegrationWhatsappService,
    GoogleCalendarService,
    DeepSeekService,
    IntegrationsService,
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
