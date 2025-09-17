import { IsNotEmpty, IsOptional, IsNumber, IsEnum } from 'class-validator';
import { PlanType } from '@entities/subscription.entity';

export class CreateCheckoutSessionDto {
  @IsEnum(PlanType)
  @IsNotEmpty()
  planType: PlanType;

  @IsNumber()
  @IsOptional()
  quantity?: number;
}
