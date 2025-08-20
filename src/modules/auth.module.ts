import { forwardRef, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthService } from 'src/auth/auth.service';
import { UsersModule } from 'src/modules/users.module';
import { CompaniesModule } from 'src/modules/companies.module';
import { AuthController } from 'src/auth/auth.controller';
import { jwtConstants } from 'src/auth/constants';
import { User } from '../entities/user.entity';
import { UsersService } from 'src/users/users.service';
import { CompaniesService } from 'src/companies/companies.service';
import { UtilsModule } from 'src/modules/utils.module';
import { Company } from 'src/entities/company.entity';
import { HttpModule } from '@nestjs/axios';
import { TicketsModule } from 'src/modules/tickets.module';
import { ForgotPasswordToken } from '../entities/forgot-password-tokens.entity';
import { SubscriptionModule } from 'src/modules/subscription.module';
import { StripeModule } from 'src/modules/stripe.module';
import { MailerliteModule } from 'src/modules/mailerlite.module';
@Module({
  imports: [
    ConfigModule,
    UsersModule,
    CompaniesModule,
    UtilsModule,
    SubscriptionModule,
    HttpModule,
    StripeModule,
    MailerliteModule,
    forwardRef(() => TicketsModule),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: async (configService: ConfigService) => ({
        global: true,
        secret: jwtConstants(configService).secret,
        signOptions: { expiresIn: '4h' },
      }),
      inject: [ConfigService],
    }),
    TypeOrmModule.forFeature([User, Company, ForgotPasswordToken]),
  ],
  providers: [AuthService, UsersService, CompaniesService],
  controllers: [AuthController],
  exports: [AuthService],
})
export class AuthModule {}
