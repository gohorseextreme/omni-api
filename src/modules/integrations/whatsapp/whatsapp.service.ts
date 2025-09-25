import { Injectable } from '@nestjs/common';
import axios from 'axios';
import {
  CreateInstanceDto,
  SendPlainTextDto,
  SendReactionDto,
  SendMediaDto,
  SetWebhookIntanceDto,
} from '../dto/whatsapp-api-integration.dto';
import {
  CreateInstanceResponse,
  CreateInstanceConfig,
  SetInstanceWebhookResponse,
  ConnectInstanceResponse,
  SendPlainTextResponse,
  SendReactionResponse,
  SendMediaResponse,
  LocationMessage,
  WebhookEvents,
  DeleteInstanceResponse,
} from '@utils/types/whatsapp-api.types';

interface CreateInstanceRequestConfig
  extends CreateInstanceDto,
    CreateInstanceConfig {}

@Injectable()
export class IntegrationWhatsappService {
  private whatsappApiUrl: string = 'https://whatsapp-api.vertify.com.br';
  private whatsAppApiKey: string = '429683C4C977415CAAFCCE10F7D57E11';
  private whatsAppApiWebhook: string;

  constructor() {
    this.whatsAppApiWebhook = process.env.BASE_URL + '/webhook/whatsapp-api';
  }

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
      webhook: {
        url: this.whatsAppApiWebhook,
        byEvents: false,
        base64: true,
        headers: {
          autorization: 'Bearer TOKEN',
          'Content-Type': 'application/json',
        },
        events: [
          WebhookEvents.APPLICATION_STARTUP,
          WebhookEvents.QRCODE_UPDATED,
          WebhookEvents.MESSAGES_SET,
          WebhookEvents.MESSAGES_UPSERT,
          WebhookEvents.MESSAGES_UPDATE,
          WebhookEvents.MESSAGES_DELETE,
          WebhookEvents.SEND_MESSAGE,
          WebhookEvents.CONTACTS_SET,
          WebhookEvents.CONTACTS_UPSERT,
          WebhookEvents.CONTACTS_UPDATE,
          WebhookEvents.PRESENCE_UPDATE,
          WebhookEvents.CHATS_SET,
          WebhookEvents.CHATS_UPSERT,
          WebhookEvents.CHATS_UPDATE,
          WebhookEvents.CHATS_DELETE,
          WebhookEvents.GROUPS_UPSERT,
          WebhookEvents.GROUP_UPDATE,
          WebhookEvents.GROUP_PARTICIPANTS_UPDATE,
          WebhookEvents.CONNECTION_UPDATE,
          WebhookEvents.CALL,
          WebhookEvents.TYPEBOT_START,
          WebhookEvents.TYPEBOT_CHANGE_STATUS,
        ],
      },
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
   * Deleta uma instância
   * @param instanceName Nome da intância para deletar
   * @returns Promessa de DeleteInstanceResponse ou undefined
   */
  async deleteInstance(
    instanceName: string,
  ): Promise<DeleteInstanceResponse | undefined> {
    try {
      const { data } = await axios.delete(
        `${this.whatsappApiUrl}/instance/delete/${instanceName}`,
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

  /**
   * Busca imagem de perfil de um número de WhatsApp
   * @param customerPhone Número do cliente
   * @param instanceName Nome da instância
   */
  async getProfilePicture(
    customerPhone: string,
    instanceName: string,
  ): Promise<{ wuid: string; profilePictureUrl: string } | undefined> {
    try {
      const { data } = await axios.post(
        `${this.whatsappApiUrl}/chat/fetchProfilePictureUrl/${instanceName}`,
        {
          number: customerPhone,
        },
        {
          headers: {
            apikey: this.whatsAppApiKey,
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
   * Extrai base64 de uma mensagem de mídia
   * @param messageId ID da mensagem
   * @param instanceName Nome da instância
   * @param instanceHash Hash da instância
   * @param convertToMp4 Se deve converter áudio para MP4
   * @returns Base64 da mídia
   */
  async getBase64FromMediaMessage(
    messageId: string,
    instanceName: string,
    instanceHash: string,
    convertToMp4: boolean = false,
  ): Promise<{ base64: string; mimetype: string } | undefined> {
    try {
      const { data } = await axios.post(
        `${this.whatsappApiUrl}/chat/getBase64FromMediaMessage/${instanceName}`,
        {
          message: {
            key: {
              id: messageId,
            },
          },
          convertToMp4,
        },
        {
          headers: {
            apikey: this.whatsAppApiKey,
            'Content-Type': 'application/json',
          },
        },
      );
      return data;
    } catch (error) {
      console.error('Erro ao obter base64 da mídia:', error);
      throw error;
    }
  }

  /**
   * Envia uma reação para uma mensagem específica
   * @param sendReactionDto DTO para enviar uma reação
   * @param instanceName Nome da instância
   * @param instanceHash Hash da instância
   * @returns Resposta da API do WhatsApp
   */
  async sendReaction(
    sendReactionDto: SendReactionDto,
    instanceName: string,
    instanceHash: string,
  ): Promise<SendReactionResponse | undefined> {
    try {
      const { data } = await axios.post(
        `${this.whatsappApiUrl}/message/sendReaction/${instanceName}`,
        sendReactionDto,
        {
          headers: {
            apikey: instanceHash,
            'Content-Type': 'application/json',
          },
        },
      );
      return data;
    } catch (error) {
      console.error('Erro ao enviar reação:', error);
      throw error;
    }
  }

  /**
   * Envia uma mídia (imagem, vídeo, documento, etc.)
   * @param sendMediaDto DTO para enviar mídia
   * @param instanceName Nome da instância
   * @param instanceHash Hash da instância
   * @returns Resposta da API do WhatsApp
   */
  async sendMedia(
    sendMediaDto: SendMediaDto,
    instanceName: string,
    instanceHash: string,
  ): Promise<SendMediaResponse | undefined> {
    try {
      // Log do payload para debug
      console.log(
        'Payload enviado para sendMedia:',
        JSON.stringify(sendMediaDto, null, 2),
      );
      console.log(
        'URL:',
        `${this.whatsappApiUrl}/message/sendMedia/${instanceName}`,
      );

      const { data } = await axios.post(
        `${this.whatsappApiUrl}/message/sendMedia/${instanceName}`,
        sendMediaDto,
        {
          headers: {
            apikey: instanceHash,
            'Content-Type': 'application/json',
          },
        },
      );
      return data;
    } catch (error) {
      console.error('Erro ao enviar mídia:', error);
      if (error.response?.data) {
        console.error(
          'Resposta da API:',
          JSON.stringify(error.response.data, null, 2),
        );
      }
      throw error;
    }
  }
}
