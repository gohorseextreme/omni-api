import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { LessThan, Repository } from 'typeorm';
import {
  PeriodType,
  PlanType,
  SubscriptionEntity,
  SubscriptionStatus,
} from '@entities/subscription.entity';
import { InjectRepository } from '@nestjs/typeorm';
import { CreateSubscriptionDto } from './dto/create-subscription.dto';
import { Feature, UsageTracking } from '@entities/usage-tracking.entity';
import { CreateUsageTrackingDto } from './dto/create-usage-tracking.dto';
import { CreateCheckoutSessionDto } from './dto/create-checkout-session.dto';
import { StripeService } from '@modules/integrations/stripe/stripe.service';
import Stripe from 'stripe';
import { Payment, PaymentStatus } from '@entities/payments.entity';
import { Cron } from '@nestjs/schedule';

@Injectable()
export class SubscriptionService {
  private readonly logger = new Logger(SubscriptionService.name);
  private readonly PRICE_ID_ESSENTIALS_YEARLY =
    'price_1RvdqPRqvquqXQlp1gpxnD7H';
  private readonly PRICE_ID_ESSENTIALS_MONTHLY =
    'price_1RvdqsRqvquqXQlpFAAUoJ4h';
  private readonly PRICE_ID_PROFESSIONAL_YEARLY =
    'price_1RvdmuRqvquqXQlp5pieLWCP';
  private readonly PRICE_ID_PROFESSIONAL_MONTHLY =
    'price_1RvdpBRqvquqXQlpfZjh6F44';
  private readonly PRICE_ID_ENTERPRISE_YEARLY =
    'price_1RvJ6wRtDcKQ7vAivF4Spfhj';
  private readonly PRICE_ID_ENTERPRISE_MONTHLY =
    'price_1RvJ6xRtDcKQ7vAiWRulXqJs';

  constructor(
    @InjectRepository(SubscriptionEntity)
    private subscriptionRepository: Repository<SubscriptionEntity>,
    @InjectRepository(UsageTracking)
    private usageTrackingRepository: Repository<UsageTracking>,
    @InjectRepository(Payment)
    private paymentRepository: Repository<Payment>,
    private readonly stripeService: StripeService,
  ) {}

  async create(
    createSubscriptionDto: CreateSubscriptionDto,
    companyId: number,
  ): Promise<SubscriptionEntity> {
    try {
      const subscription = this.subscriptionRepository.create({
        ...createSubscriptionDto,
        companyId,
      });

      return await this.subscriptionRepository.save(subscription);
    } catch (error) {
      throw new InternalServerErrorException(error.message);
    }
  }

  async createUsageTracking(
    usageTrackingDto: CreateUsageTrackingDto,
    companyId: number,
  ): Promise<UsageTracking> {
    try {
      const usageTracking = this.usageTrackingRepository.create({
        ...usageTrackingDto,
        companyId,
      });

      return await this.usageTrackingRepository.save(usageTracking);
    } catch (error) {
      throw new InternalServerErrorException(error.message);
    }
  }

  async getSubscription(companyId: number): Promise<SubscriptionEntity> {
    try {
      const subscription = await this.subscriptionRepository.findOne({
        where: { companyId },
        relations: ['usageTrackings'],
      });

      if (!subscription) {
        throw new NotFoundException(
          'Assinatura não encontrada para a empresa informada.',
        );
      }

      return subscription;
    } catch (error) {
      // Re-throw NotFoundException to be handled by NestJS
      if (error instanceof NotFoundException) {
        throw error;
      }
      throw new InternalServerErrorException(error.message);
    }
  }

  async findActiveByCompanyId(
    companyId: number,
  ): Promise<SubscriptionEntity | null> {
    try {
      return await this.subscriptionRepository.findOne({
        where: { companyId, status: SubscriptionStatus.ACTIVE },
        relations: ['usageTrackings'],
      });
    } catch (error) {
      throw new InternalServerErrorException(error.message);
    }
  }

  async hasActiveSubscription(companyId: number): Promise<boolean> {
    const subscription = await this.findActiveByCompanyId(companyId);
    return !!subscription && subscription.status === SubscriptionStatus.ACTIVE;
  }

  async checkUsageLimit(companyId: number, feature: Feature): Promise<boolean> {
    const subscription = await this.findActiveByCompanyId(companyId);
    if (!subscription) {
      throw new ForbiddenException('Nenhuma assinatura ativa encontrada');
    }

    const usageFeature = subscription.usageTrackings.find(
      (usageTracking) => usageTracking.feature === feature,
    );
    if (!usageFeature) {
      throw new ForbiddenException(`Feature ${feature} não encontrada`);
    }

    if (usageFeature.isUnlimited) {
      return true;
    }

    if (usageFeature.currentUsage >= usageFeature.usageLimit) {
      throw new ForbiddenException(`Limite de ${feature} excedido`);
    }

    return true;
  }

