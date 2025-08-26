import { Module } from '@nestjs/common';
import { WebhookController } from './webhook.controller';
import { TicketsService } from '@modules/tickets/tickets.service';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Ticket } from '@entities/ticket.entity';
import { TicketMessage } from '@entities/ticket-message.entity';
import { CustomersModule } from '@modules/customers/customers.module';
import { CompaniesModule } from '@modules/companies/companies.module';
import { HttpModule } from '@nestjs/axios';
import { AgentsModule } from '@modules/agents/agents.module';
import { ChatGateway } from '@gateway/chat.gateway';
import { JwtModule } from '@nestjs/jwt';
import { UsersModule } from '@modules/users/users.module';
import { User } from '@entities/user.entity';
import { TeamsModule } from '@modules/teams/teams.module';
import { WorkflowsModule } from '@modules/workflows/workflows.module';
import { SubscriptionModule } from '@modules/subscription/subscription.module';
import { StripeModule } from '@modules/integrations/stripe/stripe.module';
import { OpenAIService } from '@modules/integrations/openai/openai.service';
import { IntegrationsService } from '@modules/integrations/integrations.service';
import { Integration } from '@entities/integration.entity';
import { S3Service } from '@config/s3.service';
import { IntegrationsModule } from '@modules/integrations/integrations.module';
import { ClientsModule } from '@modules/clients/clients.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Ticket, TicketMessage, User, Integration]),
    CustomersModule,
    CompaniesModule,
    HttpModule,
    AgentsModule,
    JwtModule,
    UsersModule,
    TeamsModule,
    WorkflowsModule,
    SubscriptionModule,
    StripeModule,
    IntegrationsModule,
    ClientsModule
  ],
  controllers: [WebhookController],
  providers: [
    TicketsService,
    ChatGateway,
    OpenAIService,
    S3Service,
    IntegrationsService,
  ],
})
export class WebhookModule {}
