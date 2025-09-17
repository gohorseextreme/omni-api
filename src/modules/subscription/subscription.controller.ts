import {
  Controller,
  Get,
  Request,
  UseGuards,
  Post,
  Body,
} from '@nestjs/common';
import { SubscriptionService } from './subscription.service';
import { AuthGuard } from '@guards/auth.guard';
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
  @Post('checkout-session')
  async createCheckoutSession(
    @Request() req,
    @Body() createCheckoutSessionDto: CreateCheckoutSessionDto,
  ) {
    console.log('createCheckoutSessionDto', req.user);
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
