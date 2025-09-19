import {
  Body,
  Controller,
  Get,
  Post,
  UseGuards,
  Request,
  Query,
  Put,
  Param,
} from '@nestjs/common';
import { UsersService } from './users.service';
import { CreateUserDto } from './dto/create-user.dto';
import { AuthGuard } from '@guards/auth.guard';
import { FindAllUsersDto } from './dto/find-all-users.dto';
import { GenericFilterDto } from '@utils/dto/generic-filter.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { Feature } from '@entities/usage-tracking.entity';
import { FeatureFlag } from '@common/decorators/feature-flag.decorator';
import { SubscriptionGuard } from '@guards/subscription.guard';
import { UsageLimitGuard } from '@guards/usage-limit.guard';
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @FeatureFlag(Feature.USERS)
  @UseGuards(AuthGuard, SubscriptionGuard, UsageLimitGuard)
  @Post()
  async create(@Body() createUserDto: CreateUserDto, @Request() req) {
    return await this.usersService.create(createUserDto, req.user.companyId);
  }

  @UseGuards(AuthGuard)
  @Get()
  async findAll(
    @Request() req,
    @Query() findAllUsersDto: GenericFilterDto & FindAllUsersDto,
  ) {
    return await this.usersService.findAll(req.user.companyId, findAllUsersDto);
  }

  @UseGuards(AuthGuard)
  @Put(':id')
  async update(
    @Request() req,
    @Param('id') id: string,
    @Body() updateUserDto: UpdateUserDto,
  ) {
    return await this.usersService.update(
      req.user.companyId,
      id,
      updateUserDto,
    );
  }
}
