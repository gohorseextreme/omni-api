import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { Repository } from 'typeorm';
import {
  PlanType,
  Subscription,
  SubscriptionStatus,
} from './entities/subscription.entity';
import { InjectRepository } from '@nestjs/typeorm';
import { CreateSubscriptionDto } from './dto/create-subscription.dto';
import { Feature, UsageTracking } from './entities/usage-tracking.entity';
import { CreateUsageTrackingDto } from './dto/create-usage-tracking.dto';

@Injectable()
export class SubscriptionService {
  constructor(
    @InjectRepository(Subscription)
    private subscriptionRepository: Repository<Subscription>,
    @InjectRepository(UsageTracking)
    private usageTrackingRepository: Repository<UsageTracking>,
  ) {}

  async create(
    createSubscriptionDto: CreateSubscriptionDto,
    companyId: number,
  ): Promise<Subscription> {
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

  /**
   * Start free trial for the company
   * @param companyId 
   * @returns 
   */
  async startFreeTrial(companyId: number): Promise<Subscription> {
    const freeTrialDto: CreateSubscriptionDto = {
      planType: PlanType.FREE,
      status: SubscriptionStatus.ACTIVE,
      trialStart: new Date(),
      trialEnd: new Date(Date.now() + 1000 * 60 * 60 * 24 * 30), // 30 days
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
}
