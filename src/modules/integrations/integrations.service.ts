import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Integration, IntegrationType } from '@entities/integration.entity';
import { User } from '@entities/user.entity';
import { WhatsappIntegrationDto } from './dto/whatsapp-integration.dto';
import { HttpService } from '@nestjs/axios';
import { lastValueFrom } from 'rxjs';
import { FreshdeskIntegrationDto } from './dto/freshdesk-integration.dto';
import { CreateInstanceDto } from './dto/whatsapp-api-integration.dto';
import { IntegrationWhatsappService } from './whatsapp/whatsapp.service';
import { CreateInstanceResponse } from '@utils/types/whatsapp-api.types';
import { SubscriptionService } from '@modules/subscription/subscription.service';
import { Feature } from '@entities/usage-tracking.entity';

@Injectable()
export class IntegrationsService {
  constructor(
    @InjectRepository(Integration)
    private readonly integrationRepository: Repository<Integration>,
    private readonly httpService: HttpService,
    private readonly integrationWhatsappService: IntegrationWhatsappService,
    private readonly subscriptionService: SubscriptionService,
  ) {}

  /**
   * Integração com o WhatsApp
   * @param currentUser - Usuário logado
   * @param whatsappIntegrationDto - Dados da integração
   * @returns Integração criada
   */
  async whatsappIntegration(
    currentUser: User,
    code: string,
  ): Promise<Integration> {
    console.log('entrou');
    let whatsappIntegrationDto: WhatsappIntegrationDto;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let phoneNumberRes: any;
    try {
      const { data } = await lastValueFrom(
        this.httpService.get(
          `https://graph.facebook.com/v23.0/oauth/access_token` +
            `?client_id=${process.env.META_APP_ID}` +
            `&client_secret=${process.env.META_APP_SECRET}` +
            `&code=${code}`,
        ),
      );

      if (data.error) {
        console.log('data.error', data.error);
        throw new BadRequestException(data.error);
      }
      console.log('data', data);

      const accessToken = data.access_token;
      whatsappIntegrationDto = new WhatsappIntegrationDto();
      whatsappIntegrationDto.access_token = accessToken;

      const debugRes = await lastValueFrom(
        this.httpService.get(
          `https://graph.facebook.com/v23.0/debug_token` +
            `?input_token=${accessToken}` +
            `&access_token=${process.env.META_ACESS_TOKEN}`,
        ),
      );
      console.log('debugRes', debugRes);
      const debugData = debugRes.data;

      if (debugData.error) {
        console.log('debugData.error', debugData.error);
        throw new BadRequestException(debugData.error);
      }
      console.log('debugData', debugData);

      if (!debugData.data?.granular_scopes?.length) {
        throw new BadRequestException('No WABA accounts owned');
      }

      const wabaIds = debugData.data.granular_scopes
        .filter((item: { scope: string; target_ids: string[] }) => {
          console.log(item);
          return item.scope === 'whatsapp_business_management';
        })
        .map(
          (item: { scope: string; target_ids: string[] }) => item.target_ids,
        );

      if (!wabaIds) {
        throw new Error('Nenhuma conta de WhatsApp Business encontrada');
      }

      console.log('wabaIds', wabaIds);
      console.log('wabaIds[0]', wabaIds[0]);
      const wabaId = wabaIds[0][0];
      whatsappIntegrationDto.waba_id = wabaId;
      const hookRes = await lastValueFrom(
        this.httpService.post(
          `https://graph.facebook.com/v23.0/${wabaId}/subscribed_apps`,
          {
            override_callback_uri: 'https://api.vertify.com.br/webhook',
            subscribed_fields: ['messages'],
            verify_token: process.env.META_VERIFY_TOKEN,
          },
          {
            headers: {
              Authorization: `Bearer ${accessToken}`,
            },
          },
        ),
      );
      console.log('hookRes', hookRes);
      const hookData = hookRes.data;

      if (hookData.error) {
        console.log('hookData.error', hookData.error);
        throw new BadRequestException(hookData.error);
      }

      phoneNumberRes = await lastValueFrom(
        this.httpService.get(
          `https://graph.facebook.com/v22.0/${wabaId}/phone_numbers?access_token=${accessToken}`,
        ),
      );
    } catch (error) {
      console.log('Error:', error.message);
      throw new Error(error);
    }

    let integration = await this.integrationRepository.findOneBy({
      companyId: currentUser.companyId,
      type: IntegrationType.WHATSAPP,
    });

    if (integration && integration.active) {
      return integration;
    } else if (integration && !integration.active) {
      integration.active = true;
      integration.config = {
        ...whatsappIntegrationDto,
        phoneNumbers: phoneNumberRes.data,
      };
    } else {
      integration = this.integrationRepository.create({
        companyId: currentUser.companyId,
        type: IntegrationType.WHATSAPP,
        active: true,
        config: {
          ...whatsappIntegrationDto,
          phoneNumbers: phoneNumberRes.data,
        },
      });
    }

    try {
      await this.integrationRepository.save(integration);
    } catch (error) {
      throw new Error(error);
    }

    return integration;
  }

