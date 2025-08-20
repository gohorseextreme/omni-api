import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AgentsService } from 'src/agents/agents.service';
import { AgentsController } from 'src/agents/agents.controller';
import { Agent } from 'src/entities/agent.entity';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule } from '@nestjs/config';
import { TeamsModule } from 'src/modules/teams.module';
import { InteractionExample } from 'src/entities/interaction-example.entity';
import { TeamsToRedirect } from 'src/entities/teams-to-redirect.entity';
import { AgentsllmKnowledgeBase } from 'src/entities/agents-llm-knowledge-base.entity';
import { SubscriptionModule } from 'src/modules/subscription.module';
import { OpenAIService } from 'src/integrations/openai/openai.service';
import { S3Service } from 'src/integrations/aws/s3.service';
import { HttpModule } from '@nestjs/axios';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Agent,
      InteractionExample,
      TeamsToRedirect,
      AgentsllmKnowledgeBase,
    ]),
    JwtModule,
    ConfigModule,
    TeamsModule,
    SubscriptionModule,
    HttpModule
  ],
  providers: [AgentsService, OpenAIService, S3Service],
  controllers: [AgentsController],
  exports: [AgentsService],
})
export class AgentsModule {}
