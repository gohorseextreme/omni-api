import { Module } from '@nestjs/common';
import { StripeService } from '@modules/integrations/stripe/stripe.service';

@Module({
  providers: [StripeService],
  exports: [StripeService],
})
export class StripeModule {}