  async updateUsage(feature: Feature, companyId: number, isUp: boolean = true) {
    const subscription = await this.findActiveByCompanyId(companyId);

    if (!subscription) {
      throw new BadRequestException('Nenhuma assinatura ativa');
    }
    try {
      await this.usageTrackingRepository.update(
        {
          companyId,
          feature,
        },
        {
          currentUsage: () => `currentUsage ${isUp ? '+1' : '-1'}`,
        },
      );
    } catch (error) {
      throw new BadRequestException(error.message);
    }
  }

  /**
   * Start free trial for the company
   * @param companyId
   * @returns
   */
  async startFreeTrial(companyId: number): Promise<SubscriptionEntity> {
    const freeTrialDto: CreateSubscriptionDto = {
      planType: PlanType.FREE,
      periodType: PeriodType.MONTHLY,
      status: SubscriptionStatus.ACTIVE,
      trialStart: new Date(),
      trialEnd: new Date(Date.now() + 1000 * 60 * 60 * 24 * 7), // 7 days
    };
    const savedSubscriptions = await this.create(freeTrialDto, companyId);

    const createdUsageTrackingAgents = await this.createUsageTracking(
      {
        feature: Feature.AGENTS,
        currentUsage: 0,
        usageLimit: 1,
        companyId,
        subscriptionId: savedSubscriptions.id,
      },
      companyId,
    );

    const createdUsageTrackingTickets = await this.createUsageTracking(
      {
        feature: Feature.TICKETS,
        currentUsage: 0,
        usageLimit: 300,
        companyId,
        subscriptionId: savedSubscriptions.id,
      },
      companyId,
    );

    const createdUsageTrackingIntegrations = await this.createUsageTracking(
      {
        feature: Feature.INTEGRATIONS,
        currentUsage: 0,
        usageLimit: 1,
        companyId,
        subscriptionId: savedSubscriptions.id,
      },
      companyId,
    );

    return {
      ...savedSubscriptions,
      usageTrackings: [
        createdUsageTrackingAgents,
        createdUsageTrackingTickets,
        createdUsageTrackingIntegrations,
      ],
    };
  }

  /**
   * Change plan
   */
  async handlePaymentIntentSucceeded(
    stripePaymentIntentId: string,
    amount: number,
    currency: string,
    subscription: SubscriptionEntity,
  ) {
    const payment = this.paymentRepository.create({
      stripePaymentIntentId,
      amount,
      currency,
      status: PaymentStatus.SUCCEEDED,
      subscriptionId: subscription.id,
    });

    await this.paymentRepository.save(payment);
  }

  async createCheckoutSession(
    companyId: number,
    createCheckoutSessionDto: CreateCheckoutSessionDto,
  ): Promise<Stripe.Checkout.Session> {
    const { planType, quantity } = createCheckoutSessionDto;

    return await this.stripeService.createCheckoutSession(
      companyId,
      planType,
      quantity,
    );
  }

  async processBufferedEvents(
    bufferKey: string,
    eventsBuffer: Map<
      string,
      { events: Stripe.Event[]; timer: NodeJS.Timeout }
    >,
  ) {
    const buffer = eventsBuffer.get(bufferKey);
    if (!buffer) return;
    eventsBuffer.delete(bufferKey);

    buffer.events.sort((a, b) => {
      if (
        a.type === 'customer.subscription.created' &&
        b.type !== 'customer.subscription.created'
      ) {
        return -1;
      }
      if (
        b.type === 'customer.subscription.created' &&
        a.type !== 'customer.subscription.created'
      ) {
        return 1;
      }
      return 0;
    });

    let subscription: SubscriptionEntity;
    buffer.events.forEach(async (event) => {
      switch (event.type) {
        case 'payment_intent.succeeded':
          await this.handlePaymentIntentSucceeded(
            event.data.object.id,
            event.data.object.amount,
            event.data.object.currency,
            subscription!,
          );
          break;
        case 'customer.subscription.created':
          subscription = await this.handleSubscriptionCreated(
            event.data.object.metadata.companyId,
            event.data.object,
          );
          break;
        case 'customer.subscription.deleted':
          await this.handleSubscriptionDeleted(
            event.data.object.metadata.companyId,
          );
          break;
        default:
          this.logger.log(`Unhandled event type ${event.type}`);
      }
    });
  }

