import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { TicketsModule } from './modules/tickets.module';
import { CustomersModule } from 'src/modules/customers.module';
import { WebhookModule } from './modules/webhook.module';
import { CompaniesModule } from 'src/modules/companies.module';
import { AuthModule } from 'src/modules/auth.module';
import { UsersModule } from 'src/modules/users.module';
import { AgentsModule } from 'src/modules/agents.module';
import { TeamsModule } from 'src/modules/teams.module';
import { UtilsModule } from 'src/modules/utils.module';
import { AnalyticsModule } from 'src/modules/analytics.module';
import { WorkflowsModule } from './modules/workflows.module';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { SubscriptionModule } from './modules/subscription.module';
import { ScheduleModule } from '@nestjs/schedule';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    EventEmitterModule.forRoot(),
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env.development', '.env'],
    }),
    TypeOrmModule.forRoot({
      type: 'mysql',
      host: process.env.DB_HOST,
      port: parseInt(process.env.DB_PORT || '3306'),
      username: process.env.DB_USERNAME,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_DATABASE,
      entities: [__dirname + '/**/*.entity{.ts,.js}'],
      synchronize: false,
    }),
    TicketsModule,
    CustomersModule,
    WebhookModule,
    CompaniesModule,
    AuthModule,
    UsersModule,
    AgentsModule,
    TeamsModule,
    UtilsModule,
    AnalyticsModule,
    WorkflowsModule,
    SubscriptionModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
