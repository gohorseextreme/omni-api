import { Injectable, Logger } from '@nestjs/common';
import { OpenAISDKService } from '@modules/integrations/openai/openai-sdk.service';
import { KnowledgeBaseService, SalonService, ServiceKey } from './knowledge-base.service';

export type IntentType =
  | 'greeting'
  | 'faq_price'
  | 'choose_service'
  | 'ask_availability'
  | 'schedule'
  | 'off_topic'
  | 'fallback';

export interface IntentResult {
  intent: IntentType;
  serviceKey?: ServiceKey;
  date?: string;
  time?: string;
  confidence: number;
}

@Injectable()
export class IntentService {
  private readonly logger = new Logger(IntentService.name);

  constructor(
    private readonly openai: OpenAISDKService,
    private readonly kb: KnowledgeBaseService,
  ) {}

  private simpleHeuristics(text: string): Partial<IntentResult> | null {
    const t = text.toLowerCase();
    const service: SalonService | undefined = this.kb.getServiceByName(t);
    const dateMatch = t.match(/\b(\d{1,2}\/\d{1,2}(?:\/\d{4})?)\b/);
    const timeMatch = t.match(/\b(\d{1,2}:\d{2})\b/);

    if (/(preço|quanto|valor|custa|tabela)/.test(t) && service) {
      return { intent: 'faq_price', serviceKey: service.key, confidence: 0.8 };
    }
    if (/(agendar|marcar|agenda|reservar)/.test(t)) {
      return {
        intent: 'schedule',
        serviceKey: service?.key,
        date: dateMatch?.[1],
        time: timeMatch?.[1],
        confidence: 0.7,
      };
    }
    if (/(horário|disponibilidade|tem horário|quando posso)/.test(t)) {
      return { intent: 'ask_availability', serviceKey: service?.key, confidence: 0.6 };
    }
    if (service) {
      return { intent: 'choose_service', serviceKey: service.key, confidence: 0.6 };
    }
    if (/(oi|olá|bom dia|boa tarde|boa noite)/.test(t)) {
      return { intent: 'greeting', confidence: 0.5 };
    }
    return null;
  }

  async classify(userText: string): Promise<IntentResult> {
    const heuristic = this.simpleHeuristics(userText);
    if (heuristic && typeof heuristic.confidence === 'number' && heuristic.confidence >= 0.7) {
      return heuristic as IntentResult;
    }

    const sys = `Você classifica a intenção de um cliente do salão Roberta Brito.
Responda um JSON com as chaves: intent, serviceKey, date, time, confidence (0..1).
intents válidas: greeting, faq_price, choose_service, ask_availability, schedule, off_topic, fallback.
serviceKey deve ser uma destas: luzes, progressiva, corte, escova, selante, botox, design_sobrancelhas, micropig_sobrancelhas, micropig_labial, limpeza_pele, tratamento_estrias.
date no formato DD/MM ou DD/MM/AAAA. time no formato HH:MM.`;
    const user = `Texto do cliente: "${userText}"`;

    const reply = await this.openai.generateChat({
      messages: [
        { role: 'system', content: sys },
        { role: 'user', content: user },
      ],
      model: 'gpt-4o-mini',
      temperature: 0.1,
      maxTokens: 200,
    });

    let parsed: Omit<IntentResult, 'serviceKey'> & { serviceKey?: string } | null = null;
    try {
      parsed = JSON.parse(reply) as IntentResult;
    } catch {
      // fallback com modelo avançado
      const reply2 = await this.openai.generateChat({
        messages: [
          { role: 'system', content: sys },
          { role: 'user', content: user },
        ],
        model: 'gpt-4o',
        temperature: 0.1,
        maxTokens: 200,
      });
      try {
        parsed = JSON.parse(reply2) as Omit<IntentResult, 'serviceKey'> & { serviceKey?: string };
      } catch (err) {
        this.logger.warn(`Falha ao parsear intenção: ${String(err)} | reply=${reply2}`);
      }
    }

    if (!parsed) {
      return { intent: 'fallback', confidence: 0.0 };
    }
    if (!parsed.intent) parsed.intent = 'fallback';
    let sk: ServiceKey | undefined = undefined;
    if (parsed.serviceKey && this.kb.getServiceByKey(parsed.serviceKey as ServiceKey)) {
      sk = parsed.serviceKey as ServiceKey;
    }
    const result: IntentResult = {
      intent: parsed.intent as IntentType,
      serviceKey: sk,
      date: parsed.date,
      time: parsed.time,
      confidence: parsed.confidence ?? 0,
    };
    return result;
  }
}


