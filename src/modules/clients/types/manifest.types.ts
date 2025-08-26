export interface BusinessInfo {
  name: string;
  type: 'beauty-salon' | 'clinic' | 'spa' | 'barbershop';
  description: string;
  personality: {
    name: string;
    tone: 'simpática' | 'profissional' | 'divertida' | 'calma' | 'energética';
    style: 'amigável' | 'formal' | 'casual' | 'técnica';
    language: string;
    emoji_usage: 'none' | 'minimal' | 'moderate' | 'frequent';
  };
  contact: {
    phone?: string;
    email?: string;
    address?: string;
  };
}

export interface Service {
  name: string;
  duration: number; // em minutos
  price: string;
  description: string;
  category: string;
}

export interface ScheduleConfig {
  available_times: string[];
  working_days: string[];
  timezone: string;
}

export interface ConversationConfig {
  stages: {
    greeting: string;
    service_selection: string;
    scheduling: string;
    confirmation: string;
    completed: string;
  };
  welcome_message: string[];
  fallback_message: string[];
  confirmation_message: string;
  error_message: string;
  off_topic_redirect: string;
}

export interface AIConfig {
  model: string;
  temperature: number;
  max_tokens: number;
  system_prompt_template: string;
  message_chunk_size: number;
  delay_between_messages: number;
}

export interface KnowledgeBase {
  off_topic_responses: string[];
  price_inquiries: string[];
  availability_responses: string[];
}

export interface Features {
  multi_message_response: boolean;
  appointment_scheduling: boolean;
  price_inquiries: boolean;
  service_recommendations: boolean;
  conversation_memory: boolean;
  human_fallback: boolean;
}

export interface GoogleCalendarCredentials {
  client_id: string;
  client_secret: string;
  redirect_uri: string;
  refresh_token?: string;
  calendar_id: string;
}

export interface GoogleCalendarSettings {
  timezone: string;
  default_duration_minutes: number;
  allow_double_booking: boolean;
  working_hours: {
    start: string;
    end: string;
  };
  working_days: string[];
}

export interface GoogleCalendarIntegration {
  enabled: boolean;
  credentials: GoogleCalendarCredentials;
  settings: GoogleCalendarSettings;
}

export interface Integrations {
  google_calendar: GoogleCalendarIntegration;
}

export interface ClientMetadata {
  created_at: string;
  updated_at: string;
  version: string;
  status: 'active' | 'inactive' | 'maintenance';
}

export interface ClientConfig {
  business: BusinessInfo;
  integrations?: Integrations;
  services: Record<string, Service>;
  schedule: ScheduleConfig;
  conversation: ConversationConfig;
  ai_config: AIConfig;
  knowledge_base: KnowledgeBase;
  features: Features;
  metadata: ClientMetadata;
}

export interface ManifestConfig {
  version: string;
  workflow: string;
  clients: Record<string, ClientConfig>;
}

// Tipos auxiliares para o workflow
export type ServiceKey = string;
export type ConversationStage = 'greeting' | 'service_selection' | 'scheduling' | 'confirmation' | 'completed';
export type BusinessType = 'beauty-salon' | 'clinic' | 'spa' | 'barbershop';
