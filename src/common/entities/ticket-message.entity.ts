import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Ticket } from '@entities/ticket.entity';

export enum TicketMessageSender {
  AI = 'AI',
  USER = 'USER',
  CUSTOMER = 'CUSTOMER',
  OMNIFY = 'OMNIFY',
  SUGGESTION = 'SUGGESTION',
}

export enum TicketMessageType {
  TEXT = 'TEXT',
  AUDIO = 'AUDIO',
  IMAGE = 'IMAGE',
  VIDEO = 'VIDEO',
  PVT = 'PVT',
  COMMENT = 'COMMENT',
  REACTION = 'REACTION',
}
@Entity('ticket_messages')
export class TicketMessage {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'sender_identifier', nullable: true })
  senderIdentifier: string;

  @Column({
    type: 'longtext',
  })
  message: string;

  @Column({ name: 'sender_name', nullable: true })
  senderName: string;

  @Column({ name: 'sender_type' })
  senderType: TicketMessageSender;

  @Column({ name: 'message_type', nullable: false })
  messageType: TicketMessageType;

  @Column({ name: 'caption', nullable: true })
  guestCaption: string;

  @Column({ name: 'api_id', nullable: true })
  apiId: string;

  @Column({ name: 'reacting_to', nullable: true })
  reactingTo: string;

  @Column({ name: 'ticket_id' })
  ticketId: number;

  @ManyToOne(() => Ticket, (ticket) => ticket.ticketMessages)
  @JoinColumn({ name: 'ticket_id' })
  ticket: Ticket;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
