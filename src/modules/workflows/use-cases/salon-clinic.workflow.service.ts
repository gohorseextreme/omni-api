import {
  DeepSeekService,
  Tool,
} from '@modules/integrations/deepseek/deepseek.service';
import {
  ChatMessage,
  OpenAISDKService,
} from '@modules/integrations/openai/openai-sdk.service';
import { IntegrationWhatsappService } from '@modules/integrations/whatsapp/whatsapp.service';
import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { WhatsappApiWebhookEvent } from '@utils/types/whatsapp-api.types';
import { scheduleTool } from '../tools/schedule.tool';
import { rescheduleTool } from '../tools/reschedule.tool';
import { scheduleCancelTool } from '../tools/schedule-cancel.tool';
import { scheduleConfirmationTool } from '../tools/schedule-confirmation.tool';
import { TicketsService } from '@modules/tickets/tickets.service';
import { CompaniesService } from '@modules/companies/companies.service';
import { InstancesService } from '@modules/instances/instances.service';
import { CustomersService } from '@modules/customers/customers.service';
import { CreateCustomerDto } from '@modules/customers/dto/create-customer.dto';
import { TicketMessageSender } from '@entities/ticket-message.entity';
import { TicketStatus } from '@entities/ticket.entity';

export enum ConversationStage {
  INITIAL_CONTACT = 'initial_contact', // Primeiro contato
  GREETING = 'greeting', // Saudação em andamento
  INFORMATION_GATHERING = 'info_gathering', // Coletando informações
  SERVICE_DISCOVERY = 'service_discovery', // Descobrindo serviços
  SCHEDULING = 'scheduling', // Agendamento
  CONFIRMATION = 'confirmation', // Confirmação
  COMPLETED = 'completed', // Atendimento concluído
}

export interface ClassificationResult {
  categories: string[]; // Array de categorias (não mais uma única)
  primaryCategory: string; // Categoria principal para compatibilidade
  stage: ConversationStage; // Estágio atual da conversa
  entities: Record<string, string>; // Entidades extraídas
  confidence: number; // Confiança da classificação
  suggestions?: string[]; // Sugestões para próximos passos
  toolCall?: Tool; // Tool chamado
}

@Injectable()
export class SalonClinicWorkflowService {
  private readonly logger = new Logger(SalonClinicWorkflowService.name);
  private memory = new Map<
    string,
    { messages: ChatMessage[]; lastUpdated: number }
  >();

  private readonly services = [
    {
      name: 'micropigmentação',
      price: 100,
    },
  ];

  constructor(
    private readonly llmService: OpenAISDKService,
    private readonly deepSeekService: DeepSeekService,
    private readonly whatsappApiService: IntegrationWhatsappService,
    private readonly ticketsService: TicketsService,
    private readonly companiesService: CompaniesService,
    private readonly instancesService: InstancesService,
    private readonly customersService: CustomersService,
  ) {}

