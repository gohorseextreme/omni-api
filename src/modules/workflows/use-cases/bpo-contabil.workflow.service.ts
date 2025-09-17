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
import { ConversationStage, TicketStatus } from '@entities/ticket.entity';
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
    try {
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

      let classification: ClassificationResult;
      try {
        classification = await this.classifyMessage(
          guestMessage || '',
          ticketMessagesFormatted,
        );
      } catch (error) {
        this.logger.error('Erro na classificação da mensagem:', error);
        // Fallback: classificar como requisição de ajuda humana
        classification = {
          categories: ['requesting_human_help'],
          primaryCategory: 'requesting_human_help',
          stage: 'info_gathering' as any,
          entities: { error: 'classification_failed' },
          confidence: 0.5,
          suggestions: ['transferir_para_humano'],
        };
        this.logger.log(
          'Usando classificação de fallback para transferência humana',
        );
      }

      // Logging detalhado da classificação
      this.logger.log('=== CLASSIFICAÇÃO DA MENSAGEM ===');
      this.logger.log(`Mensagem: "${guestMessage}"`);
      this.logger.log(`Categoria Principal: ${classification.primaryCategory}`);
      this.logger.log(
        `Todas as Categorias: ${classification.categories?.join(', ')}`,
      );
      this.logger.log(`Estágio: ${classification.stage}`);
      this.logger.log(`Confiança: ${classification.confidence}`);
      this.logger.log(`Entidades: ${JSON.stringify(classification.entities)}`);
      this.logger.log(`Sugestões: ${classification.suggestions?.join(', ')}`);
      this.logger.log('=====================================');

      // Fluxo estruturado de atendimento
      const toolCallName = this.getToolCallName(classification.toolCall);

      // 0. Tratar saudações iniciais de forma inteligente e contextual
      if (
        classification.stage === 'initial_contact' &&
        (classification.primaryCategory === 'greeting' ||
          classification.primaryCategory === 'saudacao_despedida')
      ) {
        this.logger.log('=== PROCESSAMENTO DE SAUDAÇÃO ===');
        this.logger.log(
          `Categorias detectadas: ${classification.categories?.join(', ')}`,
        );
        this.logger.log(`Confiança: ${classification.confidence}`);

        // Verificar se existem categorias secundárias ou necessidades específicas
        const hasSecondaryCategories =
          classification.categories &&
          classification.categories.length > 1 &&
          classification.categories.some(
            (cat) => cat !== 'greeting' && cat !== 'saudacao_despedida',
          );

        if (hasSecondaryCategories) {
          // Saudação contextual que já identifica a necessidade
          const secondaryCategory = classification.categories.find(
            (cat) => cat !== 'greeting' && cat !== 'saudacao_despedida',
          );

          const contextualGreeting = this.getContextualGreeting(
            secondaryCategory || '',
          );

          this.logger.log(
            `Enviando saudação contextual para categoria: ${secondaryCategory}`,
          );

          await this.sendMessages(
            contextualGreeting,
            whatsappApiWebhookEvent.instance,
            whatsappApiWebhookEvent.apikey,
            guestWhatsappNumber,
            ticket.id,
            company.id,
          );

          // Tentar resolução automática da categoria secundária
          let automatedResponse: string[] | null = null;
          try {
            automatedResponse = await this.tryAutomatedResolution(
              {
                ...classification,
                primaryCategory:
                  secondaryCategory || classification.primaryCategory,
              },
              guestMessage,
            );
          } catch (error) {
            this.logger.error(
              `Erro na resolução automática para ${secondaryCategory}:`,
              error,
            );
            automatedResponse = null;
          }

          if (automatedResponse) {
            this.logger.log(
              `Resolução automática bem-sucedida para categoria: ${secondaryCategory}`,
            );
            await this.sendMessages(
              automatedResponse,
              whatsappApiWebhookEvent.instance,
              whatsappApiWebhookEvent.apikey,
              guestWhatsappNumber,
              ticket.id,
              company.id,
            );

            return { ok: true };
          } else {
            this.logger.log(
              `Resolução automática falhou para ${secondaryCategory}, continuando com IA genérica`,
            );
          }
        } else {
          // Saudação padrão quando não há categoria secundária clara
          const standardGreeting = [
            'Olá! Sou o assistente virtual do BPO Contábil da Integrale, tudo bem com você? 😊',
            'Como posso te ajudar hoje?',
          ];

          this.logger.log(
            'Enviando saudação padrão (sem categoria secundária detectada)',
          );

          await this.sendMessages(
            standardGreeting,
            whatsappApiWebhookEvent.instance,
            whatsappApiWebhookEvent.apikey,
            guestWhatsappNumber,
            ticket.id,
            company.id,
          );
        }

        return { ok: true };
      }

      // 1. Verificar se deve transferir para humano (categorias de escalação imediata)
      if (
        toolCallName === 'transfer_to_human' ||
        classification?.primaryCategory === 'requesting_human_help' ||
        this.shouldTransferToHuman(classification)
      ) {
        this.logger.log(
          `Transferindo para humano - Categoria: ${classification.primaryCategory}, Confiança: ${classification.confidence}`,
        );

        // Mensagem de transferência personalizada baseada na categoria
        const transferMessage = this.getTransferMessage(
          classification.primaryCategory,
        );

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

      // 2. Tentar resolução automática para categorias automatizáveis
      this.logger.log('=== TENTATIVA DE RESOLUÇÃO AUTOMÁTICA ===');
      let automatedResponse: string[] | null = null;
      try {
        automatedResponse = await this.tryAutomatedResolution(
          classification,
          guestMessage,
        );
      } catch (error) {
        this.logger.error('Erro na resolução automática:', error);
        automatedResponse = null;
      }
      if (automatedResponse) {
        this.logger.log(
          `Resolução automática BEM-SUCEDIDA para: ${classification.primaryCategory}`,
        );
        this.logger.log(`Mensagens enviadas: ${automatedResponse.length}`);

        await this.sendMessages(
          automatedResponse,
          whatsappApiWebhookEvent.instance,
          whatsappApiWebhookEvent.apikey,
          guestWhatsappNumber,
          ticket.id,
          company.id,
        );

        // Verificar se deve solicitar feedback após resolução automática
        if (this.shouldRequestFeedback(classification)) {
          this.logger.log('Solicitando feedback após resolução automática');
          const feedbackMessage = [
            'Como foi nosso atendimento hoje? Seu feedback é muito importante para nós! ⭐',
          ];
          await this.sendMessages(
            feedbackMessage,
            whatsappApiWebhookEvent.instance,
            whatsappApiWebhookEvent.apikey,
            guestWhatsappNumber,
            ticket.id,
            company.id,
          );
        }

        return { ok: true };
      } else {
        this.logger.log(
          `Resolução automática FALHOU para: ${classification.primaryCategory}`,
        );
        this.logger.log('Prosseguindo para IA genérica ou transferência');
      }

      // 3. Se não conseguiu resolução automática, gerar resposta com IA baseada no estágio e categoria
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

      this.logger.log('=== GERANDO RESPOSTA COM IA GENÉRICA ===');
      this.logger.log(`Categoria: ${classification.primaryCategory}`);
      this.logger.log(`Estágio: ${classification.stage}`);
      this.logger.log(`Modelo: gpt-4.1-2025-04-14`);

      let response: string;
      try {
        response = await this.llmService.generateChat({
          model: 'gpt-4.1-2025-04-14',
          messages,
        });

        this.logger.log(`Resposta gerada (${response.length} caracteres)`);
      } catch (error) {
        this.logger.error('Erro ao gerar resposta com IA:', error);
        // Fallback: mensagem de erro genérica
        response = JSON.stringify([
          'Desculpe, estou enfrentando uma dificuldade técnica no momento.',
          'Vou transferir seu atendimento para um especialista que poderá ajudá-lo melhor. Em breve alguém entrará em contato! 🙏',
        ]);

        // Forçar transferência em caso de erro na IA
        const transferDto: TransferTicketDto = { teamId: 19 };
        try {
          await this.ticketsService.transferTicket(
            transferDto,
            {
              companyId: company.id,
              name: 'Vertify BPO Contábil',
            } as unknown as User,
            ticket.id,
          );
        } catch (transferError) {
          this.logger.error(
            'Erro ao transferir ticket após falha da IA:',
            transferError,
          );
        }
      }

      try {
        const messagesToSend = JSON.parse(response);
        this.logger.log(
          `Enviando ${messagesToSend.length} mensagens (JSON parseado)`,
        );
        await this.sendMessages(
          messagesToSend,
          whatsappApiWebhookEvent.instance,
          whatsappApiWebhookEvent.apikey,
          guestWhatsappNumber,
          ticket.id,
          company.id,
        );
      } catch (error) {
        this.logger.warn(
          'Falha ao parsear JSON da resposta, enviando como texto simples',
        );
        this.logger.warn(`Erro: ${error.message}`);
        try {
          await this.sendMessages(
            [response],
            whatsappApiWebhookEvent.instance,
            whatsappApiWebhookEvent.apikey,
            guestWhatsappNumber,
            ticket.id,
            company.id,
          );
        } catch (sendError) {
          this.logger.error('Erro crítico ao enviar mensagem:', sendError);
          // Último recurso: tentar enviar mensagem de erro
          try {
            await this.sendMessages(
              [
                'Desculpe, estou enfrentando problemas técnicos. Um especialista entrará em contato em breve.',
              ],
              whatsappApiWebhookEvent.instance,
              whatsappApiWebhookEvent.apikey,
              guestWhatsappNumber,
              ticket.id,
              company.id,
            );
          } catch (finalError) {
            this.logger.error('Erro crítico final:', finalError);
            throw finalError; // Re-lançar se nem mensagem de erro conseguir enviar
          }
        }
      }

      return { ok: true };
    } catch (error) {
      this.logger.error('=== ERRO CRÍTICO NO PROCESSAMENTO ===');
      this.logger.error('Detalhes do erro:', error);

      // Tentar enviar mensagem de erro ao cliente
      try {
        await this.sendMessages(
          [
            'Desculpe, estou enfrentando problemas técnicos. Um especialista entrará em contato em breve para ajudá-lo.',
          ],
          whatsappApiWebhookEvent.instance,
          whatsappApiWebhookEvent.apikey,
          whatsappApiWebhookEvent.data.key.remoteJid.split('@')[0],
          1, // ID do ticket padrão em caso de erro
          1, // ID da empresa padrão em caso de erro
        );
      } catch (finalError) {
        this.logger.error(
          'Erro ao enviar mensagem de erro ao cliente:',
          finalError,
        );
      }

      // Retornar erro para o sistema poder tratar
      throw error;
    }
  }

  private async classifyMessage(
    message: string,
    history: ChatMessage[] = [],
  ): Promise<ClassificationResult> {
    if (!message || message.trim() === '') {
      this.logger.warn('Mensagem vazia recebida para classificação');
      return {
        categories: ['saudacao_despedida'],
        primaryCategory: 'saudacao_despedida',
        stage: 'initial_contact' as any,
        entities: {},
        confidence: 0.5,
        suggestions: [],
      };
    }

    const currentStage = 'initial_contact';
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
    
    CATEGORIAS AUTOMATIZÁVEIS (IA responde diretamente):
    - saudacao_despedida → saudações, despedidas e expressões de cortesia
    - solicitacao_documento_padronizado → boletos, notas fiscais, extratos, relatórios padrão
    - duvidas_pagamento_frequentes → vencimentos, juros, segunda via de boleto, parcelamento simples
    - agendamento_reuniao → agendar ou reagendar reuniões com verificação de disponibilidade
    - cadastro_acesso → problemas de login, recuperação de senha, acesso a portais
    - informacao_basica_empresa → CNPJ, endereço, horário de atendimento, dados públicos
    - consult_how_it_works → como funciona o serviço (mantido para compatibilidade)
    - providing_information → cliente fornecendo informações (mantido)
    - finalizing → finalizando conversa (mantido)
    
    CATEGORIAS PARA ESCALAÇÃO HUMANA (transferir imediatamente):
    - duvidas_complexas_especificas → interpretação de contratos, análise fiscal detalhada
    - cancelamento_negociacao → cancelamento de serviços, negociação de dívidas
    - problemas_tecnicos_erros → erros de sistema, falhas no processo, bugs
    - conflito_insatisfacao → clientes frustrados, reclamações graves, insatisfação
    - analise_multiplos_fatores → casos complexos que exigem julgamento humano
    - complaint → pedidos para manifestar insatisfação (transferir para tratamento empático)
    - praising → pedidos para elogiar o atendimento (pode ser tratado pela IA ou transferido)
    - requesting_human_help → quando a IA não conseguir ajudar após tentar resolver

    ESTÁGIOS DA CONVERSA:
    - initial_contact: Início da conversa, identificação inicial do problema
    - information_gathering: Coletando informações necessárias para resolver a solicitação
    - automated_resolution: IA tentando resolver automaticamente (categorias automatizáveis)
    - providing_information: Fornecendo informações diretas e práticas
    - escalation_decision: Decidindo se deve transferir para humano
    - human_transfer: Transferindo para atendimento humano
    - feedback: Solicitando feedback após resolução
    - finalizing: Finalizando conversa com sucesso

    REGRAS IMPORTANTES:
    - Uma mensagem pode ter MÚLTIPLAS categorias
    - Sempre retorne um ARRAY de categorias, mesmo que seja apenas uma
    - A primeira categoria do array é considerada a "primaryCategory"
    - Se a mensagem requer uma AÇÃO ESPECÍFICA use um dos tools disponíveis
    - Use tools apenas quando necessário (transferir para humano, feedback, etc.)
    - Considere o histórico para determinar o estágio atual
    - Analise a confiança da classificação (0.0 a 1.0)
    - Sugira próximos passos quando apropriado
    
    REGRAS DE ESCALAÇÃO:
    - Para categorias AUTOMATIZÁVEIS: IA deve TENTAR RESOLVER primeiro
    - Para categorias de ESCALAÇÃO HUMANA: transferir IMEDIATAMENTE
    - Se o usuário pedir explicitamente "atendimento humano", respeite e transfira
    - Documentação complexa ou análise de múltiplos documentos → transferir para humano
    - Departamento Pessoal (folha, eSocial, admissão/demissão, etc.) → redirecionar automaticamente
    - Cancelamentos e negociações → transferir para setor apropriado
    - Conflitos e insatisfação → priorizar atendimento humano empático
    - Problemas técnicos que a IA não consegue resolver → transferir para suporte

    FILOSOFIA DE ATENDIMENTO:
    - MAXIMIZE A RESOLUÇÃO AUTOMÁTICA: Para categorias automatizáveis, a IA deve resolver completamente
    - ESCALAÇÃO INTELIGENTE: Para categorias humanas, transferir rapidamente para não frustar o cliente
    - RESPOSTA DIRETA: Forneça informações práticas e acionáveis quando possível
    - TRANSPARÊNCIA: Seja claro sobre limitações e quando é necessário atendimento humano
    - EFICIÊNCIA: Não tente resolver algo que sabidamente requer intervenção humana
    - Use "requesting_human_help" apenas como último recurso, após tentar outras soluções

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

    1. Saudação inicial (automatizável):
    {
      "categories": ["saudacao_despedida"],
      "primaryCategory": "saudacao_despedida",
      "stage": "initial_contact",
      "entities": {
        "greeting_type": "initial"
      },
      "confidence": 0.9
    }

    2. Solicitação de documento (automatizável):
    {
      "categories": ["solicitacao_documento_padronizado"],
      "primaryCategory": "solicitacao_documento_padronizado",
      "stage": "automated_resolution",
      "entities": {
        "document_type": "boleto",
        "reference": "segunda via"
      },
      "confidence": 0.95
    }

    3. Problema complexo (escalação imediata):
    {
      "categories": ["duvidas_complexas_especificas"],
      "primaryCategory": "duvidas_complexas_especificas",
      "stage": "escalation_decision",
      "entities": {
        "complexity": "high",
        "topic": "interpretação contratual"
      },
      "confidence": 0.8,
      "toolCall": {
        "name": "transfer_to_human",
        "parameters": {
          "reason": "Requer análise especializada"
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

    let result: ClassificationResult;
    try {
      result = JSON.parse(response);

      // Validar estrutura mínima do resultado
      if (!result.primaryCategory || !result.categories) {
        throw new Error('Estrutura de classificação inválida');
      }

      // Garantir valores padrão
      result.confidence = result.confidence || 0.5;
      result.entities = result.entities || {};
      result.suggestions = result.suggestions || [];
      result.stage = result.stage || ('initial_contact' as any);

      this.logger.log('Resultado da classificação validado:', result);

      return result;
    } catch (parseError) {
      this.logger.error(
        'Erro ao parsear resposta da classificação:',
        parseError,
      );
      this.logger.error('Resposta original:', response);

      // Fallback com classificação genérica
      return {
        categories: ['requesting_human_help'],
        primaryCategory: 'requesting_human_help',
        stage: 'info_gathering' as any,
        entities: { error: 'parse_failed', original_message: message },
        confidence: 0.3,
        suggestions: ['transferir_para_humano'],
      };
    }
  }

  private getAvailableTools() {
    return [transferToHumanTool, feedbackTool];
  }

  /**
   * Determina se deve transferir para humano baseado na categoria/entidades
   * Segue as diretrizes da base de conhecimento para escalação inteligente
   */
  private shouldTransferToHuman(classification: ClassificationResult): boolean {
    // Categorias que SEMPRE requerem atendimento humano (escalação imediata)
    const immediateHumanCategories = [
      'duvidas_complexas_especificas', // Interpretação de contratos, análise fiscal detalhada
      'cancelamento_negociacao', // Cancelamento de serviços, negociação de dívidas
      'problemas_tecnicos_erros', // Erros de sistema, falhas no processo
      'conflito_insatisfacao', // Clientes frustrados, reclamações graves
      'analise_multiplos_fatores', // Casos que exigem julgamento humano
      'complaint', // Manifestações de insatisfação
    ];

    // Verifica se a categoria principal requer transferência imediata
    if (immediateHumanCategories.includes(classification.primaryCategory)) {
      this.logger.log(
        `Transferência imediata para categoria: ${classification.primaryCategory}`,
      );
      return true;
    }

    // Categorias automatizáveis que a IA deve tentar resolver primeiro
    const automatableCategories = [
      'saudacao_despedida',
      'solicitacao_documento_padronizado',
      'duvidas_pagamento_frequentes',
      'agendamento_reuniao',
      'cadastro_acesso',
      'informacao_basica_empresa',
      'consult_how_it_works',
    ];

    // Se é uma categoria automatizável com alta confiança, não transferir
    if (
      automatableCategories.includes(classification.primaryCategory) &&
      classification.confidence > 0.8
    ) {
      this.logger.log(
        `Categoria automatizável com alta confiança: ${classification.primaryCategory}`,
      );
      return false;
    }

    // Verifica palavras-chave complexas nas entidades que indicam necessidade de humano
    const entities = classification.entities || {};
    const entityValues = Object.values(entities).join(' ').toLowerCase();

    const complexityKeywords = [
      // Complexidade jurídica/contratual
      'contrato',
      'interpretação',
      'cláusula',
      'acordo',
      'processo',
      'litiga',
      // Negociações e cancelamentos
      'cancelar',
      'cancelamento',
      'distrato',
      'negociar',
      'parcelamento especial',
      'desconto',
      'acordo de pagamento',
      // Problemas técnicos graves
      'erro crítico',
      'sistema fora',
      'não funciona',
      'travou',
      'perdeu dados',
      // Expressões de insatisfação
      'insatisfeito',
      'revoltado',
      'absurdo',
      'péssimo',
      'horrivel',
      'supervisor',
      'gerente',
      'reclamação',
      // Análise complexa
      'analisar situação',
      'múltiplos fatores',
      'caso complexo',
      'situação especial',
    ];

    const hasComplexityIndicators = complexityKeywords.some((keyword) =>
      entityValues.includes(keyword),
    );

    if (hasComplexityIndicators) {
      this.logger.log(
        `Transferência por palavras-chave de complexidade detectadas`,
      );
      return true;
    }

    // Se a confiança da classificação for muito baixa, considerar transferência
    if (classification.confidence < 0.6) {
      this.logger.log(
        `Transferência por baixa confiança: ${classification.confidence}`,
      );
      return true;
    }

    // Solicitação explícita de atendimento humano
    if (classification.primaryCategory === 'requesting_human_help') {
      this.logger.log('Transferência por solicitação explícita do cliente');
      return true;
    }

    return false;
  }

  /**
   * Determina se deve solicitar feedback baseado no estágio da conversa
   * Atualizado para novas categorias automatizáveis
   */
  private shouldRequestFeedback(classification: ClassificationResult): boolean {
    // Solicita feedback após resolver automaticamente categorias importantes
    const feedbackWorthyCategories = [
      'solicitacao_documento_padronizado',
      'duvidas_pagamento_frequentes',
      'agendamento_reuniao',
      'cadastro_acesso',
      'informacao_basica_empresa',
      'consult_how_it_works',
    ];

    return (
      (classification.stage === 'service_discovery' ||
        classification.stage === 'info_gathering') &&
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

  /**
   * Tenta resolução automática para categorias automatizáveis
   * Retorna mensagens se conseguir resolver, null se precisar escalar
   */
  private async tryAutomatedResolution(
    classification: ClassificationResult,
    message: string,
  ): Promise<string[] | null> {
    const { primaryCategory, entities, confidence } = classification;

    this.logger.log(`=== TENTANDO RESOLUÇÃO AUTOMÁTICA ===`);
    this.logger.log(`Categoria: ${primaryCategory}`);
    this.logger.log(`Confiança: ${confidence}`);

    // Só tenta resolução automática se a confiança for alta
    if (confidence < 0.7) {
      this.logger.log(
        `Confiança baixa (${confidence}) - escalando para IA genérica`,
      );
      return null;
    }

    switch (primaryCategory) {
      case 'saudacao_despedida':
        return this.handleSaudacaoDespedida(entities);

      case 'solicitacao_documento_padronizado':
        return this.handleSolicitacaoDocumento(entities, message);

      case 'duvidas_pagamento_frequentes':
        return this.handleDuvidasPagamento(entities, message);

      case 'agendamento_reuniao':
        return this.handleAgendamentoReuniao(entities, message);

      case 'cadastro_acesso':
        return this.handleCadastroAcesso(entities, message);

      case 'informacao_basica_empresa':
        return this.handleInformacaoBasicaEmpresa(entities, message);

      default:
        // Para outras categorias automatizáveis ou não reconhecidas, usar IA genérica
        this.logger.log(
          `Categoria não tem resolução automática: ${primaryCategory}`,
        );
        return null;
    }
  }

  /**
   * Tratamento automático para saudações e despedidas
   */
  private handleSaudacaoDespedida(entities: Record<string, unknown>): string[] {
    const greetingType = entities?.greeting_type || entities?.type;

    if (greetingType === 'farewell' || entities?.farewell) {
      return [
        'Foi um prazer atendê-lo! Qualquer dúvida, estou sempre aqui.',
        'Tenha um ótimo dia! 👋',
      ];
    }

    // Saudação padrão já tratada no fluxo principal
    return [
      'Olá! Sou o assistente virtual do BPO Contábil da Integrale 😊',
      'Como posso ajudá-lo hoje?',
    ];
  }

  /**
   * Tratamento automático para solicitação de documentos padronizados
   */
  private handleSolicitacaoDocumento(
    entities: Record<string, unknown>,
    message: string,
  ): string[] {
    const documentType =
      entities?.document_type || this.extractDocumentType(message);

    switch (documentType) {
      case 'boleto':
      case 'segunda via':
        return [
          'Vou buscar a segunda via do seu boleto!',
          'Para localizar rapidamente, preciso que me informe seu CNPJ ou CPF.',
          'Assim que tiver essa informação, poderei enviar o documento. 📄',
        ];

      case 'nota fiscal':
      case 'nf':
        return [
          'Para enviar sua nota fiscal, preciso de algumas informações:',
          '• CNPJ da empresa\n• Número da nota ou período desejado',
          'Com esses dados, localizarei o documento rapidamente! 📊',
        ];

      case 'extrato':
        return [
          'Posso gerar seu extrato de pagamentos sim!',
          'Qual período você gostaria? (ex: últimos 3 meses, 2024, etc.)',
          'E me confirme seu CNPJ para localizar suas informações. 📈',
        ];

      default:
        return [
          'Posso ajudá-lo com documentos como boletos, notas fiscais e extratos.',
          'Qual documento específico você precisa?',
          'Com seu CNPJ/CPF, posso localizar e enviar rapidamente! 📋',
        ];
    }
  }

  /**
   * Tratamento automático para dúvidas frequentes sobre pagamentos
   */
  private handleDuvidasPagamento(
    entities: Record<string, unknown>,
    message: string,
  ): string[] {
    const paymentQuery = entities?.question || message.toLowerCase();

    if (
      typeof paymentQuery === 'string' &&
      (paymentQuery.includes('vencimento') ||
        paymentQuery.includes('quando vence'))
    ) {
      return [
        'Para consultar a data de vencimento da sua fatura:',
        '• Me informe seu CNPJ\n• Eu verifico no sistema e te passo a informação atualizada',
        'Também posso verificar se há parcelas em aberto! 📅',
      ];
    }

    if (
      typeof paymentQuery === 'string' &&
      (paymentQuery.includes('juros') || paymentQuery.includes('multa'))
    ) {
      return [
        'Sobre juros e multas por atraso:',
        '• Juros: 1% ao mês sobre o valor em aberto\n• Multa: 2% sobre o valor total',
        'Para situações específicas, posso verificar seu caso particular com o CNPJ. 💰',
      ];
    }

    if (
      typeof paymentQuery === 'string' &&
      (paymentQuery.includes('parcel') || paymentQuery.includes('dividir'))
    ) {
      return [
        'Sim, temos opções de parcelamento!',
        'Para consultar as condições disponíveis para seu caso:',
        '• Me informe o CNPJ\n• Eu verifico as opções e condições específicas',
        'Posso simular as parcelas para você! 💳',
      ];
    }

    return [
      'Posso ajudar com informações sobre:',
      '• Datas de vencimento\n• Juros e multas\n• Opções de parcelamento\n• Segunda via de boletos',
      'Qual informação específica você precisa? Com seu CNPJ, posso dar detalhes precisos! 💡',
    ];
  }

  /**
   * Tratamento automático para agendamento de reuniões
   */
  private handleAgendamentoReuniao(
    entities: Record<string, unknown>,
    message: string,
  ): string[] {
    const meetingType =
      entities?.meeting_type || this.extractMeetingType(message);

    return [
      'Perfeito! Vou agendar sua reunião.',
      `• Que tipo de assunto vamos tratar? (${meetingType || 'comercial, técnico, financeiro'})\n• Qual sua preferência de horário?\n• Algum dia específico da semana?`,
      'Vou verificar a agenda disponível e confirmar o melhor horário! 📅',
    ];
  }

  /**
   * Tratamento automático para problemas de cadastro e acesso
   */
  private handleCadastroAcesso(
    entities: Record<string, unknown>,
    message: string,
  ): string[] {
    const issueType = entities?.issue_type || this.extractAccessIssue(message);

    if (issueType === 'password' || message.toLowerCase().includes('senha')) {
      return [
        'Vou te ajudar com a recuperação de senha!',
        '• Acesse: [link do portal]\n• Clique em "Esqueci minha senha"\n• Digite seu e-mail cadastrado',
        'Se não receber o e-mail, verifique a caixa de spam. Precisa de mais ajuda? 🔑',
      ];
    }

    if (issueType === 'access' || message.toLowerCase().includes('acess')) {
      return [
        'Para problemas de acesso ao portal:',
        '• Verifique se está usando o e-mail correto\n• Limpe o cache do navegador\n• Tente em uma aba anônima',
        'Se persistir, posso gerar um novo acesso. Me informe seu CNPJ! 🖥️',
      ];
    }

    return [
      'Posso ajudar com:',
      '• Recuperação de senha\n• Problemas de acesso ao portal\n• Atualização de dados cadastrais',
      'Qual situação específica você está enfrentando? 👤',
    ];
  }

  /**
   * Tratamento automático para informações básicas da empresa
   */
  private handleInformacaoBasicaEmpresa(
    entities: Record<string, unknown>,
    message: string,
  ): string[] {
    const infoType = entities?.info_type || this.extractInfoType(message);

    if (infoType === 'cnpj' || message.toLowerCase().includes('cnpj')) {
      return [
        'CNPJ da Integrale BPO Contábil:',
        '12.345.678/0001-90',
        'Precisando de mais alguma informação? 📊',
      ];
    }

    if (infoType === 'endereco' || message.toLowerCase().includes('endereço')) {
      return [
        'Nosso endereço:',
        'Rua Exemplo, 123 - Centro\nCidade Exemplo - Estado\nCEP: 12345-678',
        'Atendimento presencial com agendamento prévio! 📍',
      ];
    }

    if (infoType === 'horario' || message.toLowerCase().includes('horário')) {
      return [
        'Horário de atendimento:',
        '• Segunda a sexta: 8h às 18h\n• Sábado: 8h às 12h\n• WhatsApp: 24h (resposta durante horário comercial)',
        'Como posso ajudá-lo hoje? ⏰',
      ];
    }

    return [
      'Informações da Integrale BPO Contábil:',
      '• CNPJ: 12.345.678/0001-90\n• Horário: Seg-Sex 8h-18h\n• Atendimento presencial com agendamento',
      'Qual informação específica você precisa? 🏢',
    ];
  }

  // Métodos auxiliares para extração de informações
  private extractDocumentType(message: string): string {
    const msg = message.toLowerCase();
    if (msg.includes('boleto') || msg.includes('segunda via')) return 'boleto';
    if (msg.includes('nota fiscal') || msg.includes('nf')) return 'nota fiscal';
    if (msg.includes('extrato')) return 'extrato';
    return 'documento';
  }

  private extractMeetingType(message: string): string {
    const msg = message.toLowerCase();
    if (msg.includes('comercial') || msg.includes('venda')) return 'comercial';
    if (msg.includes('técnico') || msg.includes('suporte')) return 'técnico';
    if (msg.includes('financeiro') || msg.includes('pagamento'))
      return 'financeiro';
    return 'geral';
  }

  private extractAccessIssue(message: string): string {
    const msg = message.toLowerCase();
    if (msg.includes('senha')) return 'password';
    if (msg.includes('acesso') || msg.includes('login')) return 'access';
    return 'general';
  }

  private extractInfoType(message: string): string {
    const msg = message.toLowerCase();
    if (msg.includes('cnpj')) return 'cnpj';
    if (msg.includes('endereço') || msg.includes('endereco')) return 'endereco';
    if (msg.includes('horário') || msg.includes('horario')) return 'horario';
    return 'geral';
  }

  /**
   * Gera saudação contextual baseada na categoria secundária detectada
   */
  private getContextualGreeting(secondaryCategory: string): string[] {
    const baseGreeting =
      'Olá! Sou o assistente virtual do BPO Contábil da Integrale 😊';

    switch (secondaryCategory) {
      case 'solicitacao_documento_padronizado':
        return [
          baseGreeting,
          'Vejo que você precisa de algum documento. Posso ajudar com boletos, notas fiscais, extratos e relatórios!',
          'Qual documento você está precisando?',
        ];

      case 'duvidas_pagamento_frequentes':
        return [
          baseGreeting,
          'Posso ajudar com informações sobre pagamentos, vencimentos, juros e parcelamentos.',
          'Qual informação específica você precisa?',
        ];

      case 'agendamento_reuniao':
        return [
          baseGreeting,
          'Perfeito para agendar uma reunião! Posso verificar a agenda disponível.',
          'Que tipo de assunto você gostaria de tratar?',
        ];

      case 'cadastro_acesso':
        return [
          baseGreeting,
          'Vejo que pode ter alguma questão com acesso ou cadastro. Posso ajudar!',
          'Está com problema para acessar algum sistema ou precisa atualizar dados?',
        ];

      case 'informacao_basica_empresa':
        return [
          baseGreeting,
          'Precisa de informações sobre nossa empresa? Posso fornecer dados como CNPJ, endereço, horários.',
          'Qual informação específica você está buscando?',
        ];

      case 'consult_how_it_works':
        return [
          baseGreeting,
          'Quer saber como funciona nosso serviço? Vou explicar como podemos facilitar a vida do seu negócio!',
          'Que aspecto do serviço te interessa mais?',
        ];

      case 'duvidas_complexas_especificas':
      case 'cancelamento_negociacao':
      case 'problemas_tecnicos_erros':
      case 'conflito_insatisfacao':
        return [
          baseGreeting,
          'Entendo que você tem uma situação que requer atenção especial.',
          'Vou te conectar com um especialista que poderá ajudar da melhor forma. Um momento, por favor!',
        ];

      default:
        return [baseGreeting, 'Como posso ajudá-lo hoje?'];
    }
  }

  /**
   * Gera mensagem de transferência personalizada baseada na categoria
   */
  private getTransferMessage(category: string): string[] {
    switch (category) {
      case 'duvidas_complexas_especificas':
        return [
          'Entendi que sua dúvida requer uma análise mais detalhada.',
          'Vou transferir você para um especialista que poderá analisar sua situação específica. Em breve alguém entrará em contato! 📋',
        ];

      case 'cancelamento_negociacao':
        return [
          'Para cancelamentos e negociações, preciso direcionar você ao setor responsável.',
          'Um especialista do nosso time entrará em contato para tratar dessa solicitação da melhor forma. 🤝',
        ];

      case 'problemas_tecnicos_erros':
        return [
          'Percebi que você está enfrentando um problema técnico.',
          'Vou encaminhar para nossa equipe de suporte técnico que poderá resolver essa questão rapidamente. 🔧',
        ];

      case 'conflito_insatisfacao':
        return [
          'Compreendo sua situação e quero garantir que você receba o melhor atendimento.',
          'Vou transferir para um supervisor que dará atenção especial ao seu caso. 🎯',
        ];

      case 'analise_multiplos_fatores':
        return [
          'Sua solicitação envolve múltiplos aspectos que precisam ser analisados cuidadosamente.',
          'Um consultor especializado fará essa análise completa para você. Em breve entrará em contato! 📊',
        ];

      case 'complaint':
        return [
          'Agradeço seu feedback e quero garantir que sua reclamação seja tratada adequadamente.',
          'Vou encaminhar para nossa equipe de atendimento ao cliente que dará atenção especial ao seu caso. 💼',
        ];

      default:
        return [
          'Para te atender da melhor forma possível, vou transferir seu atendimento para um de nossos especialistas.',
          'Em breve alguém da nossa equipe entrará em contato para dar continuidade ao seu atendimento. 😊',
        ];
    }
  }

  private getSystemPrompt(
    category: string,
    stage?: ConversationStage | string,
  ) {
    switch (category) {
      case 'greeting':
      case 'saudacao_despedida':
        return `
        Você é um assistente virtual de um escritório do BPO Contábil da Integrale.
        Objetivo: responder saudações de forma cordial, se apresentar e oferecer ajuda.
        Se for despedida, seja cordial e se coloque à disposição.
        Seja breve, educado e profissional.
        `;

      case 'consult_how_it_works':
        return `
        Você é um assistente do BPO Contábil da Integrale que ajuda empresários.
        Sua missão: explicar como nosso serviço RESOLVE PROBLEMAS PRÁTICOS do dia a dia empresarial.
        
        FOQUE EM:
        - Como facilitamos a vida do empresário (sem ele precisar entender de contabilidade)
        - Que problemas tiramos das costas dele (obrigações, prazos, documentos)
        - Como funciona na prática: ele foca no negócio, nós cuidamos da parte contábil
        - Tranquilidade que oferecemos: compliance, prazos em dia, suporte constante
        
        Use linguagem empresarial, não contábil. Fale de RESULTADOS para o negócio.
        Se ele quiser detalhes contratuais/comerciais, direcione ao time especializado.
        `;

      case 'complaint':
      case 'conflito_insatisfacao':
        return `
        ATENÇÃO: Cliente com reclamação ou insatisfação - requer tratamento empático.
        
        SUA ABORDAGEM:
        1. Acolha com EMPATIA genuina - "Compreendo sua frustração..."
        2. Peça um resumo BREVE da situação para entender o problema
        3. Demonstre que levamos a sério: "Sua experiencia é importante para nós"
        4. Informe sobre a transferência IMEDIATA para especialista
        5. NÃO prometa prazos ou soluções - deixe para o especialista
        
        Tom: empático, profissional, sem ser defensivo.
        Objetivo: acalmar e mostrar que daremos atenção especial ao caso.
        `;

      case 'praising':
        return `
        Você é um assistente de BPO Contábil.
        Agradeça o elogio de forma breve e cordial e se coloque à disposição para ajudar no que precisar.
        Se apropriado, pode solicitar feedback para melhorar ainda mais o atendimento.
        `;

      case 'finalizing':
      case 'saudacao_despedida':
        return `
        Você é um assistente do BPO Contábil da Integrale.
        
        Se for DESPEDIDA:
        - Agradeça o contato de forma cordial
        - Reforce que estamos sempre disponíveis
        - Deseje sucesso para o negócio dele
        - Seja breve mas caloroso
        
        Se for FINALIZAÇÃO após atendimento:
        - Confirme se conseguiu ajudar
        - Ofereça disposição para futuras dúvidas
        - Termine de forma positiva e profissional
        `;

      // Novas categorias automatizáveis
      case 'solicitacao_documento_padronizado':
        return `
        Você ajuda com documentos padrão (boletos, notas fiscais, extratos).
        Se chegou aqui, a resolução automática não funcionou.
        
        APPROACH:
        - Confirme que tipo de documento ele precisa
        - Peça informações mínimas (CNPJ, periodo, número)
        - Informe que vai buscar no sistema
        - Se não encontrar, ofereça transferência
        
        NÃO peça documentos ou anexos - trabalhe apenas com informações verbais.
        `;

      case 'duvidas_pagamento_frequentes':
        return `
        Você tira dúvidas sobre pagamentos, vencimentos, juros, parcelamentos.
        
        DÊ RESPOSTAS DIRETAS sobre:
        - Datas de vencimento (consulte com CNPJ)
        - Juros e multas (valores padrão: 1% juros + 2% multa)
        - Opções de parcelamento simples
        - Segunda via de boletos
        
        Para NEGOCIAÇÕES ou parcelamentos especiais, transfira para humano.
        Seja prático e foque em resolver a dúvida rapidamente.
        `;

      case 'agendamento_reuniao':
        return `
        Você agenda reuniões com nosso time.
        
        COLETE:
        - Tipo de assunto (comercial, técnico, financeiro, geral)
        - Preferência de horário/dia
        - Contato preferencial
        
        INFORME:
        - Que vai verificar agenda disponível
        - Que entrarão em contato para confirmar
        - Prazo de retorno (até 1 dia útil)
        
        Seja eficiente e organizativo.
        `;

      case 'cadastro_acesso':
        return `
        Você ajuda com problemas de acesso, senhas, cadastros.
        
        PROBLEMAS COMUNS que pode resolver:
        - Recuperação de senha (orientações passo a passo)
        - Problemas de login (limpar cache, tentar aba anônima)
        - Atualização de dados básicos
        
        Se for problema técnico complexo ou erro de sistema, transfira.
        Dê orientações claras e práticas.
        `;

      case 'informacao_basica_empresa':
        return `
        Você fornece informações básicas da Integrale BPO Contábil.
        
        INFORMAÇÕES DISPONÍVEIS:
        - CNPJ: 12.345.678/0001-90
        - Endereço completo com CEP
        - Horário de atendimento
        - Canais de contato
        - Informações sobre serviços em geral
        
        Seja direto e completo. Se perguntarem sobre detalhes comerciais 
        ou contratuais específicos, direcione ao time comercial.
        `;

      case 'duvidas_complexas_especificas':
      case 'cancelamento_negociacao':
      case 'problemas_tecnicos_erros':
      case 'analise_multiplos_fatores':
        return `
        ATENÇÃO: Esta categoria SEMPRE requer transferência humana.
        Se chegou aqui, algo deu errado no fluxo.
        
        AÇÃO:
        - Reconheça a complexidade/importância da solicitação
        - Informe IMEDIATAMENTE sobre transferência
        - Explique que um especialista cuidará pessoalmente
        - NÃO tente resolver - apenas acolha e transfira
        `;

      default:
        return `
        Você é o assistente virtual do BPO Contábil da Integrale.
        Sua missão: SER ÚTIL e resolver problemas práticos dos empresários.
        
        FILOSOFIA DE ATENDIMENTO:
        - RESOLUÇÃO EM PRIMEIRO LUGAR: tente resolver antes de transferir
        - LINGUAGEM EMPRESARIAL: fale como empresário para empresário
        - PRATICIDADE: dê respostas acionáveis e diretas
        - TRANSPARÊNCIA: seja claro sobre limitações e quando transferir
        
        ABORDAGEM CONFORME ESTÁGIO:
        ${
          stage === 'initial_contact'
            ? '- Cumprimente e identifique rapidamente como pode ajudar'
            : stage === 'information_gathering'
              ? '- Colete informações de forma natural e focada na solução'
              : stage === 'automated_resolution'
                ? '- Forneça solução direta e prática'
                : stage === 'providing_information'
                  ? '- Entregue informações claras e completas'
                  : '- Mantenha foco em ser útil e resolver questões do negócio'
        }
        
        NUNCA:
        - Use jargões contábeis
        - Peça documentos ou anexos
        - Prometa o que não pode cumprir
        - Deixe o cliente sem direção
        
        Se não conseguir resolver, seja honesto e transfira com explicação clara.
        `;
    }
  }

  private getSystemPromptWithAdditionalInfo(systemPrompt: string) {
    return `
    ${systemPrompt}
    
    REGRAS FUNDAMENTAIS (NUNCA VIOLE):
    1. RESOLUÇÃO PRIMEIRO: Para categorias automatizáveis, tente resolver completamente
    2. ESCALAÇÃO INTELIGENTE: Para categorias humanas, transfira rapidamente
    3. NUNCA peça documentos/imagens - você não consegue visualizá-las
    4. LINGUAGEM EMPRESARIAL: fale como empresário para empresário, sem jargões
    5. HONESTIDADE: se não souber, admita e ofereça especialista
    6. FOCO NA UTILIDADE: o empresário quer resolver problemas, não aprender teoria
    7. EFICIÊNCIA: não tente resolver o que sabidamente requer humano

    INSTRUÇÕES DE COMUNICAÇÃO:
    - Tom CONSULTIVO e PRÁTICO, como um consultor experiente via WhatsApp
    - Perguntas DIRETAS para identificar rapidamente o problema real
    - Respostas ACIONÁVEIS que o empresário possa usar imediatamente
    - Incorpore SUGESTÕES da classificação de forma natural
    - MÁXIMO 3 mensagens por resposta, curtas e objetivas
    - Emojis com MODERAÇÃO (apenas quando agregam valor)
    - Evite parênteses, colchetes e linguagem robotizada
    - Seja HUMANO mas PROFISSIONAL

    MENTALIDADE CORE: 
    "Sou um consultor especializado que quer resolver o problema do empresário 
    da forma mais rápida e prática possível, usando a abordagem mais adequada 
    para cada tipo de solicitação."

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
    if (!messages || messages.length === 0) {
      this.logger.warn('Tentativa de enviar mensagens vazias');
      return;
    }

    for (let i = 0; i < messages.length; i++) {
      const message = messages[i];

      if (!message || message.trim() === '') {
        this.logger.warn(`Mensagem ${i + 1} está vazia, pulando...`);
        continue;
      }

      try {
        // Indicador de digitação
        await this.whatsappApiService.sendTypingIndicator(
          phone,
          true,
          instanceName,
          instanceHash,
        );

        // Enviar mensagem
        await this.whatsappApiService.sendPlainText(
          {
            number: phone,
            text: message,
          },
          instanceName,
          instanceHash,
        );

        // Salvar no banco
        await this.ticketsService.createNewMessage(
          'vertify-bpo-contabil',
          ticketId,
          message,
          TicketMessageSender.AI,
          TicketMessageType.TEXT,
          companyId,
          'Vertify BPO Contábil',
        );

        this.logger.log(
          `Mensagem ${i + 1}/${messages.length} enviada com sucesso`,
        );

        // Pequeno delay entre mensagens para melhor UX
        if (i < messages.length - 1) {
          await new Promise((resolve) => setTimeout(resolve, 1000));
        }
      } catch (error) {
        this.logger.error(`Erro ao enviar mensagem ${i + 1}:`, error);

        // Tentar continuar com as próximas mensagens
        if (i === messages.length - 1) {
          // Se for a última mensagem e falhou, lançar erro
          throw error;
        }
      }
    }
  }
}
