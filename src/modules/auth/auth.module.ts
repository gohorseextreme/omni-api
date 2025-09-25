import { forwardRef, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthService } from '@modules/auth/auth.service';
import { UsersModule } from '@modules/users/users.module';
import { CompaniesModule } from '@modules/companies/companies.module';
import { AuthController } from '@modules/auth/auth.controller';
import { jwtConstants } from '@modules/auth/constants';
import { User } from '@entities/user.entity';
import { UsersService } from '@modules/users/users.service';
import { CompaniesService } from '@modules/companies/companies.service';
import { Company } from '@entities/company.entity';
import { HttpModule } from '@nestjs/axios';
import { TicketsModule } from '@modules/tickets/tickets.module';
import { ForgotPasswordToken } from '@entities/forgot-password-tokens.entity';
import { SubscriptionModule } from '@modules/subscription/subscription.module';
import { StripeModule } from '@modules/integrations/stripe/stripe.module';
import { MailerliteModule } from '@modules/integrations/mailerlite/mailerlite.module';
import { PageService } from '@utils/services/page.service';
import { S3Service } from '@config/s3.service';
@Module({
  imports: [
    ConfigModule,
    UsersModule,
    CompaniesModule,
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
  providers: [
    AuthService,
    UsersService,
    CompaniesService,
    PageService,
    S3Service,
  ],
  controllers: [AuthController],
  exports: [AuthService],
})
export class AuthModule {}
