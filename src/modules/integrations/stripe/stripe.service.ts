import { PlanType } from '@entities/subscription.entity';
import { Injectable, InternalServerErrorException } from '@nestjs/common';
import Stripe from 'stripe';

@Injectable()
export class StripeService {
  private readonly stripe: Stripe;

  constructor() {
    this.stripe = new Stripe(process.env.STRIPE_SECRET_KEY || '', {
      apiVersion: '2025-05-28.basil',
    });
  }

  async createCustomer(name: string, email: string) {
    return this.stripe.customers.create({
      name,
      email,
    });
  }

  async createSubscription(customerId: string, priceId: string) {
    return this.stripe.subscriptions.create({
      customer: customerId,
      items: [{ price: priceId }],
      expand: ['latest_invoice.payment_intent'],
    });
  }

  async handleWebhook(signature: string, payload: Buffer) {
    try {
      // You should configure a webhook endpoint secret in your .env file
      const secret = process.env.STRIPE_WEBHOOK_SECRET;
      return this.stripe.webhooks.constructEvent(
        payload,
        signature,
        secret || '',
      );
    } catch (error) {
      throw new InternalServerErrorException(error.message);
    }
  }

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
        }
      });
    } catch (error) {
      throw new InternalServerErrorException(error.message);
    }
  }

  private getPriceId(planType: PlanType) {
    switch (planType) {
      case PlanType.PROFESSIONAL:
        return 'price_1S8CQ8RqvquqXQlpoWxeCqp7';
      case PlanType.ENTERPRISE:
        return 'price_1S8FP3RqvquqXQlpK1Vofnc0';
    }
  }
}
