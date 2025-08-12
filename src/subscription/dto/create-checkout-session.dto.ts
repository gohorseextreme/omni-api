import { IsString, IsNotEmpty, IsOptional, IsNumber } from 'class-validator';
import { PlanType } from '../entities/subscription.entity';

export class CreateCheckoutSessionDto {
  @IsString()
  @IsNotEmpty()
  planType: PlanType;

  @IsNumber()
  @IsOptional()
  quantity?: number;
}
