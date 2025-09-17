import { Module } from '@nestjs/common';
import { AnalyticsController } from '@modules/analytics/analytics.controller';
import { AnalyticsService } from '@modules/analytics/analytics.service';
import { TicketsModule } from '@modules/tickets/tickets.module';
import { JwtModule } from '@nestjs/jwt';
import { TeamsModule } from '@modules/teams/teams.module';
import { UsersModule } from '@modules/users/users.module';

@Module({
  imports: [TicketsModule, TeamsModule, JwtModule, UsersModule],
  controllers: [AnalyticsController],
  providers: [AnalyticsService],
})
export class AnalyticsModule {}