  /**
   * Criar instância para integrar com Whatsapp API
   * @param currentUser - Usuário logado
   * @param createInstanceDto - Dados para criação da instância
   * @returns Integração criada
   */
  async whatsappApiIntegration(
    currentUser: User,
    createInstanceDto: CreateInstanceDto,
  ): Promise<
    CreateInstanceResponse | InternalServerErrorException | undefined
  > {
    try {
      const wppApiResponse =
        await this.integrationWhatsappService.createInstance(createInstanceDto);

      const integrationCreated = this.integrationRepository.create({
        type: IntegrationType.WHATSAPP_API,
        identifier: createInstanceDto.number,
        companyId: currentUser.companyId,
        config: wppApiResponse,
        active: true,
      });

      await this.integrationRepository.save(integrationCreated);

      await this.subscriptionService.updateUsage(
        Feature.INTEGRATIONS,
        currentUser.companyId,
      );
      return wppApiResponse;
    } catch (error) {
      throw new InternalServerErrorException(
        `Error creating instance: ${error}`,
      );
    }
  }

  /**
   * Deletar instância para integrar com Whatsapp API
   * @param currentUser - Usuário logado
   * @param instanceName - Nome da instância
   * @returns Integração criada
   */
  async deleteWhatsappApiIntegration(currentUser: User, instanceName: string) {
    try {
      const integration = await this.integrationRepository.findOneBy({
        companyId: currentUser.companyId,
        type: IntegrationType.WHATSAPP_API,
        active: true,
      });

      if (!integration) {
        throw new Error('Integration not found');
      }

      integration.active = false;

      await this.integrationRepository.save(integration);
      await this.integrationWhatsappService.deleteInstance(instanceName);

      await this.subscriptionService.updateUsage(
        Feature.INTEGRATIONS,
        currentUser.companyId,
        false,
      );
    } catch (error) {
      throw new InternalServerErrorException(
        `Error creating instance: ${error}`,
      );
    }
  }

  /**
   * Busca todas as integrações ativas
   * @param currentUser - Usuário logado
   * @returns Integrações ativas
   */
  async findAllIntegrations(currentUser: User): Promise<Integration[]> {
    return await this.integrationRepository.find({
      where: { companyId: currentUser.companyId, active: true },
    });
  }

