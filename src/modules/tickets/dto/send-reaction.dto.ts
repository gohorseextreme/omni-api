import { IsString, IsNotEmpty } from 'class-validator';

export class SendReactionDto {
  @IsString()
  @IsNotEmpty()
  messageApiId: string;

  @IsString()
  @IsNotEmpty()
  reaction: string;

  @IsString()
  @IsNotEmpty()
  customerPhone: string;
}
