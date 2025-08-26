import { Module } from '@nestjs/common';
import { BeautySalonAndClinicWorkflowService } from './beauty-salon-and-clinic.workflow.service';
import { BeautySalonAndClinicDispatcherService } from './beauty-salon-and-clinic.dispatcher.service';
import { HttpModule } from '@nestjs/axios';
import { IntegrationsModule } from '@modules/integrations/integrations.module';
import { ConfigurationService } from '../services/configuration.service';
import { KnowledgeBaseService } from '../services/knowledge-base.service';
import { IntentService } from '../services/intent.service';
import { FollowUpService } from '../services/follow-up.service';
import { SchedulingService } from '../services/scheduling.service';
import { ConversationStateService } from '../services/conversation-state.service';
import { TicketsModule } from '@modules/tickets/tickets.module';
import { CustomersModule } from '@modules/customers/customers.module';
import { CompaniesModule } from '@modules/companies/companies.module';
import { InstancesModule } from '@modules/instances/instances.module';
import { FlowRegistryService } from '../flow-registry.service';
import { ClientCalendarManagerService } from '../services/client-calendar-manager.service';

@Module({
  imports: [
    HttpModule,
    IntegrationsModule,
    TicketsModule,
    CustomersModule,
    CompaniesModule,
    InstancesModule
  ],
  providers: [
    BeautySalonAndClinicWorkflowService,
    BeautySalonAndClinicDispatcherService,
    ConfigurationService,
    KnowledgeBaseService,
    IntentService,
    FollowUpService,
    SchedulingService,
    ConversationStateService,
    FlowRegistryService,
    ClientCalendarManagerService
  ],
  exports: [
    BeautySalonAndClinicWorkflowService,
    BeautySalonAndClinicDispatcherService,
  ],
})
export class BeautySalonAndClinicModule {}
