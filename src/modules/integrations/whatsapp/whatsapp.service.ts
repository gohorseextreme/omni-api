import { Injectable } from '@nestjs/common';
import axios from 'axios';
import {
  CreateInstanceDto,
  SendPlainTextDto,
  SetWebhookIntanceDto,
} from '../dto/whatsapp-api-integration.dto';
import {
  CreateInstanceResponse,
  CreateInstanceConfig,
  SetInstanceWebhookResponse,
  ConnectInstanceResponse,
  SendPlainTextResponse,
  LocationMessage,
} from '@utils/types/whatsapp-api.types';

interface CreateInstanceRequestConfig
  extends CreateInstanceDto,
    CreateInstanceConfig {}

@Injectable()
export class IntegrationWhatsappService {
  private whatsappApiUrl: string = 'https://whatsapp-api.vertify.com.br';
  private whatsAppApiKey: string = '429683C4C977415CAAFCCE10F7D57E11';
  private whatsAppApiWebhook: string =
    'https://dac121622b89.ngrok-free.app/webhook/whatsapp-api';

  constructor() {}

  /**
   * Cria uma instância
   * @param createInstanceDto DTO para criação da instância
   * @returns Promessa de CreateInstanceResponse ou undefined
   */
  async createInstance(
    createInstanceDto: CreateInstanceDto,
  ): Promise<CreateInstanceResponse | undefined> {
    const payload: CreateInstanceRequestConfig = {
      ...createInstanceDto,
      webhook: this.whatsAppApiWebhook,
      integration: 'WHATSAPP-BAILEYS',
      qrcode: true,
      rejectCall: true,
      groupsIgnore: false,
      alwaysOnline: true,
      readMessages: true,
      readStatus: true,
      syncFullHistory: true,
    };

    try {
      const { data } = await axios.post(
        `${this.whatsappApiUrl}/instance/create`,
        payload,
        {
          headers: {
            apikey: this.whatsAppApiKey,
            'Content-Type': 'application/json',
          },
        },
      );
      return data;
    } catch (error) {
      console.error(error);
    }
  }

  /**
   * Conecta com uma instância
   * @param instanceName Nome da intância para conectar
   * @returns Promessa de ConnectInstanceResponse ou undefined
   */
  async connectInstance(
    instanceName: string,
  ): Promise<ConnectInstanceResponse | undefined> {
    try {
      const { data } = await axios.get(
        `${this.whatsappApiUrl}/instance/connect/${instanceName}`,
        {
          headers: {
            apikey: this.whatsAppApiKey,
            'Content-Type': 'application/json',
          },
        },
      );
      return data;
    } catch (error) {
      console.error(error);
    }
  }

  /**
   * Logout de uma instância
   * @param instanceName Nome da intância para conectar
   * @returns Promessa de ConnectInstanceResponse ou undefined
   */
  async logoutInstance(
    instanceName: string,
  ): Promise<ConnectInstanceResponse | undefined> {
    try {
      const { data } = await axios.get(
        `${this.whatsappApiUrl}/instance/connect/${instanceName}`,
        {
          headers: {
            apikey: this.whatsAppApiKey,
            'Content-Type': 'application/json',
          },
        },
      );
      return data;
    } catch (error) {
      console.error(error);
    }
  }

  /**
   * Define um Webhook para uma instância
   * @param setWebhookIntanceDto DTO para definição de webhook
   * @param instanceName Nome da intância para definir o webhook
   * @returns Promessa de SetInstanceWebhookResponse ou undefined
   */
  async setInstanceWebhook(
    setWebhookIntanceDto: SetWebhookIntanceDto,
    instanceName: string,
  ): Promise<SetInstanceWebhookResponse | undefined> {
    try {
      const { data } = await axios.post(
        `${this.whatsappApiUrl}/webhook/set/${instanceName}`,
        setWebhookIntanceDto,
        {
          headers: {
            apikey: this.whatsAppApiKey,
            'Content-Type': 'application/json',
          },
        },
      );
      return data;
    } catch (error) {
      console.error(error);
    }
  }

  /**
   * Envia um texto simples
   * @param sendPlainTextDto DTO para enviar um texto simples
   * @param instanceName Nome da intância para definir o webhook
   * @returns Promessa de SendPlainTextResponse ou undefined
   */
  async sendPlainText(
    sendPlainTextDto: SendPlainTextDto,
    instanceName: string,
    instanceHash: string,
  ): Promise<SendPlainTextResponse | undefined> {
    try {
      const { data } = await axios.post(
        `${this.whatsappApiUrl}/message/sendText/${instanceName}`,
        sendPlainTextDto,
        {
          headers: {
            apikey: instanceHash,
            'Content-Type': 'application/json',
          },
        },
      );

      return data;
    } catch (error) {
      throw error;
    }
  }

  /**
   * Envia um indicador de digitação
   * @param customerPhone Número do cliente
   * @param isTyping Se está digitando ou não
   * @param instanceName Nome da instância
   * @param instanceHash Hash da instância
   */
  async sendTypingIndicator(
    customerPhone: string,
    isTyping: boolean,
    instanceName: string,
    instanceHash: string,
  ): Promise<void> {
    try {
      await axios.post(
        `${this.whatsappApiUrl}/chat/sendPresence/${instanceName}`,
        {
          number: customerPhone,
          presence: isTyping ? 'composing' : 'paused',
          delay: isTyping ? 2000 : 0,
        },
        {
          headers: {
            apikey: instanceHash,
            'Content-Type': 'application/json',
          },
        },
      );
    } catch (error) {
      throw error;
    }
  }

  /**
   * Envia uma localização
   * @param customerPhone Número do cliente
   * @param latitude Latitude
   * @param longitude Longitude
   * @param instanceName Nome da instância
   * @param instanceHash Hash da instância
   */
  async sendLocation(
    customerPhone: string,
    locationMessage: LocationMessage,
    instanceName: string,
    instanceHash: string,
  ): Promise<void> {
    try {
      await axios.post(
        `${this.whatsappApiUrl}/message/sendLocation/${instanceName}`,
        {
          number: customerPhone,
          name: locationMessage.name,
          address: locationMessage.address,
          latitude: locationMessage.latitude,
          longitude: locationMessage.longitude,
        },
        {
          headers: {
            apikey: instanceHash,
            'Content-Type': 'application/json',
          },
        },
      );
    } catch (error) {
      throw error;
    }
  }
}
