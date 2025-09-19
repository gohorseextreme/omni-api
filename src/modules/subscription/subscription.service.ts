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
  private readonly PROFESSIONAL_PRODUCT_ID =
    process.env.STRIPE_PROFESSIONAL_PRODUCT_ID;
  private readonly ENTERPRISE_PRODUCT_ID =
    process.env.STRIPE_ENTERPRISE_PRODUCT_ID;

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

  /**
   * Create a usage tracking
   * @param usageTrackingDto
   * @param companyId
   * @returns Promise<UsageTracking>
   */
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

  /**
   * Get a subscription by company id
   * @param companyId
   * @returns Promise<SubscriptionEntity>
   */
  async getSubscription(companyId: number): Promise<SubscriptionEntity> {
    try {
      const subscription = await this.subscriptionRepository.findOne({
        where: { companyId },
        relations: ['usageTrackings'],
      });

      if (!subscription) {
        throw new NotFoundException(
          'Subscription not found for the company informed',
        );
      }

      return subscription;
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      throw new InternalServerErrorException(error.message);
    }
  }

  /**
   * Find an active subscription by company id
   * @param companyId
   * @returns Promise<SubscriptionEntity | null>
   */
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

  /**
   * Check if the company has an active subscription
   * @param companyId
   * @returns Promise<boolean>
   */
  async hasActiveSubscription(companyId: number): Promise<boolean> {
    const subscription = await this.findActiveByCompanyId(companyId);
    return !!subscription && subscription.status === SubscriptionStatus.ACTIVE;
  }

  /**
   * Check if the usage limit has been reached
   * @param companyId
   * @param feature
   * @returns Promise<boolean>
   */
  async checkUsageLimit(companyId: number, feature: Feature): Promise<boolean> {
    const subscription = await this.findActiveByCompanyId(companyId);
    if (!subscription) {
      throw new ForbiddenException('No active subscription found');
    }

    const usageFeature = subscription.usageTrackings.find(
      (usageTracking) => usageTracking.feature === feature,
    );
    if (!usageFeature) {
      throw new ForbiddenException(`Feature ${feature} not found`);
    }

    if (usageFeature.isUnlimited) {
      return true;
    }

    if (usageFeature.currentUsage >= usageFeature.usageLimit) {
      throw new ForbiddenException(`Usage limit for ${feature} exceeded`);
    }

    return true;
  }

  /**
   * Update the usage of a feature
   * @param feature
   * @param companyId
   * @param isUp
   * @returns Promise<void>
   */
  async updateUsage(feature: Feature, companyId: number, isUp: boolean = true) {
    const subscription = await this.findActiveByCompanyId(companyId);

    if (!subscription) {
      throw new BadRequestException('No active subscription');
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
   * @returns Promise<SubscriptionEntity>
   */
  async startFreeTrial(companyId: number): Promise<SubscriptionEntity> {
    const freeTrialDto: CreateSubscriptionDto = {
      planType: PlanType.FREE,
      status: SubscriptionStatus.ACTIVE,
    };
    const savedSubscriptions = await this.create(freeTrialDto, companyId);

    const createdUsageTrackingUsers = await this.createUsageTracking(
      {
        feature: Feature.USERS,
        currentUsage: 1,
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
        usageLimit: 100,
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
        createdUsageTrackingUsers,
        createdUsageTrackingTickets,
        createdUsageTrackingIntegrations,
      ],
    };
  }

  /**
   * Change plan of the subscription
   * @param stripePaymentIntentId
   * @param amount
   * @param currency
   * @param subscription
   * @returns Promise<void>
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

  /**
   * Create a checkout session
   * @param companyId
   * @param createCheckoutSessionDto
   * @returns Promise<Stripe.Checkout.Session>
   */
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

  private async handleSubscriptionCreated(
    subscription: SubscriptionEntity,
    event: Stripe.Subscription,
  ): Promise<SubscriptionEntity> {
    const productId = event.items.data[0].price.product as string;
    const priceId = event.items.data[0].price.id as string;
    const quantity = event.items.data[0].quantity || 1;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const currentPeriodStart = (event as any).current_period_start as number | undefined;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const currentPeriodEnd = (event as any).current_period_end as number | undefined;

    this.logger.log(
      `handleSubscriptionCreated called: productId=${productId}, quantity=${quantity}, companyId=${subscription.companyId}`,
    );

    switch (productId) {
      case this.PROFESSIONAL_PRODUCT_ID:
        subscription.planType = PlanType.PROFESSIONAL;

        // Users: quantity define o limite
        const usersTracking = subscription.usageTrackings?.find(
          (tracking) => tracking.feature === Feature.USERS,
        );
        if (usersTracking) {
          usersTracking.usageLimit = quantity;
        }

        // Tickets: unlimited
        const ticketsTracking = subscription.usageTrackings?.find(
          (tracking) => tracking.feature === Feature.TICKETS,
        );
        if (ticketsTracking) {
          ticketsTracking.isUnlimited = true;
        }

        // Integrations: unlimited
        const integrationsTracking = subscription.usageTrackings?.find(
          (tracking) => tracking.feature === Feature.INTEGRATIONS,
        );
        if (integrationsTracking) {
          integrationsTracking.isUnlimited = true;
        }
        break;

      case this.ENTERPRISE_PRODUCT_ID:
        subscription.planType = PlanType.ENTERPRISE;

        // Users: quantity define o limite
        const usersTrackingEnt = subscription.usageTrackings?.find(
          (tracking) => tracking.feature === Feature.USERS,
        );
        if (usersTrackingEnt) {
          usersTrackingEnt.usageLimit = quantity;
        }

        // Tickets: unlimited
        const ticketsTrackingEnt = subscription.usageTrackings?.find(
          (tracking) => tracking.feature === Feature.TICKETS,
        );
        if (ticketsTrackingEnt) {
          ticketsTrackingEnt.isUnlimited = true;
        }

        // Integrations: unlimited
        const integrationsTrackingEnt = subscription.usageTrackings?.find(
          (tracking) => tracking.feature === Feature.INTEGRATIONS,
        );
        if (integrationsTrackingEnt) {
          integrationsTrackingEnt.isUnlimited = true;
        }
        break;
    }

    this.logger.log(`Updating planType to: ${subscription.planType}`);

    for (const tracking of subscription.usageTrackings || []) {
      await this.usageTrackingRepository.save(tracking);
      this.logger.log(
        `Saved tracking: ${tracking.feature}, limit: ${tracking.usageLimit}, unlimited: ${tracking.isUnlimited}`,
      );
    }

    subscription.stripeProductId = productId;
    subscription.stripePriceId = priceId;
    if (currentPeriodStart) {
      subscription.currentPeriodStart = new Date(currentPeriodStart * 1000);
    }
    if (currentPeriodEnd) {
      subscription.currentPeriodEnd = new Date(currentPeriodEnd * 1000);
    }
    
    const savedSubscription = await this.subscriptionRepository.save(subscription);
    this.logger.log(
      `Subscription saved with planType: ${savedSubscription.planType}`,
    );

    return savedSubscription;
  }

  /**
   * Process buffered events
   * @param bufferKey
   * @param eventsBuffer
   * @returns Promise<void>
   */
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
      // checkout.session.completed sempre primeiro
      if (a.type === 'checkout.session.completed') return -1;
      if (b.type === 'checkout.session.completed') return 1;

      // customer.subscription.created em segundo
      if (a.type === 'customer.subscription.created') return -1;
      if (b.type === 'customer.subscription.created') return 1;

      // payment_intent.succeeded por último
      if (a.type === 'payment_intent.succeeded') return 1;
      if (b.type === 'payment_intent.succeeded') return -1;

      return 0;
    });

    this.logger.log(
      'Events order:',
      buffer.events.map((e) => e.type),
    );

    let subscription: SubscriptionEntity | undefined;
    for (const event of buffer.events) {
      switch (event.type) {
        case 'payment_intent.succeeded':
          if (subscription) {
            await this.handlePaymentIntentSucceeded(
              event.data.object.id,
              event.data.object.amount,
              event.data.object.currency,
              subscription,
            );
          } else {
            this.logger.warn(
              'Skipping payment_intent.succeeded - no subscription found',
            );
          }
          break;
        case 'checkout.session.completed':
          if (event.data.object.metadata?.companyId) {
            subscription = await this.handleSessionCompleted(
              event.data.object.metadata.companyId,
              event.data.object,
            );
          } else {
            this.logger.warn(
              'checkout.session.completed without companyId metadata',
            );
          }
          break;
        case 'customer.subscription.created':
          if (subscription) {
            subscription = await this.handleSubscriptionCreated(
              subscription,
              event.data.object,
            );
          } else {
            const foundSubscription = await this.subscriptionRepository.findOne(
              {
                where: { stripeSubscriptionId: event.data.object.id },
                relations: ['usageTrackings'],
              },
            );

            if (foundSubscription) {
              subscription = await this.handleSubscriptionCreated(
                foundSubscription,
                event.data.object,
              );
            } else {
              this.logger.warn(
                `No subscription found with stripeSubscriptionId: ${event.data.object.id}`,
              );
            }
          }
          break;
        case 'customer.subscription.deleted':
          if (event.data.object.metadata?.companyId) {
            await this.handleSubscriptionDeleted(
              event.data.object.metadata.companyId,
            );
          }
          break;
        default:
          this.logger.log(`Unhandled event type ${event.type}`);
      }
    }
  }

  /**
   * Handle session completed
   * @param companyId
   * @param event
   * @returns Promise<SubscriptionEntity>
   */
  async handleSessionCompleted(
    companyId: string,
    event: Stripe.Checkout.Session,
  ): Promise<SubscriptionEntity> {
    let subscription = await this.subscriptionRepository.findOne({
      where: { companyId: Number(companyId) },
      relations: ['usageTrackings'],
    });

    if (!subscription) {
      throw new BadRequestException('No subscription');
    }

    subscription = {
      ...subscription,
      stripeSubscriptionId: event.subscription as string,
      stripeCustomerId: event.customer as string,
      status: SubscriptionStatus.ACTIVE,
    };

    this.logger.log(
      `Saving subscription with stripeSubscriptionId: ${subscription.stripeSubscriptionId} for companyId: ${subscription.companyId}`,
    );

    const savedSubscription =
      await this.subscriptionRepository.save(subscription);
    this.logger.log(
      `Subscription saved successfully with id: ${savedSubscription.id}`,
    );

    return savedSubscription;
  }

  /**
   * Handle subscription deleted
   * @param companyId
   * @returns Promise<void>
   */
  async handleSubscriptionDeleted(companyId: string): Promise<void> {
    const subscription = await this.findActiveByCompanyId(Number(companyId));

    if (!subscription) {
      throw new BadRequestException('Subscription not found');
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

  /**
   * Get subscriptions to expires verification
   * @description This function is used to get the subscriptions that have expired or will expire in the next 24 hours
   * @returns Promise<SubscriptionEntity[]>
   */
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

  /**
   * Handle cron
   * @description This cron is used to verify if the subscription has expired and update the status to inactive
   * @example 0 9 * * *
   * @returns Promise<void>
   */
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
