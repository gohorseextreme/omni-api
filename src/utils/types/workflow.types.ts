// workflow.types.ts
export interface CustomerData {
  name?: string;
  phone?: string;
  serviceType?: string;
  preferredDate?: string;
  preferredTime?: string;
  notes?: string;
  leadSource?: 'landing_page' | 'organic' | 'referral';
  email?: string;
  age?: number;
  previousClient?: boolean;
}

export interface AppointmentSlot {
  date: string;
  time: string;
  available: boolean;
  duration?: number;
  serviceType?: string;
  price?: number;
}

export interface WorkflowSession {
  threadId: string;
  customerData: CustomerData;
  currentAgent: string;
  appointmentId?: string;
  createdAt: Date;
  lastActivity: Date;
  followUpScheduled?: boolean;
  humanReviewRequested?: boolean;
  isActive: boolean;
  messageHistory?: Array<{
    role: 'user' | 'assistant';
    content: string;
    timestamp: Date;
    agent: string;
  }>;
  handoffHistory?: Array<{
    from: string;
    to: string;
    timestamp: Date;
    reason?: string;
  }>;
  tags?: string[];
  priority?: 'low' | 'medium' | 'high' | 'urgent';
}

export interface CompanyInfo {
  name: string;
  description: string;
  services: ServiceInfo[];
  businessHours: string;
  phone: string;
  email: string;
  city: string;
  state: string;
  address?: string;
  website?: string;
  pricing?: Record<string, number>;
}

export interface ServiceInfo {
  name: string;
  description: string;
  duration: number; // in minutes
  price?: number;
  category?: string;
  requirements?: string[];
}

export interface WorkflowContext {
  session: WorkflowSession;
  companyInfo: CompanyInfo;
  customerMessage?: string;
  metadata?: Record<string, any>;
}

export interface HandoffResult {
  target: string;
  message?: string;
  reason?: string;
  urgency?: 'low' | 'medium' | 'high';
  preserveContext?: boolean;
}

export interface HumanReviewRequest {
  sessionId: string;
  requestType: 'availability_check' | 'complex_query' | 'escalation' | 'quality_check';
  customerData: CustomerData;
  context: string;
  urgency: 'low' | 'medium' | 'high';
  estimatedResponseTime?: number; // in minutes
}

export interface WorkflowAnalytics {
  total: number;
  active: number;
  completed: number;
  abandoned: number;
  humanReviews: number;
  leadSources: Record<string, number>;
  agentDistribution: Record<string, number>;
  conversionRate: number;
  avgSessionDuration: number;
  avgResponseTime: number;
  customerSatisfaction?: number;
  commonIssues: Array<{
    issue: string;
    count: number;
    resolution?: string;
  }>;
}

export interface FollowUpConfig {
  type: 'reminder_24h' | 'reminder_1h' | 'confirmation' | 'feedback' | 'reengagement';
  delay: number; // in milliseconds
  message?: string;
  enabled: boolean;
  maxAttempts?: number;
}

export interface AgentConfig {
  name: string;
  role: string;
  instructions: string;
  tools: string[];
  handoffTargets: string[];
  maxConversationTurns?: number;
  timeoutMinutes?: number;
  escalationTriggers?: string[];
}

export interface WorkflowConfig {
  company: CompanyInfo;
  agents: Record<string, AgentConfig>;
  followUps: FollowUpConfig[];
  businessRules: {
    maxSimultaneousSessions: number;
    sessionTimeoutMinutes: number;
    humanReviewThreshold: number;
    autoCleanupHours: number;
  };
  integrations: {
    whatsapp: boolean;
    calendar: boolean;
    crm: boolean;
    analytics: boolean;
  };
}

export enum AgentType {
  RECEPTIONIST = 'receptionist',
  SDR = 'sdr_agent',
  SCHEDULING = 'scheduling_agent',
  CUSTOMER_CARE = 'customer_care_agent',
  FOLLOW_UP = 'follow_up_agent',
  CONFIRMATION = 'confirmation_agent',
}

export enum SessionStatus {
  ACTIVE = 'active',
  WAITING_HUMAN = 'waiting_human',
  COMPLETED = 'completed',
  ABANDONED = 'abandoned',
  ESCALATED = 'escalated',
  FOLLOW_UP = 'follow_up',
}

export enum MessageType {
  TEXT = 'text',
  QUICK_REPLY = 'quick_reply',
  BUTTONS = 'buttons',
  CAROUSEL = 'carousel',
  IMAGE = 'image',
  DOCUMENT = 'document',
  LOCATION = 'location',
}

export interface QuickReply {
  text: string;
  payload: string;
}

export interface Button {
  text: string;
  payload: string;
  type?: 'postback' | 'web_url';
  url?: string;
}

export interface CarouselItem {
  title: string;
  subtitle?: string;
  imageUrl?: string;
  buttons?: Button[];
}

export interface RichMessage {
  type: MessageType;
  text?: string;
  quickReplies?: QuickReply[];
  buttons?: Button[];
  carousel?: CarouselItem[];
  imageUrl?: string;
  documentUrl?: string;
  location?: {
    latitude: number;
    longitude: number;
    name?: string;
    address?: string;
  };
}

export interface WebhookEvent {
  type: 'message' | 'postback' | 'delivery' | 'read';
  sessionId: string;
  phone: string;
  message?: string;
  payload?: string;
  timestamp: Date;
  metadata?: Record<string, any>;
}

