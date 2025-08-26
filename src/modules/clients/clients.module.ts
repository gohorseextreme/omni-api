import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { ConfigModule } from '@nestjs/config';
import { ClientFlowDispatcher } from './clients.service';
import { FlowRegistryService } from './flow-registry.service';
import { InstancesModule } from '@modules/instances/instances.module';
import { IntegrationsModule } from '../integrations/integrations.module';
import { GoogleCalendarModule } from '@modules/integrations/google-calendar/google-calendar.module';
import { KnowledgeBaseService } from './services/knowledge-base.service';
import { ConversationStateService } from './services/conversation-state.service';
import { FollowUpService } from './services/follow-up.service';
import { SchedulingService } from './services/scheduling.service';
import { IntentService } from './services/intent.service';
import { TicketsModule } from '@modules/tickets/tickets.module';
import { CustomersModule } from '@modules/customers/customers.module';
import { CompaniesModule } from '@modules/companies/companies.module';
import { ConfigurationService } from './services/configuration.service';
import { ClientCalendarManagerService } from './services/client-calendar-manager.service';
import { BeautySalonAndClinicWorkflowService } from './beauty-salon-and-clinic/beauty-salon-and-clinic.workflow.service';
import { FlowRegistrationService } from './services/flow-registration.service';
import { TicketSessionManagerService } from './services/ticket-session-manager.service';
import { MessagingService } from './services/messaging.service';

@Module({
  imports: [
    HttpModule,
    ConfigModule,
    InstancesModule,
    IntegrationsModule,
    GoogleCalendarModule,
    TicketsModule,
    CustomersModule,
    CompaniesModule,
  ],
  providers: [
    ClientFlowDispatcher,
    FlowRegistryService,
    BeautySalonAndClinicWorkflowService,
    FlowRegistrationService,
    TicketSessionManagerService,
    MessagingService,
    KnowledgeBaseService,
    ConversationStateService,
    FollowUpService,
    SchedulingService,
    IntentService,
    ConfigurationService,
    ClientCalendarManagerService,
  ],
  controllers: [],
  exports: [
    ClientFlowDispatcher,
    FlowRegistryService,
    TicketSessionManagerService,
    MessagingService,
    KnowledgeBaseService,
    ConversationStateService,
    FollowUpService,
    SchedulingService,
    IntentService,
    ClientCalendarManagerService,
  ],
})
export class ClientsModule {}
