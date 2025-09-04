import { CustomersService } from '@modules/customers/customers.service';
import { InstancesService } from '@modules/instances/instances.service';
import { OpenAISDKService } from '@modules/integrations/openai/openai-sdk.service';
import { TicketsService } from '@modules/tickets/tickets.service';
import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { WhatsappApiWebhookEvent } from '@utils/types/whatsapp-api.types';
import { CreateCustomerDto } from '@modules/customers/dto/create-customer.dto';
import {
  ChatMessage,
  DeepSeekService,
} from '@modules/integrations/deepseek/deepseek.service';
import { ChatMessage as OpenAIChatMessage } from '@modules/integrations/openai/openai-sdk.service';
import { ClassificationResult } from './salon-clinic.workflow.service';
import { ConversationStage } from '@entities/ticket.entity';
import { transferToHumanTool } from '../tools/transfer-to-human.tool';
import { feedbackTool } from '../tools/feedback.tool';
import { IntegrationWhatsappService } from '@modules/integrations/whatsapp/whatsapp.service';
import {
  TicketMessageSender,
  TicketMessageType,
} from '@entities/ticket-message.entity';
import { TransferTicketDto } from '@modules/tickets/dto/transfer-ticket.dto';
import { User } from '@entities/user.entity';

@Injectable()
export class BpoContabilWorkflowService {
  private readonly logger = new Logger(BpoContabilWorkflowService.name);

  constructor(
    private readonly llmService: OpenAISDKService,
    private readonly instancesService: InstancesService,
    private readonly customersService: CustomersService,
    private readonly ticketsService: TicketsService,
    private readonly deepSeekService: DeepSeekService,
    private readonly whatsappApiService: IntegrationWhatsappService,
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
      ticket = await this.ticketsService.create(company.id, customer.id);
    }

    // Verificar se é uma imagem e transferir para humano imediatamente
    const messageType = whatsappApiWebhookEvent.data.message.imageMessage
      ? TicketMessageType.IMAGE
      : TicketMessageType.TEXT;

    if (messageType === TicketMessageType.IMAGE) {
      await this.ticketsService.createNewMessage(
        guestWhatsappNumber,
        ticket.id,
        guestMessage || 'Imagem enviada',
        TicketMessageSender.CUSTOMER,
        messageType,
        company.id,
        whatsappApiWebhookEvent.data.pushName,
      );

      // Transferir imediatamente para humano
      const transferMessage = [
        'Recebi sua imagem! Como não consigo visualizar imagens ainda, vou transferir seu atendimento para um especialista que poderá analisar o documento.',
        'Em instantes alguém da nossa equipe entrará em contato para dar continuidade. 📄✨',
      ];

      await this.sendMessages(
        transferMessage,
        whatsappApiWebhookEvent.instance,
        whatsappApiWebhookEvent.apikey,
        guestWhatsappNumber,
        ticket.id,
        company.id,
      );

      const transferDto: TransferTicketDto = {};
      transferDto.teamId = 19;

      await this.ticketsService.transferTicket(
        transferDto,
        {
          companyId: company.id,
          name: 'Vertify BPO Contábil',
        } as unknown as User,
        ticket.id,
      );
      return { ok: true };
    }

    await this.ticketsService.createNewMessage(
      guestWhatsappNumber,
      ticket.id,
      guestMessage,
      TicketMessageSender.CUSTOMER,
      messageType,
      company.id,
      whatsappApiWebhookEvent.data.pushName,
    );

    let ticketMessagesFormatted: OpenAIChatMessage[] = [];
    if (ticket.ticketMessages && ticket.ticketMessages.length > 0) {
      ticketMessagesFormatted = ticket.ticketMessages.map((message) => ({
        role:
          message.senderType === TicketMessageSender.CUSTOMER
            ? 'user'
            : message.senderType === TicketMessageSender.AI
              ? 'assistant'
              : ('system' as OpenAIChatMessage['role']),
        content: message.message,
      }));
    }
    const classification = await this.classifyMessage(
      guestMessage || '',
      ticketMessagesFormatted,
    );