export interface IntegrationConfig {
  whatsapp: {
    apiUrl: string;
    token: string;
    webhookUrl: string;
    verifyToken: string;
  };
  openai: {
    apiKey: string;
    model: string;
    temperature: number;
    maxTokens: number;
  };
  calendar?: {
    provider: 'google' | 'outlook';
    calendarId: string;
    timezone: string;
  };
  crm?: {
    provider: 'hubspot' | 'salesforce' | 'pipedrive';
    apiKey: string;
    endpoint: string;
  };
}

export interface CalendarEvent {
  id: string;
  title: string;
  description?: string;
  startTime: Date;
  endTime: Date;
  attendees: string[];
  location?: string;
  status: 'confirmed' | 'tentative' | 'cancelled';
}

export interface CRMContact {
  id?: string;
  name: string;
  phone: string;
  email?: string;
  source: string;
  status: 'lead' | 'prospect' | 'customer';
  lastContact: Date;
  notes?: string;
  customFields?: Record<string, any>;
}

// Error types
export class WorkflowError extends Error {
  constructor(
    message: string,
    public code: string,
    public sessionId?: string,
    public agent?: string,
  ) {
    super(message);
    this.name = 'WorkflowError';
  }
}

export class AgentError extends WorkflowError {
  constructor(message: string, agent: string, sessionId?: string) {
    super(message, 'AGENT_ERROR', sessionId, agent);
    this.name = 'AgentError';
  }
}

export class HandoffError extends WorkflowError {
  constructor(message: string, from: string, to: string, sessionId?: string) {
    super(`Handoff failed from ${from} to ${to}: ${message}`, 'HANDOFF_ERROR', sessionId);
    this.name = 'HandoffError';
  }
}

export class HumanReviewError extends WorkflowError {
  constructor(message: string, sessionId: string) {
    super(message, 'HUMAN_REVIEW_ERROR', sessionId);
    this.name = 'HumanReviewError';
  }
}

// Utility types
export type AgentResponse = string | RichMessage;

export type HandoffCondition = (
  context: WorkflowContext,
  message: string,
) => boolean;

export type ValidationRule = (
  data: any,
) => { valid: boolean; error?: string };

export interface WorkflowMetrics {
  sessionsCreated: number;
  messagesProcessed: number;
  handoffsExecuted: number;
  humanReviewsRequested: number;
  appointmentsScheduled: number;
  averageResponseTime: number;
  errorRate: number;
  conversionRate: number;
}

export interface HealthStatus {
  status: 'healthy' | 'degraded' | 'unhealthy';
  timestamp: string;
  agents: Record<string, boolean>;
  sessions: {
    total: number;
    active: number;
    stale: number;
  };
  memory: {
    heapUsed: number;
    external: number;
  };
  errors: Array<{
    timestamp: Date;
    error: string;
    count: number;
  }>;
}

// Configuration interfaces
export interface DatabaseConfig {
  host: string;
  port: number;
  database: string;
  username: string;
  password: string;
  ssl?: boolean;
}

export interface RedisConfig {
  host: string;
  port: number;
  password?: string;
  db: number;
}

export interface MonitoringConfig {
  enabled: boolean;
  logLevel: 'error' | 'warn' | 'info' | 'debug';
  metricsEndpoint?: string;
  alerting?: {
    errorThreshold: number;
    responseTimeThreshold: number;
    webhookUrl?: string;
  };
}

// Event types for workflow orchestration
export interface WorkflowEvent {
  type: 'session_created' | 'message_received' | 'handoff_executed' | 'human_review_requested' | 'appointment_scheduled' | 'session_closed';
  sessionId: string;
  timestamp: Date;
  data: Record<string, any>;
  agent?: string;
}

export type WorkflowEventHandler = (event: WorkflowEvent) => Promise<void> | void;

export interface EventSubscription {
  eventType: string;
  handler: WorkflowEventHandler;
  priority?: number;
}

// Context enrichment
export interface ContextEnricher {
  name: string;
  enrich: (context: WorkflowContext) => Promise<WorkflowContext>;
  enabled: boolean;
}

export interface CustomerHistory {
  previousSessions: number;
  lastSessionDate?: Date;
  appointmentHistory: Array<{
    date: Date;
    service: string;
    status: 'completed' | 'no_show' | 'cancelled';
  }>;
  preferences: Record<string, any>;
  notes: string[];
}

// Template system
export interface MessageTemplate {
  id: string;
  name: string;
  content: string;
  variables: string[];
  category: string;
  language: string;
}

export interface TemplateVariable {
  name: string;
  value: string;
  type: 'string' | 'number' | 'date' | 'boolean';
}

// A/B Testing
export interface ExperimentConfig {
  name: string;
  variants: Array<{
    name: string;
    weight: number;
    config: Partial<WorkflowConfig>;
  }>;
  enabled: boolean;
  startDate: Date;
  endDate?: Date;
}

// Quality assurance
export interface QualityRule {
  name: string;
  condition: (context: WorkflowContext, response: string) => boolean;
  action: 'log' | 'flag' | 'escalate' | 'block';
  description: string;
}

export interface QualityScore {
  sessionId: string;
  score: number;
  factors: Array<{
    factor: string;
    score: number;
    weight: number;
  }>;
  recommendations: string[];
}