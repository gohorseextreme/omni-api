import { Controller, Get, Request, UseGuards } from '@nestjs/common';
import { SubscriptionService } from './subscription.service';
import { AuthGuard } from 'src/guards/auth.guard';

@Controller('subscription')
export class SubscriptionController {
  constructor(private readonly subscriptionService: SubscriptionService) {}

  @UseGuards(AuthGuard)
  @Get()
  async getSubscriptions(@Request() req) {
    return this.subscriptionService.getSubscriptions(req.user.companyId);
  }
}

