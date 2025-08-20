import { Module } from '@nestjs/common';
import { WebhookController } from '../webhook/webhook.controller';
import { TicketsService } from 'src/tickets/tickets.service';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Ticket } from '../entities/ticket.entity';
import { TicketMessage } from '../entities/ticket-message.entity';
import { CustomersModule } from 'src/modules/customers.module';
import { CompaniesModule } from 'src/modules/companies.module';
import { HttpModule } from '@nestjs/axios';
import { AgentsModule } from 'src/modules/agents.module';
import { ChatGateway } from 'src/gateway/chat.gateway';
import { JwtModule } from '@nestjs/jwt';
import { UsersModule } from 'src/modules/users.module';
import { User } from 'src/entities/user.entity';
import { TeamsModule } from 'src/modules/teams.module';
import { WorkflowsModule } from 'src/modules/workflows.module';
import { SubscriptionModule } from 'src/modules/subscription.module';
import { StripeModule } from 'src/modules/stripe.module';
import { OpenAIService } from 'src/integrations/openai/openai.service';
import { S3Service } from 'src/integrations/aws/s3.service';
import { IntegrationsService } from 'src/integrations/integrations.service';
import { Integration } from 'src/entities/integration.entity';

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