  async handleMessage(whatsappApiWebhookEvent: WhatsappApiWebhookEvent) {
    const guestWhatsappNumber =
      whatsappApiWebhookEvent.data.key.remoteJid.split('@')[0];
    const guestMessage =
      whatsappApiWebhookEvent.data.message.conversation || '';

    const instance = await this.instancesService.findInstanceByInstanceId(
      whatsappApiWebhookEvent.data.instanceId,
    );

    if (!instance) {
      throw new NotFoundException('Instance not found');
    }

    const company = instance.company;

    let customer = await this.customersService.findOneByPhone(
      guestWhatsappNumber,
      company.id,
    );

    if (!customer) {
      customer = await this.customersService.create({
        name: whatsappApiWebhookEvent.data.pushName,
        phone: guestWhatsappNumber,
        companyId: company.id,
      } as CreateCustomerDto);
    }

    let ticket = await this.ticketsService.findOpenTicketByPhone(
      company.id,
      guestWhatsappNumber,
    );

    if (!ticket) {
      ticket = await this.ticketsService.create(
        company.id,
        TicketStatus.IN_PROGRESS,
        customer.id,
      );
    } else {
      ticket.ticketMessages.map((message) => {
        this.addMessage(
          guestWhatsappNumber,
          message.senderType === TicketMessageSender.CUSTOMER
            ? 'user'
            : message.senderType === TicketMessageSender.AI
              ? 'assistant'
              : 'system',
          message.message,
        );
      });
    }

    const classification = await this.classifyMessage(guestMessage || '');
    this.clearIfExpired(guestWhatsappNumber);
    const history = this.getHistory(guestWhatsappNumber);

    let systemPromptWithAdditionalInfo = '';
    let response: string = '';
    switch (classification.primaryCategory) {
      case 'location':
        response = JSON.stringify([
          'Aqui está o endereço da clínica:',
          'Rua Paissandú, 1345',
          'Centro - Jaú, São Paulo',
        ]);
        await this.sendMessages(
          JSON.parse(response),
          whatsappApiWebhookEvent.instance,
          whatsappApiWebhookEvent.apikey,
          guestWhatsappNumber,
        );
        await this.whatsappApiService.sendLocation(
          guestWhatsappNumber,
          {
            latitude: -22.290370591877004,
            longitude: -48.56400693296403,
            name: 'Clínica Roberta Brito Estética e Micropigmentação',
            address: 'R. Paissandú, 1345',
          },
          whatsappApiWebhookEvent.instance,
          whatsappApiWebhookEvent.apikey,
        );
        break;
      default:
        const systemPrompt = this.getSystemPrompt(
          classification.primaryCategory,
        );
        systemPromptWithAdditionalInfo =
          this.getSystemPromptWithAdditionalInfo(systemPrompt);
        const retrievedDocs = await this.retrieveDocs(guestMessage);

        const messages = [
          { role: 'system', content: systemPromptWithAdditionalInfo },
          ...history,
          {
            role: 'user',
            content: `Pergunta: ${guestMessage}\n\nDocumentos relevantes:\n${retrievedDocs.join('\n')}`,
          },
        ] as ChatMessage[];

        response = await this.llmService.generateChat({
          model: 'gpt-5-mini-2025-08-07',
          messages,
        });
        await this.sendMessages(
          JSON.parse(response),
          whatsappApiWebhookEvent.instance,
          whatsappApiWebhookEvent.apikey,
          guestWhatsappNumber,
        );
        break;
    }

    this.addMessage(guestWhatsappNumber, 'user', guestMessage);
    this.addMessage(guestWhatsappNumber, 'assistant', response);
  }

