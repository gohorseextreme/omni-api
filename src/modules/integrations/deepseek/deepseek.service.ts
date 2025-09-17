import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import OpenAI from 'openai';

// Interfaces para os diferentes tipos de requisição
export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ChatRequest {
  messages: ChatMessage[];
  model?: string;
  temperature?: number;
  maxTokens?: number;
  tools?: Tool[];
  tool_choice?: 'auto' | 'none';
  response_format?: {
    type: 'json_object';
  };
}

export interface Tool {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: {
      type: 'object';
      properties: Record<string, unknown>;
      required: string[];
    };
  };
}

export interface TextRequest {
  prompt: string;
  model?: string;
  temperature?: number;
  maxTokens?: number;
}

export interface ImageRequest {
  prompt: string;
  size?: '256x256' | '512x512' | '1024x1024' | '1792x1024' | '1024x1792';
  quality?: 'standard' | 'hd';
  style?: 'vivid' | 'natural';
  model?: 'dall-e-2' | 'dall-e-3';
}

export interface AudioRequest {
  audioBuffer: Buffer;
  fileName: string;
  model?: 'whisper-1';
  language?: string;
}

@Injectable()
export class DeepSeekService {
  private readonly logger = new Logger(DeepSeekService.name);
  private readonly openai: OpenAI;

  constructor(private readonly configService: ConfigService) {
    this.openai = new OpenAI({
      apiKey: this.configService.get('DEEPSEEK_API_KEY'),
      baseURL: this.configService.get('DEEPSEEK_API_BASEURL'),
    });
  }

  /**
   * Gera uma resposta de chat usando o OpenAI SDK
   * @param request - Os parâmetros da requisição de chat
   * @returns A resposta do assistente
   */
  async generateChat(request: ChatRequest): Promise<string> {
    try {
      const completion = await this.openai.chat.completions.create({
        model: request.model || 'deepseek-chat',
        messages: request.messages,
        temperature: request.temperature || undefined,
        max_tokens: request.maxTokens || undefined,
        response_format: request.response_format || undefined,
        tools: request.tools || undefined,
        tool_choice: request.tool_choice || 'auto',
        stream: false,
      });

      const response = completion.choices[0]?.message?.content;

      if (!response) {
        throw new Error('Nenhuma resposta gerada pelo modelo');
      }

      this.logger.log('Resposta de chat gerada com sucesso');
      return response;
    } catch (error) {
      this.logger.error(
        `Erro ao gerar resposta de chat: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Gera texto simples usando o OpenAI SDK (sem stream)
   * @param request - Os parâmetros da requisição de texto
   * @returns O texto gerado
   */
  async generateText(request: TextRequest): Promise<string> {
    try {
      this.logger.log(
        `Gerando texto simples com prompt: ${request.prompt.substring(0, 100)}...`,
      );

      const messages: ChatMessage[] = [
        {
          role: 'user',
          content: request.prompt,
        },
      ];

      return await this.generateChat({
        messages,
        model: request.model || 'gpt-4o-mini',
        temperature: request.temperature || 0.7,
        maxTokens: request.maxTokens,
      });
    } catch (error) {
      this.logger.error(`Erro ao gerar texto: ${error.message}`, error.stack);
      throw error;
    }
  }

  /**
   * Gera uma imagem usando o DALL-E
   * @param request - Os parâmetros da requisição de imagem
   * @returns A URL da imagem gerada
   */
  async generateImage(request: ImageRequest): Promise<string> {
    try {
      this.logger.log(
        `Gerando imagem com prompt: ${request.prompt.substring(0, 100)}...`,
      );

      const image = await this.openai.images.generate({
        model: request.model || 'dall-e-3',
        prompt: request.prompt,
        size: request.size || '1024x1024',
        quality: request.quality || 'standard',
        style: request.style || 'vivid',
        n: 1,
      });

      const imageUrl = image.data?.[0]?.url;

      if (!imageUrl) {
        throw new Error('Nenhuma imagem gerada');
      }

      this.logger.log('Imagem gerada com sucesso');
      return imageUrl;
    } catch (error) {
      this.logger.error(`Erro ao gerar imagem: ${error.message}`, error.stack);
      throw error;
    }
  }

  /**
   * Transcreve áudio para texto usando Whisper
   * @param request - Os parâmetros da requisição de áudio
   * @returns O texto transcrito
   */
  async transcribeAudio(request: AudioRequest): Promise<string> {
    try {
      this.logger.log(`Transcrevendo áudio: ${request.fileName}`);

      const transcription = await this.openai.audio.transcriptions.create({
        file: new File([request.audioBuffer], request.fileName, {
          type: 'audio/ogg',
        }),
        model: request.model || 'whisper-1',
        language: request.language || 'pt',
      });

      if (!transcription.text) {
        throw new Error('Nenhuma transcrição gerada');
      }

      this.logger.log('Áudio transcrito com sucesso');
      return transcription.text;
    } catch (error) {
      this.logger.error(
        `Erro ao transcrever áudio: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Método utilitário para criar uma conversa simples
   * @param userMessage - A mensagem do usuário
   * @param systemMessage - Mensagem opcional do sistema
   * @returns A resposta do assistente
   */
  async simpleChat(
    userMessage: string,
    systemMessage?: string,
  ): Promise<string> {
    const messages: ChatMessage[] = [];

    if (systemMessage) {
      messages.push({
        role: 'system',
        content: systemMessage,
      });
    }

    messages.push({
      role: 'user',
      content: userMessage,
    });

    return await this.generateChat({ messages });
  }

  /**
   * Método utilitário para gerar texto simples
   * @param prompt - O prompt para gerar o texto
   * @returns O texto gerado
   */
  async simpleText(prompt: string): Promise<string> {
    return await this.generateText({ prompt });
  }

  /**
   * Método utilitário para gerar imagem
   * @param prompt - A descrição da imagem
   * @returns A URL da imagem
   */
  async simpleImage(prompt: string): Promise<string> {
    return await this.generateImage({ prompt });
  }

  /**
   * Método utilitário para transcrever áudio
   * @param audioBuffer - O buffer do arquivo de áudio
   * @param fileName - O nome do arquivo
   * @returns O texto transcrito
   */
  async simpleAudio(audioBuffer: Buffer, fileName: string): Promise<string> {
    return await this.transcribeAudio({ audioBuffer, fileName });
  }

  /**
   * Buscar os documentos relevantes para a conversa
   * @param input - A mensagem de entrada
   * @returns Os documentos relevantes
   */
  async retrieveDocs(input: string): Promise<string[]> {
    const response = await this.openai.vectorStores.search(
      'vs_68b1d84dac708191af23f141b85571f5',
      {
        query: input,
      },
    );

    return response.data
      .map((doc) => doc.content.map((content) => content.text))
      .flat();
  }
}
