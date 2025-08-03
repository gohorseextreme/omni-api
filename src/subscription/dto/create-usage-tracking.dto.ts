import { IsString, IsNotEmpty, IsNumber } from 'class-validator';
import { Feature } from '../entities/usage-tracking.entity';

export class CreateUsageTrackingDto {
  @IsString()
  @IsNotEmpty()
  feature: Feature;

  @IsNumber()
  @IsNotEmpty()
  currentUsage: number;

  @IsNumber()
  @IsNotEmpty()
  usageLimit: number;

  @IsNumber()
  @IsNotEmpty()
  companyId: number;

  @IsNumber()
  @IsNotEmpty()
  subscriptionId: number;
}
