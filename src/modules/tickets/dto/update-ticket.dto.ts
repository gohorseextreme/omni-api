import { IsString, IsOptional, IsNumber, IsEnum } from 'class-validator';
import { TicketStatus } from '@entities/ticket.entity';

export class UpdateTicketDto {
  @IsString()
  @IsOptional()
  phone: string;

  @IsString()
  @IsOptional()
  message: string;

  @IsString()
  @IsOptional()
  name: string;

  @IsNumber()
  @IsOptional()
  freshdeskTicketId: number;

  @IsEnum(TicketStatus)
  @IsOptional()
  status?: TicketStatus;

  @IsOptional()
  closedAt?: Date;
}
