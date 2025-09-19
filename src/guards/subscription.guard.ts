import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { SubscriptionService } from '../modules/subscription/subscription.service';

@Injectable()
export class SubscriptionGuard implements CanActivate {
  constructor(private readonly subscriptionService: SubscriptionService) {}

  /**
   * Checks if the user has an active subscription
   * @param context Execution context
   * @returns Promise<boolean>
   */
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const user = request.user;

    if (!user || !user.companyId) {
      throw new ForbiddenException('User not authenticated or without company');
    }

    const hasActiveSubscription =
      await this.subscriptionService.hasActiveSubscription(user.companyId);

    if (!hasActiveSubscription) {
      throw new ForbiddenException(
        'Inactive subscription. Update your plan to continue using the service.',
      );
    }

    return true;
  }
}
