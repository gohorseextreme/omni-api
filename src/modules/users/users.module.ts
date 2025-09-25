import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UsersService } from '@modules/users/users.service';
import { User } from '@entities/user.entity';
import { UsersController } from '@modules/users/users.controller';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule } from '@nestjs/config';
import { TicketsModule } from '@modules/tickets/tickets.module';
import { PageService } from '@utils/services/page.service';
import { SubscriptionModule } from '@modules/subscription/subscription.module';
import { S3Service } from '@config/s3.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([User]),
    JwtModule,
    ConfigModule,
    forwardRef(() => TicketsModule),
    SubscriptionModule
  ],
  providers: [UsersService, PageService, S3Service],
  controllers: [UsersController],
  exports: [UsersService],
})
export class UsersModule {}
