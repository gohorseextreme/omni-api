import { Module, forwardRef } from '@nestjs/common';
import { WorkflowsService } from './workflows.service';
import { SalonClinicWorkflowService } from './use-cases/salon-clinic.workflow.service';
import { WorkflowsController } from './workflows.controller';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Workflow } from '@entities/workflow.entity';
import { WorkflowsChannels } from '@entities/workflows-channels.entity';
import { UsersModule } from '@modules/users/users.module';
import { AgentsModule } from '@modules/agents/agents.module';
import { TeamsModule } from '@modules/teams/teams.module';
import { JwtModule } from '@nestjs/jwt';
import { IntegrationsService } from '@modules/integrations/integrations.service';
import { Integration } from '@entities/integration.entity';
import { HttpModule } from '@nestjs/axios';
import { IntegrationsModule } from '@modules/integrations/integrations.module';
import { TicketsModule } from '@modules/tickets/tickets.module';
import { CompaniesModule } from '@modules/companies/companies.module';
import { InstancesModule } from '@modules/instances/instances.module';
import { CustomersModule } from '@modules/customers/customers.module';
import { Ticket } from '@entities/ticket.entity';
import { TicketMessage } from '@entities/ticket-message.entity';
import { ChatGateway } from '@gateway/chat.gateway';
import { S3Service } from '@config/s3.service';
import { SubscriptionModule } from '@modules/subscription/subscription.module';
import { BpoContabilWorkflowService } from './use-cases/bpo-contabil.workflow.service';
import { DefaultWorkflowService } from './use-cases/default.workflow.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Workflow,
      WorkflowsChannels,
      Integration,
      Ticket,
      TicketMessage,
    ]),
    UsersModule,
    AgentsModule,
    TeamsModule,
    JwtModule,
    HttpModule,
    IntegrationsModule,
    forwardRef(() => TicketsModule),
    CompaniesModule,
    InstancesModule,
    CustomersModule,
    SubscriptionModule,
  ],
  providers: [
    WorkflowsService,
    IntegrationsService,
    SalonClinicWorkflowService,
    ChatGateway,
    S3Service,
    BpoContabilWorkflowService,
    DefaultWorkflowService,
  ],
  controllers: [WorkflowsController],
  exports: [
    WorkflowsService,
    SalonClinicWorkflowService,
    BpoContabilWorkflowService,
    DefaultWorkflowService,
  ],
})
export class WorkflowsModule {}