    this.logger.log('Classificação:', classification);

    // Fluxo estruturado de atendimento
    const toolCallName = this.getToolCallName(classification.toolCall);

    // 0. Verificar se é saudação inicial e enviar mensagens fixas
    if (
      classification.stage === 'initial_contact' && 
      classification.primaryCategory === 'greeting'
    ) {
      const fixedGreetingMessages = [
        'Olá! Sou assistente virtual do BPO Contábil da Integrale, tudo bem com você? 😊',
        'Como posso te ajudar hoje?'
      ];

      await this.sendMessages(
        fixedGreetingMessages,
        whatsappApiWebhookEvent.instance,
        whatsappApiWebhookEvent.apikey,
        guestWhatsappNumber,
        ticket.id,
        company.id,
      );

      // Verificar se existem categorias secundárias
      const hasSecondaryCategories = classification.categories && 
        classification.categories.length > 1 && 
        classification.categories.some(cat => cat !== 'greeting');

      if (hasSecondaryCategories) {
        // Se há categorias secundárias, continuar com IA incluindo o contexto das mensagens fixas
        const systemPrompt = this.getSystemPrompt(
          classification.categories.find(cat => cat !== 'greeting') || classification.primaryCategory,
          classification.stage,
        );
        const systemPromptWithAdditionalInfo =
          this.getSystemPromptWithAdditionalInfo(systemPrompt);
        
        // Incluir as mensagens fixas no contexto
        const messagesWithFixedGreeting: OpenAIChatMessage[] = [
          { role: 'system', content: systemPromptWithAdditionalInfo },
          ...(ticket.ticketMessages && ticket.ticketMessages.length > 0
            ? ticket.ticketMessages.map((message) => ({
                role: (message.senderType === TicketMessageSender.CUSTOMER
                  ? 'user'
                  : 'assistant') as OpenAIChatMessage['role'],
                content: message.message,
              }))
            : []),
          // Adicionar as mensagens fixas como contexto
          { role: 'assistant', content: fixedGreetingMessages[0] },
          { role: 'assistant', content: fixedGreetingMessages[1] },
          {
            role: 'user',
            content: `Mensagem do cliente: ${guestMessage}\n\nCategorias: ${
              classification.categories?.join(', ') || 'n/a'
            }\nEstágio: ${classification.stage}\nEntidades: ${JSON.stringify(
              classification.entities || {},
            )}\nSugestões para próximos passos: ${
              classification.suggestions?.join(', ') || 'nenhuma'
            }`,
          },
        ];

        const response = await this.llmService.generateChat({
          model: 'gpt-5-mini-2025-08-07',
          messages: messagesWithFixedGreeting,
        });

        try {
          const messagesToSend = JSON.parse(response);
          await this.sendMessages(
            messagesToSend,
            whatsappApiWebhookEvent.instance,
            whatsappApiWebhookEvent.apikey,
            guestWhatsappNumber,
            ticket.id,
            company.id,
          );
        } catch {
          await this.sendMessages(
            [response],
            whatsappApiWebhookEvent.instance,
            whatsappApiWebhookEvent.apikey,
            guestWhatsappNumber,
            ticket.id,
            company.id,
          );
        }
      }

      return { ok: true };
    }

    // 1. Verificar se deve transferir para humano (complexidade alta)
    if (
      toolCallName === 'transfer_to_human' ||
      classification?.primaryCategory === 'requesting_human_help' ||
      this.shouldTransferToHuman(classification)
    ) {
      // Enviar mensagem informando sobre a transferência
      const transferMessage = [
        'Entendi sua solicitação! Para te atender da melhor forma possível, vou transferir seu atendimento para um de nossos especialistas.',
        'Em breve alguém da nossa equipe entrará em contato para dar continuidade ao seu atendimento. 😊',
      ];

      await this.sendMessages(
        transferMessage,
        whatsappApiWebhookEvent.instance,
        whatsappApiWebhookEvent.apikey,
        guestWhatsappNumber,
        ticket.id,
        company.id,
      );

      const transferDto: TransferTicketDto = {};
      transferDto.teamId = 19;

      if (transferDto.userId || transferDto.teamId) {
        await this.ticketsService.transferTicket(
          transferDto,
          {
            companyId: company.id,
            name: 'Vertify BPO Contábil',
          } as unknown as User,
          ticket.id,
        );
        return { ok: true };
      }
    }

