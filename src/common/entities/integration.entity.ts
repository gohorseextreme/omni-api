import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Company } from '@entities/company.entity';
import { WhatsappIntegrationDto } from '@modules/integrations/dto/whatsapp-integration.dto';
import { FreshdeskIntegrationDto } from '@modules/integrations/dto/freshdesk-integration.dto';
import { CreateInstanceResponse } from '@utils/types/whatsapp-api.types';

export enum IntegrationType {
  WHATSAPP = 'WHATSAPP',
  WHATSAPP_API = 'WHATSAPP_API',
  FRESHDESK = 'FRESHDESK',
}

@Entity('integrations')
export class Integration {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  type: IntegrationType;

  @Column()
  identifier: string;

  @Column({ name: 'company_id' })
  companyId: number;

  @Column({
    type: 'json',
    transformer: {
      to: (
        value:
          | WhatsappIntegrationDto
          | FreshdeskIntegrationDto
          | CreateInstanceResponse,
      ) => JSON.stringify(value),
      from: (value: string) => value,
    },
  })
  config:
    | WhatsappIntegrationDto
    | FreshdeskIntegrationDto
    | CreateInstanceResponse;

  @Column()
  active: boolean;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;

  @ManyToOne(() => Company, (company) => company.integrations)
  @JoinColumn({ name: 'company_id' })
  company: Company;
}
