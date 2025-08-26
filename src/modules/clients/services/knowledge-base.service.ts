import { Injectable } from '@nestjs/common';

export type ServiceKey =
  | 'luzes'
  | 'progressiva'
  | 'corte'
  | 'escova'
  | 'selante'
  | 'botox'
  | 'design_sobrancelhas'
  | 'micropig_sobrancelhas'
  | 'micropig_labial'
  | 'limpeza_pele'
  | 'tratamento_estrias';

export interface SalonService {
  key: ServiceKey;
  name: string;
  priceInfo: string; // textual, com "aproximado", "a partir de"
  category: 'cabelo' | 'sobrancelhas' | 'lábios' | 'pele' | 'tratamento';
  variablePrice?: boolean;
  durationHint?: string; // ex.: "varia conforme o cabelo e profissional"
}

@Injectable()
export class KnowledgeBaseService {
  readonly salonName = 'Roberta Brito';

  private readonly services: Record<ServiceKey, SalonService> = {
    luzes: {
      key: 'luzes',
      name: 'Luzes',
      priceInfo: 'valor aproximado entre R$ 300 e R$ 400, dependendo do seu cabelo',
      category: 'cabelo',
      variablePrice: true,
      durationHint: 'varia conforme o cabelo e o profissional',
    },
    progressiva: {
      key: 'progressiva',
      name: 'Progressiva',
      priceInfo: 'valor aproximado de R$ 200',
      category: 'cabelo',
      variablePrice: true,
      durationHint: 'varia conforme o cabelo e o profissional',
    },
    corte: {
      key: 'corte',
      name: 'Corte',
      priceInfo: 'a partir de R$ 50 (geralmente entre R$ 50 e R$ 70)',
      category: 'cabelo',
      variablePrice: true,
      durationHint: 'varia conforme o cabelo e o profissional',
    },
    escova: {
      key: 'escova',
      name: 'Escova',
      priceInfo: 'valor aproximado de R$ 60',
      category: 'cabelo',
      variablePrice: true,
      durationHint: 'varia conforme o cabelo e o profissional',
    },
    selante: {
      key: 'selante',
      name: 'Selante',
      priceInfo: 'valor aproximado de R$ 180',
      category: 'cabelo',
      variablePrice: true,
      durationHint: 'varia conforme o cabelo e o profissional',
    },
    botox: {
      key: 'botox',
      name: 'Botox',
      priceInfo: 'valor aproximado de R$ 100',
      category: 'cabelo',
      variablePrice: true,
      durationHint: 'varia conforme o cabelo e o profissional',
    },
    design_sobrancelhas: {
      key: 'design_sobrancelhas',
      name: 'Design de sobrancelhas',
      priceInfo: 'valor sob consulta, geralmente acessível',
      category: 'sobrancelhas',
      variablePrice: true,
      durationHint: 'varia conforme o desenho desejado',
    },
    micropig_sobrancelhas: {
      key: 'micropig_sobrancelhas',
      name: 'Micropigmentação nas sobrancelhas (microblading)',
      priceInfo: 'R$ 350 + R$ 100 do retoque',
      category: 'sobrancelhas',
      variablePrice: false,
      durationHint: 'avaliação rápida e procedimento com duração estendida',
    },
    micropig_labial: {
      key: 'micropig_labial',
      name: 'Micropigmentação labial',
      priceInfo: 'aproximadamente R$ 400',
      category: 'lábios',
      variablePrice: true,
      durationHint: 'avaliação rápida e procedimento com duração estendida',
    },
    limpeza_pele: {
      key: 'limpeza_pele',
      name: 'Limpeza de pele',
      priceInfo: 'aproximadamente R$ 130',
      category: 'pele',
      variablePrice: true,
      durationHint: 'varia conforme a pele e o protocolo',
    },
    tratamento_estrias: {
      key: 'tratamento_estrias',
      name: 'Tratamento de estrias',
      priceInfo: 'sob avaliação presencial',
      category: 'tratamento',
      variablePrice: true,
      durationHint: 'requer avaliação presencial',
    },
  };

  getServiceByKey(key: ServiceKey): SalonService | undefined {
    return this.services[key];
  }

  getServiceByName(text: string): SalonService | undefined {
    const normalized = text.toLowerCase();
    return Object.values(this.services).find((s) => normalized.includes(s.name.toLowerCase()) || normalized.includes(s.key.replace(/_/g, ' ')));
  }

  listServices(): SalonService[] {
    return Object.values(this.services);
  }

  getOffTopicRedirect(): string {
    return 'Meu foco é te ajudar com os serviços e agendamentos do nosso salão. Você tem alguma dúvida sobre nossos tratamentos ou gostaria de marcar um horário?';
  }
}


