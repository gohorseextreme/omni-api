import { Company } from 'src/companies/entities/company.entity';
import {
  Entity,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  DeleteDateColumn,
  Column,
  OneToMany,
  OneToOne,
  JoinColumn,
} from 'typeorm';
import { UsageTracking } from './usage-tracking.entity';

export enum PlanType {
  FREE = 'FREE',
  ESSENTIALS = 'ESSENTIALS',
  PROFESSIONAL = 'PROFESSIONAL',
  ENTERPRISE = 'ENTERPRISE',
}

export enum PeriodType {
  MONTHLY = 'MONTHLY',
  YEARLY = 'YEARLY',
}

export enum SubscriptionStatus {
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
}

@Entity('subscriptions')
export class Subscription {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'plan_type' })
  planType: PlanType;

  @Column({ name: 'period_type' })
  periodType: PeriodType;

  @Column()
  status: SubscriptionStatus;

  @Column({ name: 'stripe_subscription_id' })
  stripeSubscriptionId: string;

  @Column({ name: 'stripe_customer_id' })
  stripeCustomerId: string;

  @Column({ name: 'stripe_price_id' })
  stripePriceId: string;

  @Column({ name: 'stripe_product_id' })
  stripeProductId: string;

  @Column({ name: 'company_id' })
  companyId: number;

  @Column({ name: 'current_period_start' })
  currentPeriodStart: Date;

  @Column({ name: 'current_period_end' })
  currentPeriodEnd: Date;

  @Column({ name: 'trial_start' })
  trialStart: Date;

  @Column({ name: 'trial_end' })
  trialEnd: Date;

  @Column({ name: 'canceled_at' })
  canceledAt: Date;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at' })
  deletedAt: Date;

  @OneToMany(() => UsageTracking, (usageTracking) => usageTracking.subscription)
  usageTrackings: UsageTracking[];

  @OneToOne(() => Company, (company) => company.subscription)
  @JoinColumn({ name: 'company_id' })
  company: Company;
}
