import { PlanType } from '@entities/subscription.entity';
import {
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import Stripe from 'stripe';

@Injectable()
export class StripeService {
  private readonly stripe: Stripe;
  private readonly logger = new Logger(StripeService.name);
  private readonly PROFESSIONAL_PRICE_ID = process.env.PROFESSIONAL_PRICE_ID;
  private readonly ENTERPRISE_PRICE_ID = process.env.ENTERPRISE_PRICE_ID;

  constructor() {
    this.stripe = new Stripe(process.env.STRIPE_SECRET_KEY || '', {
      apiVersion: '2025-05-28.basil',
    });
  }

  /**
   * Create a customer
   * @param name Name
   * @param email Email
   * @returns Customer
   */
  async createCustomer(name: string, email: string) {
    try {
      return this.stripe.customers.create({
        name,
        email,
      });
    } catch (error) {
      this.logger.error(error.message);
      throw new InternalServerErrorException(error.message);
    }
  }

  /**
   * Create a subscription
   * @param customerId Customer ID
   * @param priceId Price ID
   * @returns Subscription
   */
  async createSubscription(customerId: string, priceId: string) {
    try {
      return this.stripe.subscriptions.create({
        customer: customerId,
        items: [{ price: priceId }],
        expand: ['latest_invoice.payment_intent'],
      });
    } catch (error) {
      this.logger.error(error.message);
      throw new InternalServerErrorException(error.message);
    }
  }

  /**
   * Handle a webhook
   * @param signature Signature
   * @param payload Payload
   * @returns Webhook
   */
  async handleWebhook(signature: string, payload: Buffer) {
    try {
      const secret = process.env.STRIPE_WEBHOOK_SECRET;
      return this.stripe.webhooks.constructEvent(
        payload,
        signature,
        secret || '',
      );
    } catch (error) {
      this.logger.error(error.message);
      throw new InternalServerErrorException(error.message);
    }
  }

  /**
   * Create a checkout session
   * @param companyId Company ID
   * @param price Price
   * @param quantity Quantity
   * @returns Checkout session
   */
  async createCheckoutSession(
    companyId: number,
    price: string,
    quantity: number | undefined = 1,
  ): Promise<Stripe.Checkout.Session> {
    try {
      return await this.stripe.checkout.sessions.create({
        success_url: 'https://vertify.com.br/sign-in',
        mode: 'subscription',
        line_items: [
          {
            price: this.getPriceId(price as PlanType),
            quantity,
          },
        ],
        metadata: {
          companyId: companyId.toString(),
        },
      });
    } catch (error) {
      this.logger.error(error.message);
      throw new InternalServerErrorException(error.message);
    }
  }

  /**
   * Get the price ID for a given plan type
   * @param planType Plan type
   * @returns Price ID
   */
  private getPriceId(planType: PlanType) {
    switch (planType) {
      case PlanType.PROFESSIONAL:
        return this.PROFESSIONAL_PRICE_ID;
      case PlanType.ENTERPRISE:
        return this.ENTERPRISE_PRICE_ID;
    }
  }
}
