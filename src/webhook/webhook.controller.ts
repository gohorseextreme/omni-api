import {
  Controller,
  Post,
  Headers,
  Body,
  Get,
  Query,
  Logger,
  UseGuards,
} from '@nestjs/common';
import { WhatsappWebhookDto } from './dto/handle-incoming-message.dto';
import { TicketsService } from '../tickets/tickets.service';
import { SubscriptionGuard } from 'src/guards/subscription.guard';
import { UsageLimitGuard } from 'src/guards/usage-limit.guard';

@Controller('webhook')
export class WebhookController {
  private readonly logger = new Logger(WebhookController.name);

  constructor(private readonly ticketsService: TicketsService) {}

  // WhatsApp webhook verification
  @Get()
  verifyWebhook(
    @Query('hub.mode') mode: string,
    @Query('hub.verify_token') token: string,
    @Query('hub.challenge') challenge: string,
  ) {
    const VERIFY_TOKEN = process.env.META_VERIFY_TOKEN;

    if (mode && token) {
      if (mode === 'subscribe' && token === VERIFY_TOKEN) {
        console.log('Webhook verificado com sucesso.');
        return challenge;
      } else {
        return 'Erro de verificação';
      }
    }
    return 'Sem parâmetros de verificação';
  }

  // WhatsApp incoming messages
  @UseGuards(SubscriptionGuard, UsageLimitGuard)
  @Post()
  async handleIncomingMessage(
    @Headers('x-hub-signature-256') signature: string,
    @Body() body: WhatsappWebhookDto,
  ) {
    console.log('body', JSON.stringify(body, null, 2));
    return await this.ticketsService.handleIncomingMessage(body);
  }
}
