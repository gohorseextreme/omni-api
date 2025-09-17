import { IsString, IsNotEmpty, IsNumber, IsOptional } from 'class-validator';

export class CreateTicketDto {
  @IsString()
  @IsNotEmpty()
  phone: string;

  @IsString()
  @IsNotEmpty()
  message: string;

  @IsString()
  @IsNotEmpty()
  name: string;

  @IsNumber()
  @IsOptional()
  companyId?: number;

  @IsString()
  @IsOptional()
  instanceName?: string;
}
