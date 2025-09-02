import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  DeleteDateColumn,
  OneToMany,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { TicketMessage } from './ticket-message.entity';
import { Company } from '@entities/company.entity';
import { Customer } from '@entities/customer.entity';
import { Agent } from '@entities/agent.entity';
import { Team } from '@entities/teams.entity';
import { User } from '@entities/user.entity';

export enum TicketStatus {
  AI = 'AI',
  IN_PROGRESS = 'IN_PROGRESS',
  CLOSED = 'CLOSED',
}

export enum TicketPriorityLevel {
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH',
  CRITICAL = 'CRITICAL',
}

export enum TicketChannel {
  WHATSAPP_API = 'WHATSAPP_API',
}

export enum ConversationStage {
  INITIAL_CONTACT = 'initial_contact', // Primeiro contato
  GREETING = 'greeting', // Saudação em andamento
  INFORMATION_GATHERING = 'info_gathering', // Coletando informações
  SERVICE_DISCOVERY = 'service_discovery', // Descobrindo serviços
  SERVICE_SELECTION = 'service_selection', // Seleção de serviço
  SCHEDULING = 'scheduling', // Agendamento
  DATE_TIME_SELECTION = 'date_time_selection', // Seleção de data/hora
  CONFIRMATION = 'confirmation', // Confirmação
  PAYMENT_INFO = 'payment_info', // Informações de pagamento
  COMPLETED = 'completed', // Atendimento concluído
  FEEDBACK = 'feedback', // Feedback do cliente
  FOLLOW_UP = 'follow_up', // Acompanhamento
}

export interface ConversationState {
  currentStage: ConversationStage;
  collectedInfo: {
    service?: string;
    date?: string;
    time?: string;
    price?: number;
    paymentMethod?: string;
    observations?: string;
    customerPreferences?: Record<string, unknown>;
  };
  metadata: {
    startTime: number;
    lastActivity: number;
    messageCount: number;
    stageTransitions: Array<{
      from: ConversationStage;
      to: ConversationStage;
      timestamp: number;
      reason: string;
    }>;
  };
  context?: {
    intent: string;
    confidence: number;
    previousIntents: string[];
  };
}

@Entity('tickets')
export class Ticket {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  status: TicketStatus;

  @Column()
  channel: TicketChannel;

  @Column()
  score: number;

  @Column({
    name: 'rating_request_message_id',
    nullable: true,
    type: 'varchar',
  })
  ratingRequestMessageId: string | null;

  @Column({
    type: 'json',
    nullable: true,
  })
  state: ConversationState;

  @Column({ nullable: true, name: 'priority_level' })
  priorityLevel: TicketPriorityLevel;

  @Column({ name: 'llm_thread_id', nullable: true })
  llmThreadId: string;

  @Column({ name: 'freshdesk_ticket_id', nullable: true })
  freshdeskTicketId: number;

  @Column({ name: 'user_id', nullable: true })
  userId: number;

  @Column({ name: 'agent_id', nullable: true })
  agentId: number;

  @Column({ name: 'area_id', nullable: true })
  areaId: number;

  @Column({ name: 'customer_id' })
  customerId: number;

  @Column({ name: 'company_id' })
  companyId: number;

  @Column({ name: 'last_message_at', nullable: true })
  lastMessageAt: Date;

  @Column({ name: 'closed_at', nullable: true })
  closedAt: Date;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at' })
  deletedAt: Date;

  @OneToMany(() => TicketMessage, (ticketMessage) => ticketMessage.ticket)
  ticketMessages: TicketMessage[];

  @ManyToOne(() => Company, (company) => company.tickets)
  @JoinColumn({ name: 'company_id' })
  company: Company;

  @ManyToOne(() => Customer, (customer) => customer.tickets)
  @JoinColumn({ name: 'customer_id' })
  customer: Customer;

  @ManyToOne(() => Agent, (agent) => agent.tickets)
  @JoinColumn({ name: 'agent_id' })
  agent: Agent;

  @ManyToOne(() => Team, (team) => team.tickets)
  @JoinColumn({ name: 'area_id' })
  area: Team;

  @ManyToOne(() => User, (user) => user.tickets)
  @JoinColumn({ name: 'user_id' })
  user: User;
}
