import {
  Entity,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  Column,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Subscription } from './subscription.entity';

export enum PaymentStatus {
  SUCCEEDED = 'SUCCEEDED',
}

@Entity('payments')
export class Payment {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'stripe_payment_intent_id' })
  stripePaymentIntentId: string;

  @Column()
  amount: number;

  @Column()
  currency: string;

  @Column()
  status: PaymentStatus;

  @Column({ name: 'subscription_id' })
  subscriptionId: number;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @ManyToOne(() => Subscription, (subscription) => subscription.id)
  @JoinColumn({ name: 'subscription_id' })
  subscription: Subscription;
}