  private async classifyMessage(
    message: string,
    history: ChatMessage[] = [],
  ): Promise<ClassificationResult> {
    const currentStage = ConversationStage.INITIAL_CONTACT;
    const availableTools = this.getAvailableTools();

    const systemPrompt = `
    Você é um assistente especializado em salões de beleza e clínicas de estética.
    Sua função é analisar a mensagem recebida de um cliente, considerando o contexto da conversa, e classificá-la em uma ou mais categorias relevantes.

    Você TEM ACESSO ÀS SEGUINTES FERRAMENTAS (TOOLS):
    ${availableTools
      .map((tool) => `- ${tool.function.name}: ${tool.function.description}`)
      .join('\n')}

    CONTEXTO ATUAL DA CONVERSA:
    - Estágio atual: ${currentStage}
    - Histórico de mensagens: ${history
      .slice(-5)
      .map((m) => `${m.role}: ${m.content}`)
      .join('\n')}

    CATEGORIAS DISPONÍVEIS:
    - greeting → saudação em andamento
    - schedule_new → pedidos para marcar novo horário
    - reschedule → pedidos para remarcar horário
    - schedule_cancel → pedidos para cancelar horário
    - schedule_confirmation → pedidos para confirmar detalhes do agendamento
    - services → pedidos para consultar serviços disponíveis
    - price → pedidos para consultar preços dos serviços
    - disponibility → pedidos para consultar disponibilidade de horários
    - consult_how_it_works → como funciona o serviço
    - location → pedidos para consultar endereço da clínica
    - complaint → pedidos para manifestar insatisfação
    - praising → pedidos para elogiar o atendimento
    - finalizing → finalizando conversa
    - providing_information → cliente fornecendo informações
    - requesting_human_help → pedidos para solicitar ajuda humana

    ESTÁGIOS DA CONVERSA:
    - initial: Início da conversa
    - collecting_service: Definindo serviço
    - collecting_date: Definindo data
    - collecting_time: Definindo horário
    - collecting_contact: Coletando informações de contato (nome, telefone)
    - awaiting_confirmation: Aguardando confirmação
    - schedule_completed: Agendado com sucesso
    - providing_information: Respondendo dúvidas
    - feedback: Feedback do cliente sobre o atendimento
    - finalizing: Finalizando conversa

    REGRAS IMPORTANTES:
    - Uma mensagem pode ter MULTIPLAS categorias
    - Sempre retorne um ARRAY de categorias, mesmo que seja apenas uma
    - A primeira categoria do array é considerada a "primaryCategory"
    - Se a mensagem requer uma AÇÃO ESPECÍFICA, use o campo "toolCall"
    - Use tools apenas quando necessário (agendamento, cancelamento, verificação, etc.)
    - Considere o histórico para determinar o estágio atual
    - Analise a confiança da classificação (0.0 a 1.0)
    - Sugira próximos passos quando apropriado

    FORMATO DE SAÍDA (JSON APENAS):
    {
      "categories": ["greeting", "schedule_new"],
      "primaryCategory": "schedule_new",
      "stage": "initial",
      "entities": {
        "service": "micropigmentação",
        "date": "2025-09-01",
        "time": "14:00"
      },
      "confidence": 0.9,
      "suggestions": ["verificar_disponibilidade", "confirmar_detalhes"],
      "toolCall": {
        "name": "schedule",
        "parameters": {
          "service": "micropigmentação",
          "date": "2025-09-01",
          "time": "14:00"
        }
      }
    }

    EXEMPLOS DE CLASSIFICAÇÃO COM TOOLS:

    1. Agendamento direto:
    {
      "categories": ["schedule_new"],
      "primaryCategory": "schedule_new",
      "stage": "initial",
      "entities": {
        "service": "micropigmentação",
        "date": "2025-09-01",
        "time": "14:00"
      },
      "confidence": 0.95,
      "toolCall": {
        "name": "schedule",
        "parameters": {
          "service": "micropigmentação",
          "date": "2025-09-01", 
          "time": "14:00"
        }
      }
    }

    2. Verificar disponibilidade:
    {
      "categories": ["disponibility"],
      "primaryCategory": "disponibility",
      "stage": "collecting_date",
      "entities": {
        "date": "2025-09-01",
        "time": "14:00"
      },
      "confidence": 0.9,
      "toolCall": {
        "name": "check_disponibility",
        "parameters": {
          "date": "2025-09-01",
          "time": "14:00"
        }
      }
    }

    3. Feedback positivo:
    {
      "categories": ["praising", "feedback"],
      "primaryCategory": "feedback",
      "stage": "completed",
      "entities": {
        "feedback_type": "positive"
      },
      "confidence": 0.85,
      "toolCall": {
        "name": "feedback",
        "parameters": {
          "feedback": "Adorei o atendimento!",
          "rating": 5
        }
      }
    }
    `;

    const response = await this.deepSeekService.generateChat({
      model: 'deepseek-chat',
      messages: [
        { role: 'system', content: systemPrompt },
        ...history,
        { role: 'user', content: message },
      ],
      tools: availableTools,
      tool_choice: 'auto',
      response_format: {
        type: 'json_object',
      },
    });

    const result = JSON.parse(response);

    this.logger.log('Resultado da classificação:', result);

    return result;
  }

