import { Module } from '@nestjs/common';
import { TeamsService } from 'src/teams/teams.service';
import { TeamsController } from 'src/teams/teams.controller';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Team } from 'src/entities/teams.entity';
import { User } from 'src/entities/user.entity';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule } from '@nestjs/config';
import { UsersAreas } from 'src/entities/users_areas.entity';
import { S3Service } from 'src/integrations/aws/s3.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Team, User, UsersAreas]),
    JwtModule,
    ConfigModule,
  ],
  providers: [TeamsService, S3Service],
  controllers: [TeamsController],
  exports: [TeamsService],
})
export class TeamsModule {}