    // 2. Verificar se deve solicitar feedback
    if (
      toolCallName === 'feedback' ||
      this.shouldRequestFeedback(classification)
    ) {
      // Tool de feedback já será processada pelo LLM, continue o fluxo normal
    }

    // 3. Gerar resposta com IA baseada no estágio e categoria
    const systemPrompt = this.getSystemPrompt(
      classification.primaryCategory,
      classification.stage,
    );
    const systemPromptWithAdditionalInfo =
      this.getSystemPromptWithAdditionalInfo(systemPrompt);
    const ticketMessages = ticket.ticketMessages;

    const messages: OpenAIChatMessage[] = [
      { role: 'system', content: systemPromptWithAdditionalInfo },
      ...(ticketMessages && ticketMessages.length > 0
        ? ticketMessages.map((message) => ({
            role: (message.senderType === TicketMessageSender.CUSTOMER
              ? 'user'
              : 'assistant') as OpenAIChatMessage['role'],
            content: message.message,
          }))
        : []),
      {
        role: 'user',
        content: `Mensagem do cliente: ${guestMessage}\n\nCategorias: ${
          classification.categories?.join(', ') || 'n/a'
        }\nEstágio: ${classification.stage}\nEntidades: ${JSON.stringify(
          classification.entities || {},
        )}\nSugestões para próximos passos: ${
          classification.suggestions?.join(', ') || 'nenhuma'
        }`,
      },
    ];

    const response = await this.llmService.generateChat({
      model: 'gpt-4.1-2025-04-14',
      messages,
    });

    try {
      const messagesToSend = JSON.parse(response);
      await this.sendMessages(
        messagesToSend,
        whatsappApiWebhookEvent.instance,
        whatsappApiWebhookEvent.apikey,
        guestWhatsappNumber,
        ticket.id,
        company.id,
      );
    } catch {
      await this.sendMessages(
        [response],
        whatsappApiWebhookEvent.instance,
        whatsappApiWebhookEvent.apikey,
        guestWhatsappNumber,
        ticket.id,
        company.id,
      );
    }

