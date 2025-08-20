import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { HttpModule } from '@nestjs/axios';
import { TicketsService } from '../tickets/tickets.service';
import { TicketsController } from '../tickets/tickets.controller';
import { Ticket } from '../entities/ticket.entity';
import { TicketMessage } from '../entities/ticket-message.entity';
import { CustomersModule } from 'src/modules/customers.module';
import { CompaniesService } from 'src/companies/companies.service';
import { Company } from 'src/entities/company.entity';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule } from '@nestjs/config';
import { ChatGateway } from 'src/gateway/chat.gateway';
import { AgentsModule } from 'src/modules/agents.module';
import { UsersModule } from 'src/modules/users.module';
import { UsersService } from 'src/users/users.service';
import { User } from 'src/entities/user.entity';
import { UtilsModule } from 'src/modules/utils.module';
import { TeamsModule } from 'src/modules/teams.module';
import { WorkflowsModule } from 'src/modules/workflows.module';
import { S3Service } from 'src/integrations/aws/s3.service';
import { SubscriptionModule } from 'src/modules/subscription.module';
import { OpenAIService } from 'src/integrations/openai/openai.service';
import { IntegrationsService } from 'src/integrations/integrations.service';
import { Integration } from 'src/entities/integration.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([Ticket, TicketMessage, Company, User, Integration]),
    CustomersModule,
    HttpModule,
    JwtModule,
    ConfigModule,
    AgentsModule,
    UsersModule,
    UtilsModule,
    TeamsModule,
    WorkflowsModule,
    SubscriptionModule
  ],
  controllers: [TicketsController],
  providers: [
    TicketsService,
    CompaniesService,
    ChatGateway,
    UsersService,
    S3Service,
    OpenAIService,
    IntegrationsService
  ],
  exports: [TicketsService],
})
export class TicketsModule {}
