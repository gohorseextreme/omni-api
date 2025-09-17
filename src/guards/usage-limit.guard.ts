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

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const feature = this.reflector.get<Feature>(
      FEATURE_KEY,
      context.getHandler(),
    );

    if (!feature) {
      return true; // Se não tem feature definida, permite
    }

    const request = context.switchToHttp().getRequest();
    const user = request.user;

    if (!user || !user.companyId) {
      return false;
    }

    // Verifica se pode usar a feature (se não excedeu limite)
    await this.subscriptionService.checkUsageLimit(user.companyId, feature);

    return true;
  }
}
