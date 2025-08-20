import { IsString, IsNotEmpty, IsOptional, IsNumber } from 'class-validator';
import { PlanType } from 'src/entities/subscription.entity';

export class CreateCheckoutSessionDto {
  @IsString()
  @IsNotEmpty()
  planType: PlanType;

  @IsNumber()
  @IsOptional()
  quantity?: number;
}
