import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AgentsService } from '@modules/agents/agents.service';
import { AgentsController } from '@modules/agents/agents.controller';
import { Agent } from '@entities/agent.entity';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule } from '@nestjs/config';
import { TeamsModule } from '@modules/teams/teams.module';
import { InteractionExample } from '@entities/interaction-example.entity';
import { TeamsToRedirect } from '@entities/teams-to-redirect.entity';
import { AgentsllmKnowledgeBase } from '@entities/agents-llm-knowledge-base.entity';
import { SubscriptionModule } from '@modules/subscription/subscription.module';
import { OpenAIService } from '@modules/integrations/openai/openai.service';
import { HttpModule } from '@nestjs/axios';
import { S3Service } from '@config/s3.service';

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
