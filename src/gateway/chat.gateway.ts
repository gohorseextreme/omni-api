import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayInit,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { TicketMessage } from 'src/tickets/entities/ticket-message.entity';
import { Ticket } from 'src/tickets/entities/ticket.entity';

@WebSocketGateway({
  cors: {
    origin: '*',
  },
})
export class ChatGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer() server: Server;

  afterInit() {
    console.log('WebSocket Server Initialized');
  }

  handleConnection(client: Socket) {
    console.log('Client connected:', client.id);
  }

  handleDisconnect(client: Socket) {
    console.log('Client disconnected:', client.id);
  }

  emitNewMessage(message: TicketMessage) {
    this.server.emit('new_message', message);
  }

  emitNewTicket(ticket: Ticket) {
    this.server.emit('new_ticket', ticket);
  }

  emitTicketUpdated(update: {
    ticketId: number;
    status?: string;
    priority?: string;
    summary?: string;
    areaId?: number;
    score?: number;
  }) {
    this.server.emit('ticket_updated', update);
  }
}