  /**
   * Busca todos os números de WhatsApp associados à integração
   * @param currentUser - Usuário logado
   * @returns Números de WhatsApp
   */
  async getWhatsappPhoneNumbers(currentUser: User) {
    console.log('getWhatsappPhoneNumbers');
    const integration = await this.integrationRepository.findOneBy({
      companyId: currentUser.companyId,
      type: IntegrationType.WHATSAPP,
    });

    console.log('integration', integration);

    if (!integration) {
      throw new Error('Integration not found');
    }

    const response = [] as unknown[];
    const whatsappConfig = integration.config as WhatsappIntegrationDto;

    const { data } = await lastValueFrom(
      this.httpService.get(
        `https://graph.facebook.com/v22.0/${whatsappConfig.waba_id}/phone_numbers?access_token=${whatsappConfig.access_token}`,
      ),
    );

    console.log('data', data);

    for (const phoneNumber of data.data) {
      if (phoneNumber.display_phone_number) {
        response.push(phoneNumber.display_phone_number);
      }
    }

    return response;
  }

  /**
   * Busca todas as integrações pelos IDs
   * @param ids - IDs das integrações
   * @param companyId - ID da empresa
   * @returns Integrações encontradas
   */
  async findByIds(ids: number[], companyId: number) {
    return await this.integrationRepository.findBy({ id: In(ids), companyId });
  }

  /**
   * Desativa uma integração
   * @param currentUser - Usuário logado
   * @param type - Tipo de integração
   * @returns Integração desativada
   */
  async desactivateIntegration(currentUser: User, type: IntegrationType) {
    const integration = await this.integrationRepository.findOneBy({
      companyId: currentUser.companyId,
      type,
      active: true,
    });

    if (!integration) {
      throw new Error('Integration not found');
    }

    integration.active = false;

    try {
      const whatsappConfig = integration.config as WhatsappIntegrationDto;

      await lastValueFrom(
        this.httpService.delete(
          `https://graph.facebook.com/v23.0/${whatsappConfig.waba_id}/subscribed_apps`,
          {
            headers: {
              Authorization: `Bearer ${whatsappConfig.access_token}`,
            },
          },
        ),
      );
    } catch (error) {
      console.error(error);
    }

    await this.integrationRepository.save(integration);
    return integration;
  }

  /**
   * Integração com o Freshdesk
   * @param currentUser - Usuário logado
   * @param freshdeskIntegrationDto - Dados da integração
   * @returns Integração criada
   */
  async freshdeskIntegration(
    currentUser: User,
    freshdeskIntegrationDto: FreshdeskIntegrationDto,
  ) {
    let integration = await this.integrationRepository.findOneBy({
      companyId: currentUser.companyId,
      type: IntegrationType.FRESHDESK,
    });

    if (integration && integration.active) {
      return integration;
    } else if (integration && !integration.active) {
      integration.active = true;
      integration.config = freshdeskIntegrationDto;
    } else {
      integration = this.integrationRepository.create({
        type: IntegrationType.FRESHDESK,
        companyId: currentUser.companyId,
        active: true,
        config: freshdeskIntegrationDto,
      });
    }

    try {
      await this.integrationRepository.save(integration);
    } catch (error) {
      throw new Error(error);
    }

    return integration;
  }

  /**
   * Busca integração ativa por empresa e tipo
   * @param companyId - ID da empresa
   * @param type - Tipo de integração
   * @returns Integração ativa
   */
  async findActiveIntegrationByCompanyIdAndType(
    companyId: number,
    type: IntegrationType,
  ): Promise<Integration | null> {
    return await this.integrationRepository.findOneBy({
      companyId,
      type,
      active: true,
    });
  }

  /**
   * Verifica se uma integração específica está ativa para uma empresa
   * @param companyId - ID da empresa
   * @param type - Tipo de integração
   * @returns true se a integração estiver ativa
   */
  async isIntegrationActive(
    companyId: number,
    type: IntegrationType,
  ): Promise<boolean> {
    const integration = await this.integrationRepository.findOneBy({
      companyId,
      type,
      active: true,
    });

    return !!integration;
  }

  /**
   * Busca integração ativa por identificador
   * @param identifier - Identificador da integração
   * @returns Integração ativa
   */
  async findOneByIdentifier(identifier: string): Promise<Integration | null> {
    return await this.integrationRepository.findOneBy({ identifier });
  }
}
