import { Module } from '@nestjs/common';
import { SubscriptionService } from './subscription.service';
import { SubscriptionController } from './subscription.controller';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SubscriptionEntity } from '@entities/subscription.entity';
import { UsageTracking } from '@entities/usage-tracking.entity';
import { JwtModule } from '@nestjs/jwt';
import { StripeModule } from '@modules/integrations/stripe/stripe.module';
import { Payment } from '@entities/payments.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([SubscriptionEntity, UsageTracking, Payment]),
    JwtModule,
    StripeModule,
  ],
  providers: [SubscriptionService],
  controllers: [SubscriptionController],
  exports: [SubscriptionService],
})
export class SubscriptionModule {}