  async handleSubscriptionCreated(
    companyId: string,
    event: Stripe.Subscription,
  ): Promise<SubscriptionEntity> {
    let subscription = await this.subscriptionRepository.findOne({
      where: { companyId: Number(companyId) },
      relations: ['usageTrackings'],
    });

    if (!subscription) {
      throw new BadRequestException('Nenhuma assinatura');
    }

    subscription = {
      ...subscription,
      stripeSubscriptionId: event.id,
      stripeCustomerId: event.customer as string,
      stripePriceId: event.items.data[0].price.id,
      stripeProductId: event.items.data[0].price.product as string,
      status: SubscriptionStatus.ACTIVE,
      currentPeriodStart: new Date(
        event.items.data[0].current_period_start * 1000,
      ),
      currentPeriodEnd: new Date(event.items.data[0].current_period_end * 1000),
      periodType:
        event.items.data[0].plan.interval === 'month'
          ? PeriodType.MONTHLY
          : PeriodType.YEARLY,
    };

    switch (event.items.data[0].price.product) {
      case this.PRICE_ID_ESSENTIALS_MONTHLY || this.PRICE_ID_ESSENTIALS_YEARLY:
        subscription.planType = PlanType.ESSENTIALS;
        subscription.usageTrackings.forEach((usageTracking) => {
          if (usageTracking.feature === Feature.AGENTS) {
            usageTracking.usageLimit = 1;
          }
          if (usageTracking.feature === Feature.TICKETS) {
            usageTracking.usageLimit = 300;
          }
          if (usageTracking.feature === Feature.INTEGRATIONS) {
            usageTracking.usageLimit = 1;
          }
          usageTracking.currentUsage = 0;
          usageTracking.updatedAt = new Date();
        });
        break;
      case this.PRICE_ID_PROFESSIONAL_MONTHLY ||
        this.PRICE_ID_PROFESSIONAL_YEARLY:
        subscription.planType = PlanType.PROFESSIONAL;
        subscription.usageTrackings.forEach((usageTracking) => {
          if (usageTracking.feature === Feature.AGENTS) {
            usageTracking.usageLimit = 2;
          }
          if (usageTracking.feature === Feature.TICKETS) {
            usageTracking.usageLimit = 1000;
          }
          if (usageTracking.feature === Feature.INTEGRATIONS) {
            usageTracking.isUnlimited = true;
          }
          usageTracking.currentUsage = 0;
          usageTracking.updatedAt = new Date();
        });
        break;
      case this.PRICE_ID_ENTERPRISE_MONTHLY || this.PRICE_ID_ENTERPRISE_YEARLY:
        subscription.planType = PlanType.ENTERPRISE;
        subscription.usageTrackings.forEach((usageTracking) => {
          if (usageTracking.feature === Feature.AGENTS) {
            usageTracking.isUnlimited = true;
          }
          if (usageTracking.feature === Feature.TICKETS) {
            usageTracking.usageLimit = event.items.data[0].quantity || 1000;
          }
          if (usageTracking.feature === Feature.INTEGRATIONS) {
            usageTracking.isUnlimited = true;
          }
          usageTracking.currentUsage = 0;
          usageTracking.updatedAt = new Date();
        });
        break;
    }

    return await this.subscriptionRepository.save(subscription);
  }

  async handleSubscriptionDeleted(companyId: string): Promise<void> {
    const subscription = await this.findActiveByCompanyId(Number(companyId));

    if (!subscription) {
      throw new BadRequestException('Nenhuma assinatura');
    }

    try {
      await this.subscriptionRepository.update(subscription.id, {
        status: SubscriptionStatus.INACTIVE,
        canceledAt: new Date(),
      });
    } catch (error) {
      throw new BadRequestException(error.message);
    }
  }

  async getSubscriptionToExpiresVerification() {
    const now = new Date();

    return await this.subscriptionRepository.find({
      where: [
        {
          status: SubscriptionStatus.ACTIVE,
          trialEnd: LessThan(now),
        },
        {
          status: SubscriptionStatus.ACTIVE,
          currentPeriodEnd: LessThan(now),
        },
      ],
    });
  }

  @Cron('0 9 * * *')
  async handleCron() {
    const subscriptions = await this.getSubscriptionToExpiresVerification();

    subscriptions.forEach(async (subscription) => {
      try {
        await this.subscriptionRepository.update(subscription.id, {
          status: SubscriptionStatus.INACTIVE,
          canceledAt: new Date(),
        });
      } catch (error) {
        this.logger.error(error);
      }
    });
  }
}
