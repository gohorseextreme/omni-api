import { Injectable, CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Feature } from '@entities/usage-tracking.entity';
import { SubscriptionService } from '@modules/subscription/subscription.service';
import { FEATURE_KEY } from '@common/decorators/feature-flag.decorator';

@Injectable()
export class UsageLimitGuard implements CanActivate {
  constructor(
    private readonly subscriptionService: SubscriptionService,
    private readonly reflector: Reflector,
  ) {}

  /**
   * Checks if the usage limit for a feature has been reached
   * @param context Execution context
   * @returns Promise<boolean>
   */
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const feature = this.reflector.get<Feature>(
      FEATURE_KEY,
      context.getHandler(),
    );

    if (!feature) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const user = request.user;

    if (!user || !user.companyId) {
      return false;
    }

    await this.subscriptionService.checkUsageLimit(user.companyId, feature);

    return true;
  }
}
