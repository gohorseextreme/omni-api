import { Company } from 'src/common/entities/company.entity.js';
import {
  PeriodType,
  PlanType,
  SubscriptionEntity,
  SubscriptionStatus,
} from '@entities/subscription.entity';
import { UsageTracking } from '@entities/usage-tracking.entity';

export class SubscriptionDto implements SubscriptionEntity {
  id: number;
  planType: PlanType;
  periodType: PeriodType;
  status: SubscriptionStatus;
  stripeSubscriptionId: string;
  stripeCustomerId: string;
  stripePriceId: string;
  stripeProductId: string;
  companyId: number;
  currentPeriodStart: Date;
  currentPeriodEnd: Date;
  trialStart: Date;
  trialEnd: Date;
  canceledAt: Date;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date;
  usageTrackings: UsageTracking[];
  company: Company;
}
