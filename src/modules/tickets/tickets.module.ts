import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { HttpModule } from '@nestjs/axios';
import { TicketsService } from './tickets.service';
import { TicketsController } from '@modules/tickets/tickets.controller';
import { Ticket } from '@entities/ticket.entity';
import { TicketMessage } from '@entities/ticket-message.entity';
import { CustomersModule } from '@modules/customers/customers.module';
import { CompaniesService } from '@modules/companies/companies.service';
import { Company } from '@entities/company.entity';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule } from '@nestjs/config';
import { ChatGateway } from '@gateway/chat.gateway';
import { AgentsModule } from '@modules/agents/agents.module';
import { UsersModule } from '@modules/users/users.module';
import { UsersService } from '@modules/users/users.service';
import { User } from '@entities/user.entity';
import { TeamsModule } from '@modules/teams/teams.module';
import { WorkflowsModule } from '@modules/workflows/workflows.module';
import { SubscriptionModule } from '@modules/subscription/subscription.module';
import { OpenAIService } from '@modules/integrations/openai/openai.service';
import { IntegrationsService } from '@modules/integrations/integrations.service';
import { Integration } from '@entities/integration.entity';
import { S3Service } from '@config/s3.service';
import { PageService } from '@utils/services/page.service';
import { IntegrationsModule } from '@modules/integrations/integrations.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Ticket, TicketMessage, Company, User, Integration]),
    CustomersModule,
    HttpModule,
    JwtModule,
    ConfigModule,
    AgentsModule,
    UsersModule,
    TeamsModule,
    forwardRef(() => WorkflowsModule),
    SubscriptionModule,
    IntegrationsModule
  ],
  controllers: [TicketsController],
  providers: [
    TicketsService,
    CompaniesService,
    ChatGateway,
    UsersService,
    S3Service,
    OpenAIService,
    IntegrationsService,
    PageService
  ],
  exports: [TicketsService],
})
export class TicketsModule {}
