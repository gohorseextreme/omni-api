import { Integration } from '@entities/integration.entity';
import { Ticket } from '@entities/ticket.entity';
import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  DeleteDateColumn,
  OneToMany,
  OneToOne,
} from 'typeorm';
import { Team } from '@entities/teams.entity';
import { User } from '@entities/user.entity';
import { SubscriptionEntity } from '@entities/subscription.entity';
import { Instance } from './instances.entity';

@Entity('companies')
export class Company {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  name: string;

  @Column()
  email: string;

  @Column({ name: 'street_name' })
  streetName: string;

  @Column({ name: 'street_number' })
  streetNumber: string;

  @Column()
  city: string;

  @Column()
  state: string;

  @Column()
  phone: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at' })
  deletedAt: Date;

  @OneToMany(() => Ticket, (ticket) => ticket.company)
  tickets: Ticket[];

  @OneToMany(() => Integration, (integration) => integration.company)
  integrations: Integration[];

  @OneToMany(() => Team, (team) => team.company)
  teams: Team[];

  @OneToMany(() => Instance, (instance) => instance.company)
  instances: Instance[];

  @OneToMany(() => User, (user) => user.company)
  users: User[];

  @OneToOne(() => SubscriptionEntity, (subscription) => subscription.company)
  subscription: SubscriptionEntity;
}
