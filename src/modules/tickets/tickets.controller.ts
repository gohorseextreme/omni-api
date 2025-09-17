import {
  Controller,
  Get,
  UseGuards,
  Request,
  Post,
  Body,
  Param,
  Patch,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { TicketsService } from './tickets.service';
import { AuthGuard } from '@guards/auth.guard';
import { CreateAITicketMessageDto } from './dto/create-ai-ticket-message.dto';
import { ChangeTicketStatusDto } from './dto/change-ticket-status.dto';
import { SendMessageDto } from './dto/send-message.dto';
import { SendReactionDto } from './dto/send-reaction.dto';
import { TransferTicketDto } from './dto/transfer-ticket.dto';
import { FindAllTicketsDto } from './dto/find-all-tickets.dto';
import { FileInterceptor } from '@nestjs/platform-express';
import { UploadFileDto } from '@modules/teams/dto/upload-image.dto';
import { CreateTicketDto } from './dto/create-ticket.dto';

@Controller('tickets')
export class TicketsController {
  constructor(private readonly ticketsService: TicketsService) {}

  @UseGuards(AuthGuard)
  @Get()
  async findAll(@Request() req, @Query() findAllTicketsDto: FindAllTicketsDto) {
    return await this.ticketsService.findAllTickets(
      req.user,
      findAllTicketsDto,
    );
  }

  @Post()
  async createAITicketMessage(
    @Body() createAITicketMessageDto: CreateAITicketMessageDto,
  ) {
    return await this.ticketsService.createAITicketMessage(
      createAITicketMessageDto,
    );
  }

  @UseGuards(AuthGuard)
  @Get(':ticketId/messages')
  async findMessages(@Param('ticketId') ticketId: number) {
    return await this.ticketsService.findMessagesByTicket(ticketId);
  }

  @UseGuards(AuthGuard)
  @Post(':ticketId/messages')
  async sendMessage(
    @Param('ticketId') ticketId: number,
    @Body() sendMessageDto: SendMessageDto,
    @Request() req,
  ) {
    return await this.ticketsService.sendMessage(
      ticketId,
      sendMessageDto,
      req.user,
    );
  }

  @UseGuards(AuthGuard)
  @Post(':ticketId/reactions')
  async sendReaction(
    @Param('ticketId') ticketId: number,
    @Body() sendReactionDto: SendReactionDto,
    @Request() req,
  ) {
    return await this.ticketsService.sendReactionToWhatsapp(
      ticketId,
      sendReactionDto.messageApiId,
      sendReactionDto.reaction,
      sendReactionDto.customerPhone,
      req.user.name,
    );
  }

  @UseGuards(AuthGuard)
  @Post(':ticketId/messages/upload-image')
  @UseInterceptors(FileInterceptor('image'))
  async sendImageMessage(
    @Param('ticketId') ticketId: number,
    @UploadedFile() file: UploadFileDto,
    @Request() req,
  ) {
    return await this.ticketsService.sendImageMessage(ticketId, file, req.user);
  }

  @UseGuards(AuthGuard)
  @Patch('status/:id')
  async changeTicketStatus(
    @Body() changeTicketStatusDto: ChangeTicketStatusDto,
    @Request() req,
    @Param('id') ticketId: number,
  ) {
    return await this.ticketsService.changeTicketStatus(
      changeTicketStatusDto,
      req.user,
      ticketId,
    );
  }

  @UseGuards(AuthGuard)
  @Patch(':id/transfer')
  async transferTicket(
    @Body() transferTicketDto: TransferTicketDto,
    @Request() req,
    @Param('id') ticketId: number,
  ) {
    return await this.ticketsService.transferTicket(
      transferTicketDto,
      req.user,
      ticketId,
    );
  }

  @Post('open-ticket-and-create-customer')
  async openTicketAndCreateCustomer(@Body() createTicketDto: CreateTicketDto) {
    return await this.ticketsService.openTicketAndCreateCustomer(
      createTicketDto,
    );
  }
}
