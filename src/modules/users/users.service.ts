import {
  Injectable,
  NotFoundException,
  Inject,
  forwardRef,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, Repository } from 'typeorm';
import { User } from '@entities/user.entity';
import { CreateUserDto } from './dto/create-user.dto';
import * as bcrypt from 'bcrypt';
import { FindAllUsersDto } from './dto/find-all-users.dto';
import { GenericFilterDto } from '@utils/dto/generic-filter.dto';
import { PageService } from '@utils/services/page.service';
import { UpdateUserDto } from './dto/update-user.dto';
import { TicketsService } from '@modules/tickets/tickets.service';
import { TicketStatus } from '@entities/ticket.entity';
import { S3Service } from '@config/s3.service';
import { UploadFileDto } from '@modules/teams/dto/upload-image.dto';
@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    private readonly pageService: PageService,
    @Inject(forwardRef(() => TicketsService))
    private readonly ticketsService: TicketsService,
    private readonly s3Service: S3Service,
  ) {}

  /**
   * Finds a user by email
   * @param email Email
   * @returns Promise<User>
   */
  async findOneByEmail(email: string) {
    return await this.userRepository.findOne({
      where: {
        email,
      },
      relations: [
        'company',
        'company.subscription',
        'company.subscription.usageTrackings',
      ],
    });
  }

  /**
   * Creates a user
   * @param createUserDto Create user DTO
   * @param companyId Company ID
   * @returns Promise<User>
   */
  async create(createUserDto: CreateUserDto, companyId: number) {
    const saltRounds = 10;
    const hashedPassword = await bcrypt.hash(
      createUserDto.password,
      saltRounds,
    );
    const user = this.userRepository.create({
      ...createUserDto,
      companyId,
      password: hashedPassword,
    });
    await this.userRepository.save(user);
    return user;
  }

  /**
   * Finds a user by ID
   * @param id User ID
   * @param companyId Company ID
   * @returns Promise<User>
   */
  async findOneById(id: number, companyId: number) {
    return await this.userRepository.findOne({
      where: {
        id,
        companyId,
      },
      relations: [
        'company',
        'company.subscription',
        'company.subscription.usageTrackings',
      ],
    });
  }

  /**
   * Finds all users
   * @param companyId Company ID
   * @param findAllUsersDto Find all users DTO
   * @returns Promise<{ users: User[]; total: number; page: number; pageSize: number }>
   */
  async findAll(
    companyId: number,
    findAllUsersDto: FindAllUsersDto & GenericFilterDto,
  ) {
    const where: FindOptionsWhere<User> = {
      companyId,
      ...(findAllUsersDto.role && { role: findAllUsersDto.role }),
    };
    const [users, total] = await this.pageService.paginate(
      this.userRepository,
      findAllUsersDto,
      where,
    );
    return {
      users,
      total,
      page: Number(findAllUsersDto.page),
      pageSize: Number(findAllUsersDto.pageSize),
    };
  }

  /**
   * Updates a user
   * @param companyId Company ID
   * @param id User ID
   * @param updateUserDto Update user DTO
   * @returns Promise<User>
   */
  async update(companyId: number, id: string, updateUserDto: UpdateUserDto) {
    try {
      const user = await this.findOneById(Number(id), companyId);
      if (!user) {
        throw new NotFoundException('Usuário não encontrado');
      }

      if (updateUserDto.password) {
        const saltRounds = 10;
        updateUserDto.password = await bcrypt.hash(
          updateUserDto.password,
          saltRounds,
        );
      }

      const updatedUser = await this.userRepository.save({
        ...user,
        name: updateUserDto.name ?? user.name,
        email: updateUserDto.email ?? user.email,
        role: updateUserDto.role ?? user.role,
        streetName: updateUserDto.street_name ?? user.streetName,
        streetNumber: updateUserDto.street_number ?? user.streetNumber,
        city: updateUserDto.city ?? user.city,
        state: updateUserDto.state ?? user.state,
        phone: updateUserDto.phone ?? user.phone,
        areaId: updateUserDto.areaId ?? user.areaId,
        ...(updateUserDto.password && { password: updateUserDto.password }),
      });

      return updatedUser;
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      throw new Error(`Erro ao atualizar usuário: ${error.message}`);
    }
  }

  /**
   * Obtém o ranking de usuários por score
   * @param companyId ID da empresa
   * @param startDate Data de início
   * @param endDate Data de fim
   * @returns Ranking de usuários por score
   */
  async getRankingUsersByScore(
    companyId: number,
    startDate: Date,
    endDate: Date,
    teamId?: string,
  ) {
    const tickets = await this.ticketsService.getTicketsAnalytics(
      {
        startDate: startDate.toISOString(),
        endDate: endDate.toISOString(),
        teamId,
      },
      companyId,
    );

    const closedTicketsWithScore = tickets.tickets.filter(
      (ticket) =>
        ticket.status === TicketStatus.CLOSED &&
        ticket.score !== null &&
        ticket.score !== undefined &&
        ticket.score > 0 &&
        ticket.userId !== null &&
        ticket.userId !== undefined,
    );

    const userScores = closedTicketsWithScore.reduce(
      (acc, ticket) => {
        const userId = ticket.userId;

        if (!acc[userId]) {
          acc[userId] = { totalScore: 0, count: 0 };
        }

        acc[userId].totalScore += ticket.score;
        acc[userId].count += 1;

        return acc;
      },
      {} as Record<number, { totalScore: number; count: number }>,
    );

    const userRankings: Array<{
      userId: number;
      name: string;
      email: string;
      averageScore: number;
      totalTickets: number;
    }> = [];

    for (const [userIdStr, scoreData] of Object.entries(userScores) as [
      string,
      { totalScore: number; count: number },
    ][]) {
      const userId = parseInt(userIdStr);
      const user = await this.findOneById(userId, companyId);

      if (user) {
        const averageScore = scoreData.totalScore / scoreData.count;
        userRankings.push({
          userId: user.id,
          name: user.name,
          email: user.email,
          averageScore: parseFloat(averageScore.toFixed(2)),
          totalTickets: scoreData.count,
        });
      }
    }

    return userRankings
      .sort((a, b) => b.averageScore - a.averageScore)
      .slice(0, 10);
  }

  /**
   * Atualiza a senha de um usuário
   * @param id ID do usuário
   * @param password Nova senha
   */
  async updatePassword(id: number, password: string) {
    const saltRounds = 10;
    const hashedPassword = await bcrypt.hash(password, saltRounds);
    await this.userRepository.update(id, { password: hashedPassword });
  }

  /**
   * Faz upload de imagem de perfil do usuário para o S3 e salva a URL
   * @param companyId ID da empresa
   * @param id ID do usuário
   * @param file Arquivo recebido pelo FileInterceptor
   * @returns Objeto com a URL da imagem { url }
   */
  async uploadImage(
    companyId: number,
    id: string,
    file: UploadFileDto,
  ): Promise<{ url: string }> {
    const user = await this.findOneById(Number(id), companyId);
    if (!user) {
      throw new NotFoundException('Usuário não encontrado');
    }

    const s3Url = await this.s3Service.uploadFile({
      originalname: file.originalname,
      buffer: file.buffer,
      mimetype: file.mimetype,
      size: file.size,
    });

    await this.userRepository.save({
      ...user,
      profilePicture: s3Url,
    });

    return { url: s3Url };
  }
}
