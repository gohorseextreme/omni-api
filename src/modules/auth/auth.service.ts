import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
} from '@nestjs/common';
import { UsersService } from '@modules/users/users.service';
import { CompaniesService } from '@modules/companies/companies.service';
import { JwtService } from '@nestjs/jwt';
import { User, UserRole } from '@entities/user.entity';
import { SignUpDto } from './dto/sign-up.dto';
import * as bcrypt from 'bcrypt';
import { lastValueFrom } from 'rxjs';
import { HttpService } from '@nestjs/axios';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ForgotPasswordToken } from '@entities/forgot-password-tokens.entity';
import { InjectRepository } from '@nestjs/typeorm';
import { MoreThan, Repository } from 'typeorm';
import { RecoverPasswordDto } from './dto/recover-password.dto';
import { SubscriptionService } from '@modules/subscription/subscription.service';
import { StripeService } from '@modules/integrations/stripe/stripe.service';
import { MailerLiteService } from '@modules/integrations/mailerlite/mailerlite.service';

@Injectable()
export class AuthService {
  constructor(
    private usersService: UsersService,
    private companiesService: CompaniesService,
    private jwtService: JwtService,
    private httpService: HttpService,
    private readonly subscriptionService: SubscriptionService,
    private readonly stripeService: StripeService,
    private readonly mailerLiteSerivce: MailerLiteService,
    @InjectRepository(ForgotPasswordToken)
    private forgotPasswordTokenRepository: Repository<ForgotPasswordToken>,
  ) {}

  /**
   * Sign up a new user and create a new company
   * @param signUpDto - The sign up data
   * @returns The access token and the user
   */
  async signUp(
    signUpDto: SignUpDto,
  ): Promise<{ access_token: string; user: User }> {
    if (signUpDto.password !== signUpDto.passwordConfirmation) {
      throw new BadRequestException('As senhas não coincidem');
    }

    const existingUser = await this.usersService.findOneByEmail(
      signUpDto.email,
    );
    if (existingUser) {
      throw new BadRequestException('Usuário já existe com este email');
    }

    const company = await this.companiesService.createCompany({
      // name: signUpDto.company.name,
      email: signUpDto.email,
      // streetName: signUpDto.company.address.streetName,
      // streetNumber: signUpDto.company.address.streetNumber,
      // city: signUpDto.company.address.city,
      // state: signUpDto.company.address.state,
      // phone: signUpDto.company.phone,
    });

    // Create the admin user
    const fullName = `${signUpDto.firstName} ${signUpDto.lastName}`;
    const user = await this.usersService.create(
      {
        name: fullName,
        email: signUpDto.email,
        password: signUpDto.password,
        role: UserRole.ADMIN,
        // streetName: signUpDto.address.streetName,
        // streetNumber: signUpDto.address.streetNumber,
        // city: signUpDto.address.city,
        // state: signUpDto.address.state,
        // phone: signUpDto.phone,
      },
      company.id,
    );

    // Start free trial
    const trial = await this.subscriptionService.startFreeTrial(company.id);

    // Create customer on Stripe
    await this.stripeService.createCustomer(fullName, signUpDto.email);

    // Send welcome email
    await this.mailerLiteSerivce.createSubscriber({
      email: signUpDto.email,
      fields: {
        name: signUpDto.firstName,
        last_name: signUpDto.lastName,
        // company: signUpDto.company.name,
        // z_i_p: signUpDto.address.zipCode,
        trialend: trial.trialEnd,
        // state: signUpDto.address.state,
        // phone: signUpDto.phone,
      },
      groups: ['162467480850138283'],
    });

    // Generate JWT token
    const payload = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      streetName: user.streetName,
      streetNumber: user.streetNumber,
      city: user.city,
      state: user.state,
      phone: user.phone,
      areaId: user.areaId,
      companyId: user.companyId,
      company: company,
    } as User;

