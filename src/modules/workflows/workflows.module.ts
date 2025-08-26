import { Module } from '@nestjs/common';
import { WorkflowsService } from './workflows.service';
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

@Module({
  imports: [
    TypeOrmModule.forFeature([Workflow, WorkflowsChannels, Integration]),
    UsersModule,
    AgentsModule,
    TeamsModule,
    JwtModule,
    HttpModule,
    IntegrationsModule
  ],
  providers: [WorkflowsService, IntegrationsService],
  controllers: [WorkflowsController],
  exports: [WorkflowsService],
})
export class WorkflowsModule {}
