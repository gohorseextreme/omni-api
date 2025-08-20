import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FreshdeskService } from '@modules/integrations/freshdesk/freshdesk.service';
import { FreshdeskEventListener } from '@modules/integrations/freshdesk/freshdesk-event.listener';
import { IntegrationsService } from '@modules/integrations/integrations.service';
import { Integration } from '@entities/integration.entity';
import { TicketsService } from '@modules/tickets/tickets.service';
import { Ticket } from '@entities/ticket.entity';
import { TicketMessage } from '@entities/ticket-message.entity';
import { CustomersService } from '../../customers/customers.service';
import { Customer } from '@entities/customer.entity';
import { CompaniesService } from '../../companies/companies.service';
import { Company } from '@entities/company.entity';
import { AgentsService } from '@modules/agents/agents.service';
import { Agent } from '@entities/agent.entity';
import { UsersService } from '../../users/users.service';
import { User } from '@entities/user.entity';
import { ChatGateway } from '../../../gateway/chat.gateway';
import { TeamsService } from '../../teams/teams.service';
import { Team } from '@entities/teams.entity';
import { OpenAIService } from '@modules/integrations/openai/openai.service';
import { WorkflowsService } from '../../workflows/workflows.service';
import { Workflow } from '@entities/workflow.entity';
import { WorkflowsChannels } from '@entities/workflows-channels.entity';
import { PageService } from '../../../utils/services/page.service';
import { InteractionExample } from '@entities/interaction-example.entity';
import { TeamsToRedirect } from '@entities/teams-to-redirect.entity';
import { UsersAreas } from '@entities/users_areas.entity';
import { AgentsllmKnowledgeBase } from '@entities/agents-llm-knowledge-base.entity';
import { SubscriptionModule } from '@modules/subscription/subscription.module';
import { JwtModule } from '@nestjs/jwt';
import { S3Service } from '@config/s3.service';

@Module({
  imports: [
    HttpModule,
    SubscriptionModule,
    JwtModule,
    TypeOrmModule.forFeature([
      Integration,
      Ticket,
      TicketMessage,
      Customer,
      Company,
      Agent,
      User,
      Team,
      Workflow,
      WorkflowsChannels,
      InteractionExample,
      TeamsToRedirect,
      UsersAreas,
      AgentsllmKnowledgeBase,
    ]),
  ],
  providers: [
    FreshdeskService,
    FreshdeskEventListener,
    IntegrationsService,
    TicketsService,
    CustomersService,
    CompaniesService,
    AgentsService,
    UsersService,
    ChatGateway,
    TeamsService,
    OpenAIService,
    WorkflowsService,
    S3Service,
    PageService,
  ],
  exports: [FreshdeskService],
})
export class FreshdeskModule {}
