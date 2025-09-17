import {
  IsBoolean,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import {
  TextMessagePresence,
  WebhookEvents,
} from '@utils/types/whatsapp-api.types';

export class CreateInstanceDto {
  @IsString()
  @IsNotEmpty()
  instanceName: string;

  @IsString()
  @IsNotEmpty()
  number: string;
}

export class SetWebhookIntanceDto {
  @IsString()
  @IsNotEmpty()
  url: string;

  @IsBoolean()
  @IsOptional()
  webhookBase64: boolean;

  @IsString({ each: true })
  @IsNotEmpty()
  events: WebhookEvents[];
}

export class TextMessageDto {
  @IsString()
  @IsNotEmpty()
  text: string;
}

export class QuotedKeyDto {
  @IsString()
  @IsOptional()
  remoteJid: string;

  @IsBoolean()
  @IsOptional()
  fromMe: boolean;

  @IsString()
  @IsOptional()
  id: string;

  @IsString()
  @IsOptional()
  participant: string;
}

export class QuotedMessageDto {
  @IsString()
  @IsOptional()
  conversation: string;
}

export class TextMessageQuotedDto {
  @ValidateNested()
  @Type(() => QuotedKeyDto)
  key: QuotedKeyDto;

  @ValidateNested()
  @Type(() => QuotedMessageDto)
  message: QuotedMessageDto;
}

export class TextMessageMentionsDto {
  @IsBoolean()
  @IsOptional()
  everyOne: boolean;

  @IsString({ each: true })
  @IsOptional()
  mentioned: string[];
}

export class TextMessageOptionsDto {
  @IsNumber()
  @IsOptional()
  delay: number;

  @IsString()
  @IsOptional()
  presence?: TextMessagePresence;

  @IsBoolean()
  @IsOptional()
  linkPreview: boolean;

  @ValidateNested()
  @Type(() => TextMessageQuotedDto)
  @IsOptional()
  quoted?: TextMessageQuotedDto;

  @ValidateNested()
  @Type(() => TextMessageMentionsDto)
  @IsOptional()
  mentions?: TextMessageMentionsDto;
}

export class SendPlainTextDto {
  @IsString()
  @IsNotEmpty()
  number: string;

  @IsString()
  @IsNotEmpty()
  text: string;

  @ValidateNested()
  @Type(() => TextMessageOptionsDto)
  @IsOptional()
  options?: Partial<TextMessageOptionsDto>;
}

export class ReactionKeyDto {
  @IsString()
  @IsNotEmpty()
  remoteJid: string;

  @IsBoolean()
  fromMe: boolean;

  @IsString()
  @IsNotEmpty()
  id: string;
}

export class SendReactionDto {
  @ValidateNested()
  @Type(() => ReactionKeyDto)
  key: ReactionKeyDto;

  @IsString()
  @IsNotEmpty()
  reaction: string;
}

export class SendMediaDto {
  @IsString()
  @IsNotEmpty()
  number: string;

  @IsString()
  @IsNotEmpty()
  mediatype: string; // image, video, document, audio

  @IsString()
  @IsNotEmpty()
  mimetype: string; // image/png, video/mp4, etc.

  @IsString()
  @IsOptional()
  caption?: string;

  @IsString()
  @IsNotEmpty()
  media: string; // Base64 da mídia

  @IsString()
  @IsNotEmpty()
  fileName: string;

  @IsNumber()
  @IsOptional()
  delay?: number;

  @IsBoolean()
  @IsOptional()
  linkPreview?: boolean;

  @IsBoolean()
  @IsOptional()
  mentionsEveryOne?: boolean;

  @IsString({ each: true })
  @IsOptional()
  mentioned?: string[];
}
