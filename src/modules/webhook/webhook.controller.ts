import {
  Controller,
  Post,
  Headers,
  Body,
  Get,
  Query,
  Logger,
} from '@nestjs/common';
import { WhatsappWebhookDto } from './dto/handle-incoming-message.dto';
import { TicketsService } from '../tickets/tickets.service';
import { StripeService } from '@modules/integrations/stripe/stripe.service';
import { SubscriptionService } from '@modules/subscription/subscription.service';
import Stripe from 'stripe';
// import { ClientFlowDispatcher } from '@modules/clients/clients.service';
import { WhatsappApiWebhookEvent } from '@utils/types/whatsapp-api.types';
import { SalonClinicWorkflowService } from '@modules/workflows/use-cases/salon-clinic.workflow.service';
import { BpoContabilWorkflowService } from '@modules/workflows/use-cases/bpo-contabil.workflow.service';
import { WorkflowsService } from '@modules/workflows/workflows.service';
@Controller('webhook')
export class WebhookController {
  private readonly logger = new Logger(WebhookController.name);
  private eventsBuffer: Map<
    string,
    { events: Stripe.Event[]; timer: NodeJS.Timeout }
  > = new Map();
  private readonly BUFFER_TIMEOUT = 10000; // Aumentar para 10 segundos

  constructor(
    private readonly ticketsService: TicketsService,
    private readonly stripeService: StripeService,
    private readonly subscriptionService: SubscriptionService,
    // private readonly dispatcher: ClientFlowDispatcher,
    private readonly salonClinicWorkflow: SalonClinicWorkflowService,
    private readonly bpoContabilWorkflow: BpoContabilWorkflowService,
    private readonly workflowsService: WorkflowsService,
  ) {}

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
  @Post()
  async handleIncomingMessage(
    @Headers('x-hub-signature-256') signature: string,
    @Body() body: WhatsappWebhookDto,
  ) {
    console.log('body', JSON.stringify(body, null, 2));
    return await this.ticketsService.handleIncomingMessage(body);
  }

  @Post('whatsapp-api')
  async handleIncomingMessageWhatsappApi(
    @Body() body: WhatsappApiWebhookEvent,
  ) {
    if (body.event === 'messages.upsert') {
      this.logger.log('messages.upsert', JSON.stringify(body, null, 2));
      return await this.workflowsService.handleMessageWhatsappApi(body);
    }
    return { ok: true };
  }

  @Post('stripe')
  async handleIncomingPayment(
    @Headers('stripe-signature') signature: string,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    @Body() body: any,
  ) {
    const payload = body.toString('utf8');
    const stripeEvent = await this.stripeService.handleWebhook(
      signature,
      payload,
    );

    // Usar customer_id como chave comum para agrupar eventos relacionados
    let bufferKey = stripeEvent.request?.idempotency_key || signature;
    
    // Se o evento tem customer_id, usar ele como chave para agrupar todos os eventos relacionados
    if ('customer' in stripeEvent.data.object && stripeEvent.data.object.customer) {
      bufferKey = `customer-${stripeEvent.data.object.customer}`;
    }
    
    console.log(`Event ${stripeEvent.type} using bufferKey: ${bufferKey}`);

    if (this.eventsBuffer.has(bufferKey)) {
      const buffer = this.eventsBuffer.get(bufferKey);
      if (buffer) {
        buffer.events.push(stripeEvent);
        clearTimeout(buffer.timer);
        buffer.timer = setTimeout(() => {
          this.subscriptionService.processBufferedEvents(
            bufferKey,
            this.eventsBuffer,
          );
        }, this.BUFFER_TIMEOUT);
      }
    } else {
      const buffer: { events: Stripe.Event[]; timer: NodeJS.Timeout } = {
        events: [stripeEvent],
        timer: setTimeout(() => {
          this.subscriptionService.processBufferedEvents(
            bufferKey,
            this.eventsBuffer,
          );
        }, this.BUFFER_TIMEOUT),
      };
      this.eventsBuffer.set(bufferKey, buffer);
    }
  }
}
