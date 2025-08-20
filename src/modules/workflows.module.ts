import { Module } from '@nestjs/common';
import { WorkflowsService } from '../workflows/workflows.service';
import { WorkflowsController } from '../workflows/workflows.controller';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Workflow } from 'src/entities/workflow.entity';
import { WorkflowsChannels } from 'src/entities/workflows-channels.entity';
import { UsersModule } from 'src/modules/users.module';
import { AgentsModule } from 'src/modules/agents.module';
import { TeamsModule } from 'src/modules/teams.module';
import { JwtModule } from '@nestjs/jwt';
import { IntegrationsService } from 'src/integrations/integrations.service';
import { Integration } from 'src/entities/integration.entity';
import { HttpModule } from '@nestjs/axios';

@Module({
  imports: [
    TypeOrmModule.forFeature([Workflow, WorkflowsChannels, Integration]),
    UsersModule,
    AgentsModule,
    TeamsModule,
    JwtModule,
    HttpModule
  ],
  providers: [WorkflowsService, IntegrationsService],
  controllers: [WorkflowsController],
  exports: [WorkflowsService],
})
export class WorkflowsModule {}
