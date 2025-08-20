import { Module } from '@nestjs/common';
import { AnalyticsController } from '@analytics/analytics.controller';
import { AnalyticsService } from '@analytics/analytics.service';
import { TicketsModule } from '@modules/tickets.module';
import { JwtModule } from '@nestjs/jwt';
import { TeamsModule } from '@modules/teams.module';
import { UsersModule } from '@modules/users.module';

@Module({
  imports: [TicketsModule, TeamsModule, JwtModule, UsersModule],
  controllers: [AnalyticsController],
  providers: [AnalyticsService],
})
export class AnalyticsModule {}
