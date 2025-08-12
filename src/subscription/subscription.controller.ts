import { Controller, Get, Request, UseGuards, Query } from '@nestjs/common';
import { SubscriptionService } from './subscription.service';
import { AuthGuard } from 'src/guards/auth.guard';
import { CreateCheckoutSessionDto } from './dto/create-checkout-session.dto';

@Controller('subscription')
export class SubscriptionController {
  constructor(private readonly subscriptionService: SubscriptionService) {}

  @UseGuards(AuthGuard)
  @Get()
  async getSubscription(@Request() req) {
    return this.subscriptionService.getSubscription(req.user.companyId);
  }

  @UseGuards(AuthGuard)
  @Get('checkout-session')
  async createCheckoutSession(
    @Request() req,
    @Query() createCheckoutSessionDto: CreateCheckoutSessionDto,
  ) {
    return this.subscriptionService.createCheckoutSession(
      req.user.companyId,
      createCheckoutSessionDto,
    );
  }

  @Get('verify')
  async getSubscriptionToExpiresVerification() {
    return this.subscriptionService.getSubscriptionToExpiresVerification();
  }
}
