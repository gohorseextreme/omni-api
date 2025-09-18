import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayInit,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { TicketMessage } from '@entities/ticket-message.entity';
import { Ticket } from '@entities/ticket.entity';

export interface TicketMessageWithSuggestions extends TicketMessage {
  suggestions?: string[];
}
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';

@WebSocketGateway({
  cors: {
    origin: '*',
  },
  transports: ['websocket', 'polling'],
  host: '0.0.0.0',
})
export class ChatGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  @WebSocketServer() server: Server;

  private getCompanyRoom(companyId: number) {
    return `company-${companyId}`;
  }

  afterInit() {
    console.log('WebSocket Server Initialized');
  }

  handleConnection(client: Socket) {
    const token = client.handshake.auth?.token;
    try {
      const payload = this.jwtService.verify(token, {
        secret: this.configService.get<string>('JWT_SECRET'),
      });
      const room = this.getCompanyRoom(payload.companyId);
      client.join(room);
      console.log('Client connected:', client.id, 'room:', room);
    } catch {
      console.log('Invalid token, disconnecting client:', client.id);
      client.disconnect();
    }
  }

  handleDisconnect(client: Socket) {
    console.log('Client disconnected:', client.id);
  }

  emitNewMessage(companyId: number, message: TicketMessage | TicketMessageWithSuggestions) {
    this.server.to(this.getCompanyRoom(companyId)).emit('new_message', message);
  }

  emitNewTicket(ticket: Ticket) {
    this.server
      .to(this.getCompanyRoom(ticket.companyId))
      .emit('new_ticket', ticket);
  }

  emitTicketUpdated(update: {
    ticketId: number;
    companyId: number;
    status?: string;
    priority?: string;
    summary?: string;
    areaId?: number;
    score?: number;
  }) {
    const { companyId, ...rest } = update;
    this.server.to(this.getCompanyRoom(companyId)).emit('ticket_updated', rest);
  }

  emitSuggestions(companyId: number, data: {
    ticketId: number;
    messageId: number;
    suggestions: string[];
  }) {
    this.server.to(this.getCompanyRoom(companyId)).emit('suggestions', data);
  }
}