    return {
      access_token: await this.jwtService.signAsync(payload),
      user: user,
    };
  }

  /**
   * Sign in a user
   * @param email - The user's email
   * @param pass - The user's password
   * @returns The access token
   */
  async signIn(email: string, pass: string): Promise<{ access_token: string }> {
    const user = await this.usersService.findOneByEmail(email);
    if (!user) {
      throw new UnauthorizedException('Usuário não encontrado');
    }

    const isPasswordValid = await bcrypt.compare(pass, user.password);
    if (!isPasswordValid) {
      throw new UnauthorizedException('Senha inválida');
    }
    const payload = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      streetName: user.streetName,
      streetNumber: user.streetNumber,
      city: user.city,
      state: user.state,
      phone: user.phone,
      areaId: user.areaId,
      companyId: user.companyId,
      profilePicture: user.profilePicture,
      company: user.company,
      subscription: user.company.subscription,
    };
    return {
      access_token: await this.jwtService.signAsync(payload),
    };
  }

  /**
   * Forgot password
   * @param forgotPasswordDto - The forgot password data
   * @returns The message
   */
  async forgotPassword(forgotPasswordDto: ForgotPasswordDto) {
    const user = await this.usersService.findOneByEmail(
      forgotPasswordDto.email,
    );
    if (!user) {
      throw new UnauthorizedException('Usuário não encontrado');
    }

    const existingToken = await this.forgotPasswordTokenRepository.findOne({
      where: {
        email: user.email,
        used: false,
        expiresAt: MoreThan(new Date()),
      },
    });
    if (existingToken) {
      throw new BadRequestException(
        'Já existe um token de recuperação de senha para este usuário',
      );
    }

    const token = await this.jwtService.signAsync({ email: user.email });
    await this.forgotPasswordTokenRepository.save({
      token,
      email: user.email,
      expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24), // 24 horas
    } as ForgotPasswordToken);
    const resetPasswordUrl = `${process.env.FRONTEND_URL}/recover?token=${token}`;

    await this.sendResetPasswordEmail(user.email, resetPasswordUrl);
  }

  /**
   * Recover password
   * @param recoverPasswordDto - The recover password data
   * @returns The message
   */
  async recoverPassword(recoverPasswordDto: RecoverPasswordDto) {
    const forgotPasswordToken =
      await this.forgotPasswordTokenRepository.findOne({
        where: {
          token: recoverPasswordDto.token,
          used: false,
          expiresAt: MoreThan(new Date()),
        },
      });
    if (!forgotPasswordToken) {
      throw new UnauthorizedException('Token inválido ou expirado');
    }
    await this.forgotPasswordTokenRepository.update(forgotPasswordToken.id, {
      used: true,
      usedAt: new Date(),
    });
    const user = await this.usersService.findOneByEmail(
      forgotPasswordToken.email,
    );
    if (!user) {
      throw new UnauthorizedException('Usuário não encontrado');
    }
    await this.usersService.updatePassword(
      user.id,
      recoverPasswordDto.password,
    );
    return { message: 'Senha atualizada com sucesso' };
  }

  /**
   * Get profile
   * @param user - The user
   * @returns The user
   */
  async getProfile(user: User | null) {
    if (!user) {
      throw new UnauthorizedException('User not found');
    }
    user = await this.usersService.findOneById(user.id, user.companyId);
    if (!user) {
      throw new BadRequestException('User not found');
    }
    return user;
  }

  /**
   * Send reset password email
   * @param email - The user's email
   * @param resetPasswordUrl - The reset password url
   * @returns The message
   */
  private async sendResetPasswordEmail(
    email: string,
    resetPasswordUrl: string,
  ) {
    try {
      const response = await lastValueFrom(
        this.httpService.post(
          'https://n8n.vertify.com.br/webhook/da8eefce-abd8-42df-a6d4-6649654ea653',
          {
            email,
            resetPasswordUrl,
          },
        ),
      );

      return response.data;
    } catch (error) {
      console.error(error);
    }
  }
}
