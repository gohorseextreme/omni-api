import { IsString, IsNotEmpty, IsOptional, IsDate } from 'class-validator';
import {
  PeriodType,
  PlanType,
  SubscriptionStatus,
} from 'src/entities/subscription.entity';

export class CreateSubscriptionDto {
  @IsString()
  @IsNotEmpty()
  planType: PlanType;

  @IsString()
  @IsNotEmpty()
  periodType: PeriodType;

  @IsString()
  @IsNotEmpty()
  status: SubscriptionStatus;

  @IsString()
  @IsOptional()
  stripeSubscriptionId?: string;

  @IsString()
  @IsOptional()
  stripeCustomerId?: string;

  @IsString()
  @IsOptional()
  stripePriceId?: string;

  @IsString()
  @IsOptional()
  stripeProductId?: string;

  @IsDate()
  @IsOptional()
  currentPeriodStart?: Date;

  @IsDate()
  @IsOptional()
  currentPeriodEnd?: Date;

  @IsDate()
  @IsOptional()
  trialStart?: Date;

  @IsDate()
  @IsOptional()
  trialEnd?: Date;
}
