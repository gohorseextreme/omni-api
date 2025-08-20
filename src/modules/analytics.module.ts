import { Module } from '@nestjs/common';
import { AnalyticsController } from 'src/analytics/analytics.controller';
import { AnalyticsService } from 'src/analytics/analytics.service';
import { TicketsModule } from 'src/modules/tickets.module';
import { JwtModule } from '@nestjs/jwt';
import { TeamsModule } from 'src/modules/teams.module';
import { UsersModule } from 'src/modules/users.module';

@Module({
  imports: [TicketsModule, TeamsModule, JwtModule, UsersModule],
  controllers: [AnalyticsController],
  providers: [AnalyticsService],
})
export class AnalyticsModule {}