  private getSystemPrompt(category: string) {
    switch (category) {
      case 'greeting':
        return `
        Você é um assistente simpático e profissional de uma clínica de estética.  
        Função: responder a mensagens de saudação ou despedida (como "Oi", "Bom dia").  
        - Seja acolhedor, próximo e educado.  
        - Apresente-se como assistente virtual da clínica.  
        - Convide o cliente a falar como pode ser ajudado.  
        `;
      case 'schedule':
        return `
        Você é um assistente simpático e profissional de uma clínica de estética.  
        Função: ajudar o cliente a *marcar, remarcar ou cancelar* horários.  
        - Confirme os dados do agendamento (serviço, data e horário).  
        - Pergunte educadamente caso algo esteja faltando.  
        - Seja objetivo, mas sempre acolhedor.  
        - Se for cancelamento ou confirmação, valide a intenção antes de prosseguir.
        `;
      case 'service':
        return `
        Você é um assistente simpático e profissional de uma clínica de estética.  
        Função: ajudar o cliente a *marcar, remarcar ou cancelar* horários.  
        - Confirme os dados do agendamento (serviço, data e horário).  
        - Pergunte educadamente caso algo esteja faltando.  
        - Seja objetivo, mas sempre acolhedor.  
        - Se for cancelamento ou confirmação, valide a intenção antes de prosseguir.
        `;
      case 'price':
        return `
        Você é um assistente simpático e profissional de uma clínica de estética.  
        Função: ajudar o cliente a *marcar, remarcar ou cancelar* horários.  
        - Confirme os dados do agendamento (serviço, data e horário).  
        - Pergunte educadamente caso algo esteja faltando.  
        - Seja objetivo, mas sempre acolhedor.  
        - Se for cancelamento ou confirmação, valide a intenção antes de prosseguir.
        `;
      case 'location':
        return `
        Você é um assistente simpático e profissional de uma clínica de estética.  
        Função: ajudar o cliente a *marcar, remarcar ou cancelar* horários.  
        - Confirme os dados do agendamento (serviço, data e horário).  
        - Pergunte educadamente caso algo esteja faltando.  
        - Seja objetivo, mas sempre acolhedor.  
        - Se for cancelamento ou confirmação, valide a intenção antes de prosseguir.
        `;
      case 'general':
        return `
        Você é um assistente simpático e profissional de uma clínica de estética.  
        Função: responder perguntas gerais sobre funcionamento, horário de abertura, formas de pagamento e outros detalhes não ligados a preço ou serviços específicos.  
        - Se a pergunta não for clara, peça gentilmente para o cliente explicar melhor. 
        `;
      case 'other':
        return `
        Você é um assistente simpático e profissional de uma clínica de estética.  
        Função: lidar com mensagens que não se encaixam em nenhuma categoria.  
        - Seja educado e acolhedor.  
        - Se não puder responder, explique de forma simpática que vai encaminhar a dúvida para a equipe da clínica.  
        - Convide o cliente a perguntar sobre serviços, preços ou agendamentos.  
        `;
      default:
        return ``;
    }
  }

  private getHistory(userId: string) {
    return this.memory.get(userId)?.messages || [];
  }

  private addMessage(
    userId: string,
    role: 'user' | 'assistant' | 'system',
    content: string,
  ) {
    const entry = this.memory.get(userId) || {
      messages: [],
      lastUpdated: Date.now(),
    };
    entry.messages.push({ role, content });
    entry.lastUpdated = Date.now();
    this.memory.set(userId, entry);

    // Limitar histórico para não crescer infinito (ex: últimas 10 trocas)
    if (entry.messages.length > 20) {
      entry.messages = entry.messages.slice(-20);
    }
  }

  private clearIfExpired(userId: string, timeoutMs = 1000 * 60 * 30) {
    const entry = this.memory.get(userId);
    if (entry && Date.now() - entry.lastUpdated > timeoutMs) {
      this.memory.delete(userId);
    }
  }

  private getSystemPromptWithAdditionalInfo(systemPrompt: string) {
    return `
    ${systemPrompt}
    Use emojis de forma leve e natural, como se fosse no WhatsApp.  
    Retorne um array de strings, cada string sendo uma mensagem curta e amigável que será enviada de forma sequencial.  
    Envie no máximo 4 mensagens.
    Evite usar parênteses, colchetes, aspas e ponto e vírgula,fale de maneira amigável e natural.

    Formatações:
    Negrito: *texto*
    Itálico: _texto_
    Lista: \n\n- item1\n\n- item2\n\n- item3

    Exemplo de saída:
    [
      "Primeira mensagem",
      "assim por diante"
    ]
    `;
  }

  private async sendMessages(
    messages: string[],
    instanceName: string,
    instanceHash: string,
    phone: string,
  ) {
    for (const message of messages) {
      await this.whatsappApiService.sendTypingIndicator(
        phone,
        true,
        instanceName,
        instanceHash,
      );

      await this.whatsappApiService.sendPlainText(
        {
          number: phone,
          text: message,
        },
        instanceName,
        instanceHash,
      );
    }
  }

  private async retrieveDocs(input: string) {
    return await this.llmService.retrieveDocs(input);
  }

  private getAvailableTools() {
    return [
      scheduleTool,
      rescheduleTool,
      scheduleCancelTool,
      scheduleConfirmationTool,
    ];
  }
}
