// test/webhook-whatsapp-api.e2e-spec.ts
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';

describe('Webhook WhatsApp API (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('/webhook/whatsapp-api (POST)', () => {
    it('should handle valid whatsapp message and process through workflow', () => {
      const webhookPayload = {
        event: 'messages.upsert',
        instance: 'roberta-brito-instance',
        data: {
          key: {
            remoteJid: '5511999999999@s.whatsapp.net',
            fromMe: false,
            id: 'message-id-123',
          },
          pushName: 'Maria Silva',
          status: 'DELIVERY_ACK',
          message: {
            conversation: 'Olá, gostaria de agendar um horário',
          },
          messageType: 'conversation',
          messageTimestamp: Math.floor(Date.now() / 1000),
          instanceId: 'roberta-brito-instance',
        },
        destination: 'webhook',
        date_time: new Date().toISOString(),
        sender: 'whatsapp-api',
        server_url: 'http://localhost:3000',
        apikey: 'test-instance-hash',
      };

      return request(app.getHttpServer())
        .post('/webhook/whatsapp-api')
        .send(webhookPayload)
        .expect(200)
        .then((response) => {
          // Should return the response from the workflow
          expect(response.body).toBeDefined();
          expect(typeof response.body).toBe('string');
          expect(response.body.length).toBeGreaterThan(0);
        });
    });

    it('should filter out non-messages.upsert events', () => {
      const webhookPayload = {
        event: 'messages.update',
        instance: 'roberta-brito-instance',
        data: {
          // ... other data
        },
        destination: 'webhook',
        date_time: new Date().toISOString(),
        sender: 'whatsapp-api',
        server_url: 'http://localhost:3000',
        apikey: 'test-instance-hash',
      };

      return request(app.getHttpServer())
        .post('/webhook/whatsapp-api')
        .send(webhookPayload)
        .expect(200)
        .then((response) => {
          expect(response.body).toEqual({ ok: true });
        });
    });

    it('should handle invalid message data gracefully', () => {
      const webhookPayload = {
        event: 'messages.upsert',
        instance: 'roberta-brito-instance',
        data: {
          key: null,
          pushName: null,
          message: null,
          messageType: 'conversation',
          messageTimestamp: Math.floor(Date.now() / 1000),
          instanceId: 'roberta-brito-instance',
        },
        destination: 'webhook',
        date_time: new Date().toISOString(),
        sender: 'whatsapp-api',
        server_url: 'http://localhost:3000',
        apikey: 'test-instance-hash',
      };

      return request(app.getHttpServer())
        .post('/webhook/whatsapp-api')
        .send(webhookPayload)
        .expect(200)
        .then((response) => {
          expect(response.body).toBeDefined();
          expect(typeof response.body).toBe('string');
          // Should return fallback message
        });
    });

    it('should handle instance not found error', () => {
      const webhookPayload = {
        event: 'messages.upsert',
        instance: 'non-existent-instance',
        data: {
          key: {
            remoteJid: '5511999999999@s.whatsapp.net',
            fromMe: false,
            id: 'message-id-123',
          },
          pushName: 'Maria Silva',
          status: 'DELIVERY_ACK',
          message: {
            conversation: 'Olá',
          },
          messageType: 'conversation',
          messageTimestamp: Math.floor(Date.now() / 1000),
          instanceId: 'non-existent-instance',
        },
        destination: 'webhook',
        date_time: new Date().toISOString(),
        sender: 'whatsapp-api',
        server_url: 'http://localhost:3000',
        apikey: 'test-instance-hash',
      };

      return request(app.getHttpServer())
        .post('/webhook/whatsapp-api')
        .send(webhookPayload)
        .expect(500); // Should throw error for instance not found
    });
  });

  describe('Complete Conversation Flow', () => {
    const customerPhone = '5511999999999@s.whatsapp.net';
    const instanceId = 'roberta-brito-instance';

    it('should handle complete conversation from greeting to scheduling', async () => {
      // Step 1: Initial greeting
      const greetingPayload = {
        event: 'messages.upsert',
        instance: instanceId,
        data: {
          key: { remoteJid: customerPhone, fromMe: false, id: 'msg-1' },
          pushName: 'Maria Silva',
          status: 'DELIVERY_ACK',
          message: { conversation: 'Olá, bom dia!' },
          messageType: 'conversation',
          messageTimestamp: Math.floor(Date.now() / 1000),
          instanceId,
        },
        destination: 'webhook',
        date_time: new Date().toISOString(),
        sender: 'whatsapp-api',
        server_url: 'http://localhost:3000',
        apikey: 'test-instance-hash',
      };

      let response = await request(app.getHttpServer())
        .post('/webhook/whatsapp-api')
        .send(greetingPayload);

      expect(response.status).toBe(200);
      expect(response.body).toContain('Maria Silva');
      expect(response.body).toContain('Roberta');

      // Step 2: Service selection
      const servicePayload = {
        event: 'messages.upsert',
        instance: instanceId,
        data: {
          key: { remoteJid: customerPhone, fromMe: false, id: 'msg-2' },
          pushName: 'Maria Silva',
          status: 'DELIVERY_ACK',
          message: { conversation: 'Gostaria de fazer o corte feminino' },
          messageType: 'conversation',
          messageTimestamp: Math.floor(Date.now() / 1000) + 60,
          instanceId,
        },
        destination: 'webhook',
        date_time: new Date().toISOString(),
        sender: 'whatsapp-api',
        server_url: 'http://localhost:3000',
        apikey: 'test-instance-hash',
      };

      response = await request(app.getHttpServer())
        .post('/webhook/whatsapp-api')
        .send(servicePayload);

      expect(response.status).toBe(200);
      expect(response.body).toContain('Corte Feminino');

      // Step 3: Scheduling
      const schedulePayload = {
        event: 'messages.upsert',
        instance: instanceId,
        data: {
          key: { remoteJid: customerPhone, fromMe: false, id: 'msg-3' },
          pushName: 'Maria Silva',
          status: 'DELIVERY_ACK',
          message: { conversation: 'Quero agendar para amanhã às 14h' },
          messageType: 'conversation',
          messageTimestamp: Math.floor(Date.now() / 1000) + 120,
          instanceId,
        },
        destination: 'webhook',
        date_time: new Date().toISOString(),
        sender: 'whatsapp-api',
        server_url: 'http://localhost:3000',
        apikey: 'test-instance-hash',
      };

      response = await request(app.getHttpServer())
        .post('/webhook/whatsapp-api')
        .send(schedulePayload);

      expect(response.status).toBe(200);
      // Should either confirm appointment or ask for missing information
      expect(response.body).toBeDefined();
    });
  });
});
