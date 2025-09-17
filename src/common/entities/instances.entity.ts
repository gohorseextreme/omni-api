import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  DeleteDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Company } from './company.entity';

@Entity('instances')
export class Instance {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'instance_name' })
  instanceName: string;

  @Column({ name: 'hash' })
  hash: string;

  @Column({ name: 'instance_id' })
  instanceId: string;

  @Column({ name: 'company_id' })
  companyId: number;

  @Column({ name: 'whatsapp_number' })
  whatsappNumber: string;

  @Column({ name: 'flow_key', nullable: true })
  flowKey?: string;

  @Column({ name: 'flow_config', type: 'json', nullable: true })
  flowConfig?: Record<string, unknown> | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at' })
  deletedAt: Date;

  @ManyToOne(() => Company, (company) => company.instances)
  @JoinColumn({ name: 'company_id' })
  company: Company;
}
