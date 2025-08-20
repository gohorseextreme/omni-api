import { Module } from '@nestjs/common';
import { SubscriptionService } from '../subscription/subscription.service';
import { SubscriptionController } from '../subscription/subscription.controller';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Subscription } from 'src/entities/subscription.entity';
import { UsageTracking } from 'src/entities/usage-tracking.entity';
import { JwtModule } from '@nestjs/jwt';
import { StripeModule } from 'src/modules/stripe.module';
import { Payment } from 'src/entities/payments.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([Subscription, UsageTracking, Payment]),
    JwtModule,
    StripeModule,
  ],
  providers: [SubscriptionService],
  controllers: [SubscriptionController],
  exports: [SubscriptionService],
})
export class SubscriptionModule {}
