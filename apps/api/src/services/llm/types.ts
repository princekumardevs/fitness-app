/**
 * LLM provider abstraction — shared types.
 * All providers implement LlmProvider; callers only see these types.
 */

// ─── Tool schema (plain JSON Schema — works with Groq + Gemini) ──────────────

export interface ToolParameterSchema {
  type: string;
  description?: string;
  enum?: string[];
  items?: ToolParameterSchema;
  properties?: Record<string, ToolParameterSchema>;
  required?: string[];
}

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: {
    type: 'object';
    properties: Record<string, ToolParameterSchema>;
    required?: string[];
  };
}

// ─── Message types ────────────────────────────────────────────────────────────

export type MessageRole = 'system' | 'user' | 'assistant' | 'tool';

export interface ToolCallRef {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export interface ToolResultRef {
  toolCallId: string;
  name: string;
  content: string; // JSON-stringified result, max ~500 tokens
}

export interface LlmMessage {
  role: MessageRole;
  content: string;
  toolCalls?: ToolCallRef[]; // present on assistant turn when model calls tools
  toolResult?: ToolResultRef; // present on tool turn
}

// ─── Call params ─────────────────────────────────────────────────────────────

/** Token-budget config — provider layer enforces these before every call */
export interface TokenBudget {
  /** Max history messages to include (default 6) */
  maxHistoryMessages: number;
  /** Max characters for each tool result (~4 chars/token, so 500 tok ≈ 2000 chars) */
  maxToolResultChars: number;
  /** max_tokens for the completion (default 600) */
  maxTokens: number;
  /** Max characters for the system prompt (~3200 chars ≈ 800 tok) */
  maxSystemPromptChars: number;
}

export const DEFAULT_BUDGET: TokenBudget = {
  maxHistoryMessages: 6,
  maxToolResultChars: 2000,
  maxTokens: 600,
  maxSystemPromptChars: 3200,
};

export interface ChatParams {
  quick?: boolean;
  signal?: AbortSignal;
  systemPrompt: string;
  messages: LlmMessage[];
  budget?: Partial<TokenBudget>;
}

export interface ToolCallParams extends ChatParams {
  tools: ToolDefinition[];
}

export interface JsonParams {
  systemPrompt: string;
  userPrompt: string;
  budget?: Partial<TokenBudget>;
}

// ─── Results ──────────────────────────────────────────────────────────────────

export interface UsageStats {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface ChatResult {
  text: string;
  usage?: UsageStats;
}

export interface ToolCallResult {
  /** Set if model wants to call tools */
  toolCalls?: ToolCallRef[];
  /** Set if model produced final text (no more tool calls) */
  text?: string;
  usage?: UsageStats;
}

// ─── Provider interface ───────────────────────────────────────────────────────

export interface LlmProvider {
  /** Provider name for logging */
  readonly name: string;
  /** Simple chat (no tools) */
  chat(params: ChatParams): Promise<ChatResult>;
  /** One turn of a tool-call loop */
  toolCall(params: ToolCallParams): Promise<ToolCallResult>;
  /** JSON-schema-constrained output — returns parsed object */
  jsonOutput(params: JsonParams): Promise<string>;
  /** Streaming chat — calls onDelta for each text chunk, returns final text */
  stream(params: ChatParams, onDelta: (chunk: string) => void): Promise<ChatResult>;
}

// ─── Rate-limit info parsed from response headers ────────────────────────────

export interface RateLimitInfo {
  limitRequests?: number;
  limitTokens?: number;
  remainingRequests?: number;
  remainingTokens?: number;
  resetRequestsMs?: number; // ms until request limit resets
  resetTokensMs?: number; // ms until token limit resets
  retryAfterMs?: number; // from Retry-After header
}

// ─── Errors ───────────────────────────────────────────────────────────────────

export class LlmRateLimitError extends Error {
  constructor(
    public readonly provider: string,
    public readonly info: RateLimitInfo,
  ) {
    super(`${provider}: rate limit hit`);
    this.name = 'LlmRateLimitError';
  }
}

export class LlmContextTooLargeError extends Error {
  constructor(public readonly provider: string) {
    super(`${provider}: request too large (413)`);
    this.name = 'LlmContextTooLargeError';
  }
}

export class LlmUnavailableError extends Error {
  constructor(
    public readonly provider: string,
    cause?: string,
  ) {
    super(`${provider}: ${cause ?? 'unavailable'}`);
    this.name = 'LlmUnavailableError';
  }
}
