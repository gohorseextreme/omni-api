import {
  Entity,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  Column,
  ManyToOne,
  JoinColumn,
  UpdateDateColumn,
} from 'typeorm';
import { SubscriptionEntity } from './subscription.entity';

export enum Feature {
  TICKETS = 'TICKETS',
  AGENTS = 'AGENTS',
  INTEGRATIONS = 'INTEGRATIONS',
  USERS = 'USERS',
}

@Entity('usage_trackings')
export class UsageTracking {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  feature: Feature;

  @Column({ name: 'current_usage' })
  currentUsage: number;

  @Column({ name: 'usage_limit' })
  usageLimit: number;

  @Column({ name: 'is_unlimited' })
  isUnlimited: boolean;

  @Column({ name: 'company_id' })
  companyId: number;

  @Column({ name: 'subscription_id' })
  subscriptionId: number;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;

  @ManyToOne(() => SubscriptionEntity, (subscription) => subscription.id)
  @JoinColumn({ name: 'subscription_id' })
  subscription: SubscriptionEntity;
}
