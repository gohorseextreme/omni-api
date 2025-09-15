import {
  Controller,
  Post,
  Request,
  UseGuards,
  Body,
  Get,
  Param,
  Delete,
} from '@nestjs/common';
import { IntegrationsService } from './integrations.service';
import { AuthGuard } from '@guards/auth.guard';
import { IntegrationType } from '@entities/integration.entity';
import { FreshdeskIntegrationDto } from './dto/freshdesk-integration.dto';
import { FeatureFlag } from '@common/decorators/feature-flag.decorator';
import { Feature } from '@entities/usage-tracking.entity';
import { SubscriptionGuard } from '@guards/subscription.guard';
import { UsageLimitGuard } from '@guards/usage-limit.guard';
import { CreateInstanceDto } from './dto/whatsapp-api-integration.dto';

@UseGuards(AuthGuard)
@Controller('integrations')
export class IntegrationsController {
  constructor(private readonly integrationsService: IntegrationsService) {}

  @FeatureFlag(Feature.INTEGRATIONS)
  @UseGuards(SubscriptionGuard, UsageLimitGuard)
  @Post('whatsapp')
  async whatsappIntegration(@Request() req, @Body() body: { code: string }) {
    return await this.integrationsService.whatsappIntegration(
      req.user,
      body.code,
    );
  }

  @FeatureFlag(Feature.INTEGRATIONS)
  @UseGuards(SubscriptionGuard, UsageLimitGuard)
  @Post('whatsapp-api')
  async whatsappApiIntegration(
    @Request() req,
    @Body() createInstanceDto: CreateInstanceDto,
  ) {
    return await this.integrationsService.whatsappApiIntegration(
      req.user,
      createInstanceDto,
    );
  }

  @Delete('whatsapp-api/:instanceName')
  async deleteWhatsappApiIntegration(
    @Request() req,
    @Param('instanceName') instanceName: string,
  ) {
    return await this.integrationsService.deleteWhatsappApiIntegration(
      req.user,
      instanceName,
    );
  }

  @Post('freshdesk')
  async freshdeskIntegration(
    @Request() req,
    @Body() freshdeskIntegrationDto: FreshdeskIntegrationDto,
  ) {
    return await this.integrationsService.freshdeskIntegration(
      req.user,
      freshdeskIntegrationDto,
    );
  }

  @Get()
  async getIntegrations(@Request() req) {
    console.log('getIntegrations');
    return await this.integrationsService.findAllIntegrations(req.user);
  }

  @Get('whatsapp/phone-numbers')
  async getWhatsappPhoneNumbers(@Request() req) {
    return await this.integrationsService.getWhatsappPhoneNumbers(req.user);
  }

  @Post(':type/desactivate')
  async desactivateIntegration(
    @Request() req,
    @Param('type') type: IntegrationType,
  ) {
    return await this.integrationsService.desactivateIntegration(
      req.user,
      type,
    );
  }
}
