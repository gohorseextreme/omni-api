import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { TicketsModule } from './modules/tickets/tickets.module';
import { CustomersModule } from '@modules/customers/customers.module';
import { WebhookModule } from './modules/webhook/webhook.module';
import { CompaniesModule } from '@modules/companies/companies.module';
import { AuthModule } from '@modules/auth/auth.module';
import { UsersModule } from '@modules/users/users.module';
import { AgentsModule } from '@modules/agents/agents.module';
import { TeamsModule } from '@modules/teams/teams.module';
import { AnalyticsModule } from '@modules/analytics/analytics.module';
import { WorkflowsModule } from './modules/workflows/workflows.module';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { SubscriptionModule } from '@modules/subscription/subscription.module';
import { ScheduleModule } from '@nestjs/schedule';
import { IntegrationWhatsappModule } from './modules/integrations/whatsapp/whatsapp.module';
import { ClientsModule } from '@modules/clients/clients.module';
import { IntegrationsModule } from '@modules/integrations/integrations.module';
import { GoogleCalendarModule } from '@modules/integrations/google-calendar/google-calendar.module';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    EventEmitterModule.forRoot(),
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env.development', '.env'],
    }),
    TypeOrmModule.forRoot({
      type: 'mysql',
      host: process.env.DB_HOST,
      port: parseInt(process.env.DB_PORT || '3306'),
      username: process.env.DB_USERNAME,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_DATABASE,
      entities: [__dirname + '/**/*.entity{.ts,.js}'],
      synchronize: false,
    }),
    TicketsModule,
    CustomersModule,
    WebhookModule,
    CompaniesModule,
    AuthModule,
    UsersModule,
    AgentsModule,
    TeamsModule,
    AnalyticsModule,
    WorkflowsModule,
    SubscriptionModule,
    IntegrationWhatsappModule,
    ClientsModule,
    IntegrationsModule,
    GoogleCalendarModule
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