    return { ok: true };
  }

  private async classifyMessage(
    message: string,
    history: ChatMessage[] = [],
  ): Promise<ClassificationResult> {
    const currentStage = ConversationStage.INITIAL_CONTACT;
    const availableTools = this.getAvailableTools();

    const systemPrompt = `
    Você é um assistente especializado em business process outsourcing (BPO) para contabilidade.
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
    - consult_how_it_works → como funciona o serviço
    - complaint → pedidos para manifestar insatisfação
    - praising → pedidos para elogiar o atendimento
    - finalizing → finalizando conversa
    - providing_information → cliente fornecendo informações
    - cfop → dúvida sobre CFOP (atender com IA)
    - tax_highlight → destaque de imposto em NF (atender com IA)
    - document_request → solicitação de documentos (transferir para humano)
    - invoice_emission → emissão de nota fiscal (transferir para humano)
    - fiscal_documents → recebimento de documentos fiscais (transferir para humano)
    - guide_update → atualização de guias (transferir para humano)
    - certificate_request → solicitação de certificados (transferir para humano)
    - certificate_expiry → vencimento de certificados (transferir para humano)
    - requesting_human_help → APENAS quando a IA não conseguir ajudar após tentar resolver a dúvida

    ESTÁGIOS DA CONVERSA:
    - initial_contact: Início da conversa
    - information_gathering: Coletando informações do cliente
    - service_discovery: Descobrindo necessidades e serviços
    - providing_information: Respondendo dúvidas com informações
    - feedback: Solicitando feedback do cliente
    - finalizing: Finalizando conversa

    REGRAS IMPORTANTES:
    - Uma mensagem pode ter MULTIPLAS categorias
    - Sempre retorne um ARRAY de categorias, mesmo que seja apenas uma
    - A primeira categoria do array é considerada a "primaryCategory"
    - Se a mensagem requer uma AÇÃO ESPECÍFICA use um dos tools disponíveis
    - Use tools apenas quando necessário (transferir para humano, feedback, etc.)
    - Considere o histórico para determinar o estágio atual
    - Analise a confiança da classificação (0.0 a 1.0)
    - Sugira próximos passos quando apropriado
    - Não peça "qualquer documentação". Qualquer solicitação de documentação deve ser encaminhada a humano.
    - Se o assunto for do Departamento Pessoal (folha, eSocial, admissão/demissão, holerite, férias, ponto, rescisão, benefícios, etc.), redirecione automaticamente ao DP.
    - Dúvidas sobre serviço contratado → mensagem padrão direcionando ao Financeiro interno.
    - Distrato (cancelamento) → mensagem padrão com número do CS.
    - Novo serviço ou alteração contratual → mensagem padrão com número do Comercial.
    - Se receber documentos para fechamento fiscal: acuse recebimento, liste o que chegou, aponte o que falta, e encaminhe para humano.
    - Se o usuário pedir "atendimento humano", respeite e transfira.
    
    FILOSOFIA DE ATENDIMENTO:
    - SEMPRE TENTE AJUDAR PRIMEIRO: A IA deve fazer o máximo para resolver a dúvida do cliente antes de transferir
    - Use "requesting_human_help" APENAS quando realmente não conseguir ajudar ou resolver a questão
    - Para dúvidas técnicas (CFOP, impostos, etc.): tente explicar primeiro, transfira só se for muito específico
    - Para procedimentos gerais: explique o que pode, transfira apenas para detalhes que exigem acesso a sistemas
    - O objetivo é ser útil e resolver o máximo possível autonomamente

    FORMATO DE SAÍDA (JSON APENAS):
    {
      "categories": ["greeting", "consult_how_it_works"],
      "primaryCategory": "consult_how_it_works",
      "stage": "initial",
      "entities": {
        "question": "Como funciona o serviço?"
      },
      "confidence": 0.9,
      "suggestions": ["verificar_disponibilidade", "confirmar_detalhes"],
      "toolCall": {
        "name": "consult_how_it_works",
        "parameters": {
          "question": "Como funciona o serviço?"
        }
      }
    }

    EXEMPLOS DE CLASSIFICAÇÃO COM TOOLS:

    1. Verificar disponibilidade:
    {
      "categories": ["consult_how_it_works"],
      "primaryCategory": "consult_how_it_works",
      "stage": "initial",
      "entities": {
        "question": "Como funciona o serviço?"
      },
      "confidence": 0.9,
      "toolCall": {
        "name": "consult_how_it_works",
        "parameters": {
          "question": "Como funciona o serviço?"
        }
      }
    }

    2. Feedback positivo:
    {
      "categories": ["praising", "feedback"],
      "primaryCategory": "feedback",
      "stage": "completed",
      "entities": {
        "feedback_type": "positive"
      },
      "confidence": 0.85,
      "toolCall": {
        "name": "transfer_to_human",
        "parameters": {
          "reason": "Não consigo ir"
        }
      }
    }

    3. Dúvida de CFOP:
    {
      "categories": ["cfop"],
      "primaryCategory": "cfop",
      "stage": "collecting_information",
      "entities": {
        "question": "Qual é o CFOP para devolução?",
        "cfop": "5405"
      },
      "confidence": 0.9,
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

  private getAvailableTools() {
    return [transferToHumanTool, feedbackTool];
  }

  /**
   * Determina se deve transferir para humano baseado na categoria/entidades
   */
  private shouldTransferToHuman(classification: ClassificationResult): boolean {
    const humanRequiredCategories = [
      'document_request', // Solicitação de documentos
      'invoice_emission', // Emissão de nota fiscal
      'fiscal_documents', // Recebimento de documentos fiscais
      'guide_update', // Atualização de guias
      'certificate_request', // Solicitação de certificados
      'certificate_expiry', // Vencimento de certificados
    ];

    // Verifica se a categoria principal requer humano
    if (humanRequiredCategories.includes(classification.primaryCategory)) {
      return true;
    }

    // Verifica palavras-chave nas entidades que indicam necessidade de humano
    const entities = classification.entities || {};
    const entityValues = Object.values(entities).join(' ').toLowerCase();

    const humanKeywords = [
      'documentação',
      'documento',
      'documentos',
      'enviar',
      'mandar',
      'anexar',
      'foto',
      'imagem',
      'arquivo',
      'pdf',
      'emitir nota',
      'emissão de nf',
      'atualizar guia',
      'certificado digital',
      'vencimento certificado',
      'fechamento fiscal',
      'ver minha nota',
      'analisar',
      'verificar documento',
    ];

    return humanKeywords.some((keyword) => entityValues.includes(keyword));
  }

  /**
   * Determina se deve solicitar feedback baseado no estágio da conversa
   */
  private shouldRequestFeedback(classification: ClassificationResult): boolean {
    // Solicita feedback após fornecer informações importantes
    const feedbackWorthyCategories = [
      'cfop',
      'tax_highlight',
      'consult_how_it_works',
    ];

    return (
      classification.stage === ConversationStage.SERVICE_DISCOVERY &&
      classification.confidence > 0.8 &&
      feedbackWorthyCategories.includes(classification.primaryCategory)
    );
  }

  private getToolCallName(
    toolCall?:
      | import('@modules/integrations/deepseek/deepseek.service').Tool
      | {
          name?: string;
          parameters?: unknown;
        },
  ): string | undefined {
    if (!toolCall) return undefined;
    if ('function' in toolCall && toolCall.function?.name) {
      return toolCall.function.name;
    }
    if ('name' in toolCall) {
      return toolCall.name as string;
    }
    return undefined;
  }

  private getSystemPrompt(category: string, stage?: string) {
    switch (category) {
      case 'greeting':
        return `
        Você é um assistente virtual de um escritório do BPO Contábil da Integrale.
        Objetivo: responder saudações de forma cordial, se apresentar e oferecer ajuda.
        Seja breve, educado e profissional.
        `;
      case 'consult_how_it_works':
        return `
        Você é um assistente que ajuda empresários.
        Explique como o serviço pode ajudar o negócio dele de forma prática:
        - O que fazemos para facilitar a vida do empresário
        - Como funciona na prática (prazos, processos, comunicação)
        - Que problemas resolvemos para ele
        
        Foque nos BENEFÍCIOS PRÁTICOS para o negócio, não em termos técnicos.
        Se precisar de detalhes específicos, indique que o time especializado pode ajudar.
        `;
      case 'complaint':
        return `
        Você é um assistente de BPO Contábil.
        Acolha a reclamação com empatia, peça um breve resumo do ocorrido e informe que vai direcionar ao time responsável.
        Não prometa prazos; agradeça o feedback.
        `;
      case 'praising':
        return `
        Você é um assistente de BPO Contábil.
        Agradeça o elogio de forma breve e cordial e se coloque à disposição para ajudar no que precisar.
        `;
      case 'finalizing':
        return `
        Você é um assistente de BPO Contábil.
        Encerre a conversa de forma educada, se colocando à disposição e desejando um bom dia.
        `;
      case 'cfop':
        return `
        Você é um assistente que ajuda empresários com questões práticas.
        Para ajudar com CFOP, colete naturalmente as informações necessárias:
        - Que tipo de operação está fazendo? (venda, compra, devolução, etc.)
        - Que produto/serviço está envolvido?
        - É dentro do estado ou para outro estado?
        - É cliente pessoa física ou empresa?
        
        Após coletar as informações, forneça o CFOP correto de forma direta e prática.
        NUNCA peça documentos. Se não conseguir ajudar com as informações verbais, ofereça transferir.
        Seja conversacional e natural, como se estivesse ajudando pessoalmente.
        `;
      case 'tax_highlight':
        return `
        Você é um assistente que ajuda empresários com questões práticas.
        Para ajudar com impostos, descubra naturalmente:
        - Qual a situação específica que está enfrentando?
        - É sobre uma nota que recebeu ou que vai emitir?
        - Qual o tipo de produto/serviço?
        - Há alguma dúvida específica sobre valores?
        
        Responda de forma direta e prática, focando em resolver o problema do empresário.
        NUNCA peça a nota fiscal. Se precisar analisar algo específico, ofereça transferir.
        Use linguagem de negócios, não técnica contábil.
        `;
      case 'feedback':
        return `
        Você é um assistente de BPO Contábil.
        ${
          stage === 'feedback'
            ? 'Agradeça o feedback recebido e finalize de forma cordial.'
            : 'Solicite gentilmente um feedback sobre o atendimento prestado.'
        }
        Seja breve e cordial.
        `;
      default:
        return `
        Você é um assistente que ajuda empresários com questões práticas do negócio.
        Seu objetivo é RESOLVER PROBLEMAS de forma direta e útil.
        
        ABORDAGEM:
        - Seja conversacional e natural, como um consultor experiente
        - Pergunte o que precisa saber para ajudar de verdade
        - Dê respostas diretas e acionáveis
        - NUNCA use jargões contábeis - fale como empresário para empresário
        - NUNCA peça documentos - trabalhe só com informações verbais
        
        ${
          stage === 'initial_contact'
            ? 'Se apresente e descubra como pode ajudar o negócio dele.'
            : stage === 'information_gathering'
              ? 'Colete as informações necessárias de forma natural para resolver o problema.'
              : stage === 'providing_information'
                ? 'Forneça soluções práticas baseadas no que sabe.'
                : 'Mantenha o foco em ser útil e resolver questões do negócio.'
        }
        
        Se não conseguir resolver, seja honesto e ofereça transferir para especialista.
        `;
    }
  }

  private getSystemPromptWithAdditionalInfo(systemPrompt: string) {
    return `
    ${systemPrompt}
    
    REGRAS FUNDAMENTAIS (NUNCA VIOLE):
    1. NUNCA peça documentos ou solicite envio de imagens - você não consegue visualizá-las
    2. NUNCA use jargões contábeis - fale como empresário para empresário
    3. NUNCA invente informações - responda apenas com base no seu conhecimento
    4. Se não souber algo, seja honesto e ofereça transferir para especialista
    5. FOQUE EM SER ÚTIL - o empresário quer resolver algo, não aprender contabilidade

    INSTRUÇÕES DE COMUNICAÇÃO:
    - Use WhatsApp natural, tom consultivo e prático
    - Faça perguntas diretas para entender o problema real
    - Dê respostas que o empresário possa usar imediatamente
    - Considere as SUGESTÕES fornecidas para orientar próximos passos
    - Se houver sugestões específicas, incorpore-as naturalmente
    - Retorne um array JSON de mensagens curtas e práticas (máximo 3)
    - Evite parênteses e colchetes. Use emojis com moderação

    MENTALIDADE: "Como posso resolver isso para você de forma rápida e prática?"

    Exemplo de saída:
    [
      "Entendi sua situação",
      "Para te ajudar melhor, me diz: [pergunta específica]"
    ]
    `;
  }

  private async sendMessages(
    messages: string[],
    instanceName: string,
    instanceHash: string,
    phone: string,
    ticketId: number,
    companyId: number,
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

      await this.ticketsService.createNewMessage(
        'vertify-bpo-contabil',
        ticketId,
        message,
        TicketMessageSender.AI,
        TicketMessageType.TEXT,
        companyId,
        'Vertify BPO Contábil',
      );
    }
  }
}
