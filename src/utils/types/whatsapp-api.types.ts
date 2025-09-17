export interface Instance {
  instanceName: string;
  instanceId: string;
  webhookWaBusiness: string;
  accessTokenWaBusiness: string;
  status: string;
}

export interface Settings {
  rejectCall: boolean;
  msgCall: string;
  groupsIgnore: boolean;
  alwaysOnline: boolean;
  readMessages: boolean;
  readStatus: boolean;
  syncFullHistory: boolean;
}

export interface QRCode {
  pairingCode: string;
  code: string;
  base64: string;
  count: number;
}

export interface CreateInstanceResponse {
  instance: Instance;
  hash: string;
  settings: Settings;
  qrcode: QRCode;
}

export interface CreateInstanceConfig {
  webhook: {
    url: string;
    byEvents: boolean;
    base64: boolean;
    headers: {
      autorization: string;
      'Content-Type': string;
    };
    events: WebhookEvents[];
  };
  integration: 'WHATSAPP-BAILEYS';
  qrcode: boolean;
  rejectCall: boolean;
  groupsIgnore: boolean;
  alwaysOnline: boolean;
  readMessages: boolean;
  readStatus: boolean;
  syncFullHistory: boolean;
}

export interface SetInstanceWebhookResponse {
  webhook: Webhook;
}

export interface Webhook {
  instanceName: string;
  webhook: WebhookItem;
}

export interface WebhookItem {
  url: string;
  events: string[];
  enabled: boolean;
}

export interface ConnectInstanceResponse {
  pairingCode: string;
  code: string;
  count: number;
}

export enum WebhookEvents {
  APPLICATION_STARTUP = 'APPLICATION_STARTUP',
  APPLICATION_SHUTDOWN = 'APPLICATION_SHUTDOWN',
  QRCODE_UPDATED = 'QRCODE_UPDATED',
  MESSAGES_SET = 'MESSAGES_SET',
  MESSAGES_UPSERT = 'MESSAGES_UPSERT',
  MESSAGES_UPDATE = 'MESSAGES_UPDATE',
  MESSAGES_DELETE = 'MESSAGES_DELETE',
  SEND_MESSAGE = 'SEND_MESSAGE',
  CONTACTS_SET = 'CONTACTS_SET',
  CONTACTS_UPSERT = 'CONTACTS_UPSERT',
  CONTACTS_UPDATE = 'CONTACTS_UPDATE',
  PRESENCE_UPDATE = 'PRESENCE_UPDATE',
  CHATS_SET = 'CHATS_SET',
  CHATS_UPSERT = 'CHATS_UPSERT',
  CHATS_UPDATE = 'CHATS_UPDATE',
  CHATS_DELETE = 'CHATS_DELETE',
  GROUPS_UPSERT = 'GROUPS_UPSERT',
  GROUP_UPDATE = 'GROUP_UPDATE',
  GROUP_PARTICIPANTS_UPDATE = 'GROUP_PARTICIPANTS_UPDATE',
  CONNECTION_UPDATE = 'CONNECTION_UPDATE',
  CALL = 'CALL',
  NEW_JWT_TOKEN = 'NEW_JWT_TOKEN',
  TYPEBOT_START = 'TYPEBOT_START',
  TYPEBOT_CHANGE_STATUS = 'TYPEBOT_CHANGE_STATUS',
}

export enum TextMessagePresence {
  COMPOSING = 'composing',
  RECORDING = 'recording',
}

export interface Key {
  remoteJid: string;
  fromMe: boolean;
  id: string;
}

export interface Message {
  extendedTextMessage: {
    text: string;
  };
  conversation?: string;
}

export interface SendPlainTextResponse {
  key: Key;
  message: Message;
  messageTimestamp: string;
  status: string;
  pushName: string;
  instanceId: string;
}

export interface SendReactionResponse {
  key: Key;
  message: {
    reactionMessage: {
      key: Key;
      text: string;
      senderTimestampMs: string;
    };
  };
  messageTimestamp: string;
  status: string;
}

export interface SendMediaResponse {
  key: Key;
  message: {
    imageMessage?: {
      url: string;
      mimetype: string;
      caption?: string;
      fileSha256: string;
      fileLength: string;
      height: number;
      width: number;
      mediaKey: string;
      fileEncSha256: string;
      directPath: string;
      mediaKeyTimestamp: string;
      jpegThumbnail: string;
      contextInfo: Record<string, any>;
    };
    videoMessage?: {
      url: string;
      mimetype: string;
      caption?: string;
      fileSha256: string;
      fileLength: string;
      seconds: number;
      mediaKey: string;
      fileEncSha256: string;
      directPath: string;
      mediaKeyTimestamp: string;
      jpegThumbnail: string;
      contextInfo: Record<string, any>;
    };
    documentMessage?: {
      url: string;
      mimetype: string;
      title: string;
      fileSha256: string;
      fileLength: string;
      pageCount?: number;
      mediaKey: string;
      fileName: string;
      fileEncSha256: string;
      directPath: string;
      mediaKeyTimestamp: string;
      contactVcard?: boolean;
      thumbnailDirectPath?: string;
      thumbnailSha256?: string;
      thumbnailEncSha256?: string;
      jpegThumbnail?: string;
      contextInfo: Record<string, any>;
    };
  };
  messageTimestamp: string;
  status: string;
}

// Novo payload de webhook vindo do WhatsApp API (event-based)
export interface WhatsappApiWebhookEvent {
  event: string; // e.g., 'messages.upsert'
  instance: string; // e.g., 'vertify-ai'
  data: WhatsappApiWebhookData;
  destination: string;
  date_time: string; // ISO date string
  sender: string;
  server_url: string;
  apikey: string;
}

export interface WhatsappApiWebhookData {
  key: Key & { senderLid?: string };
  pushName: string;
  status: string; // e.g., 'DELIVERY_ACK'
  message: { conversation?: string; [key: string]: unknown };
  messageType: string; // e.g., 'conversation'
  messageTimestamp: number;
  instanceId: string;
  source?: string; // e.g., 'ios'
}

export interface LocationMessage {
  latitude: number;
  longitude: number;
  name?: string;
  address?: string;
}

export interface DeleteInstanceResponse {
  status: string;
  error: string;
  response: {
    message: string;
  };
}
