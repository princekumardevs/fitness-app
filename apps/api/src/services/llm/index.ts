import { trimHistory } from './context.js';
import { DEFAULT_BUDGET } from './types.js';
/**
 * LLM service factory with rate-limit handling, 429/413 fallback, and retry logic.
 *
 * Usage:
 *   import { getLlmService } from './llm/index.js';
 *   const llm = getLlmService();
 *   const result = await llm.toolCall({ systemPrompt: '...', messages: [...], tools: [...] });
 */

import {
  type LlmProvider,
  type ChatParams,
  type ChatResult,
  type ToolCallParams,
  type ToolCallResult,
  type JsonParams,
  type UsageStats,
  LlmRateLimitError,
  LlmContextTooLargeError,
} from './types.js';
import { GroqProvider } from './groq.js';
import { GeminiProvider } from './gemini.js';
import { readLlmConfig, verifyGroqModels, type ProviderName } from './config.js';
import { recordLlmUsage } from '../llmUsage.js';

// Re-export types callers need
export type {
  LlmProvider,
  ChatParams,
  ChatResult,
  ToolCallParams,
  ToolCallResult,
  JsonParams,
  UsageStats,
};
export type {
  TokenBudget,
  LlmMessage,
  ToolDefinition,
  ToolCallRef,
  ToolResultRef,
  RateLimitInfo,
} from './types.js';

// ─── Singleton ────────────────────────────────────────────────────────────────

let _service: LlmService | null = null;

/** Returns the singleton LLM service, creating it on first call. */
export function getLlmService(): LlmService {
  if (!_service) {
    _service = buildLlmService();
  }
  return _service;
}

/** Reset singleton (for tests). */
export function resetLlmService(): void {
  _service = null;
}

/** Inject a mock service (for tests). */
export function setLlmService(service: LlmService): void {
  _service = service;
}

// ─── Builder ──────────────────────────────────────────────────────────────────

function buildLlmService(): LlmService {
  const cfg = readLlmConfig();

  const provider = (name: ProviderName) => {
    if (name === 'cloudflare') {
      const cf = cfg.cloudflare;
      if (!cf?.apiKey) throw new Error('Workers AI is not configured');
      return new GroqProvider(
        cf.apiKey,
        '@cf/openai/gpt-oss-120b',
        '@cf/openai/gpt-oss-20b',
        `https://api.cloudflare.com/client/v4/accounts/${cf.accountId}/ai/v1`,
        'cloudflare',
      );
    }
    return name === 'groq'
      ? new GroqProvider(
          cfg.groq.apiKey,
          cfg.groq.modelChat,
          cfg.groq.modelParser,
          cfg.groq.baseUrl,
        )
      : new GeminiProvider(cfg.gemini.apiKey, cfg.gemini.model);
  };
  const backup = cfg.fallbackProvider;
  const fallback =
    backup !== 'none' && backup !== cfg.primaryProvider && cfg[backup]?.apiKey.trim()
      ? provider(backup)
      : null;
  if (!cfg[cfg.primaryProvider]?.apiKey.trim() && fallback) return new LlmService(fallback, null);
  return new LlmService(provider(cfg.primaryProvider), fallback);
}

/** Call at server startup — verifies model IDs against live Groq list. */
export async function initLlmService(): Promise<void> {
  const cfg = readLlmConfig();
  if (cfg.primaryProvider === 'groq' || cfg.fallbackProvider === 'groq') {
    await verifyGroqModels(cfg);
  }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getBackoffMs(err: LlmRateLimitError): number {
  const delay = err.info.retryAfterMs ?? err.info.resetRequestsMs ?? err.info.resetTokensMs;
  return delay != null && Number.isFinite(delay) && delay >= 0 ? delay : 2000;
}

function trimMessages<T extends ChatParams | JsonParams>(params: T): T {
  if (!('messages' in params)) return params;
  const budget = { ...DEFAULT_BUDGET, ...params.budget };
  const limit = Math.max(
    1,
    Math.floor(Math.min(budget.maxHistoryMessages, params.messages.length) / 2),
  );
  return {
    ...params,
    messages: trimHistory(params.messages, limit),
    budget: {
      ...budget,
      maxHistoryMessages: limit,
      maxToolResultChars: Math.floor(budget.maxToolResultChars / 2),
      maxTokens: Math.max(1, Math.floor(budget.maxTokens / 2)),
    },
  };
}

// ─── LlmService — with retry + fallback ──────────────────────────────────────

export class LlmService {
  constructor(
    private readonly primary: LlmProvider,
    private readonly fallback: LlmProvider | null,
  ) {}

  get primaryName(): string {
    return this.primary.name;
  }
  get fallbackName(): string | null {
    return this.fallback?.name ?? null;
  }

  // ─── Public methods ─────────────────────────────────────────────────────

  async chat(params: ChatParams): Promise<ChatResult> {
    return this._dispatch(async (p, request) => {
      const r = await p.chat(request);
      await this._track(p.name, r.usage);
      return r;
    }, params);
  }

  async toolCall(params: ToolCallParams): Promise<ToolCallResult> {
    return this._dispatch(async (p, request) => {
      const r = await p.toolCall(request);
      await this._track(p.name, r.usage);
      return r;
    }, params);
  }

  async jsonOutput(params: JsonParams): Promise<string> {
    return this._dispatch(async (p, request) => {
      const r = await p.jsonOutput(request);
      await this._track(p.name, undefined);
      return r;
    }, params);
  }

  async stream(params: ChatParams, onDelta: (chunk: string) => void): Promise<ChatResult> {
    let started = false;
    return this._dispatch(
      async (p, request) => {
        const r = await p.stream(request, (chunk) => {
          started = true;
          onDelta(chunk);
        });
        await this._track(p.name, r.usage);
        return r;
      },
      params,
      () => started,
    );
  }

  // ─── Core dispatch: retry 429, trim 413, then fallback ──────────────────

  private async _dispatch<TResult, TParams extends ChatParams | JsonParams>(
    call: (provider: LlmProvider, request: TParams) => Promise<TResult>,
    params: TParams,
    started = () => false,
  ): Promise<TResult> {
    let request = params;
    let retriedRate = false;
    let trimmed = false;
    for (;;) {
      if ('signal' in request) request.signal?.throwIfAborted();
      try {
        return await call(this.primary, request);
      } catch (err) {
        if ('signal' in request) request.signal?.throwIfAborted();
        if (started()) throw this._userFacing(err);
        if (err instanceof LlmRateLimitError && !retriedRate) {
          const delay = getBackoffMs(err);
          // Long reset windows should not tie up a mobile request.
          if (delay <= 10000) {
            retriedRate = true;
            await sleep(delay);
            continue;
          }
        }
        if (err instanceof LlmContextTooLargeError && !trimmed && 'messages' in request) {
          request = trimMessages(request);
          trimmed = true;
          continue;
        }
        if (!this.fallback) throw this._userFacing(err);
        try {
          return await call(this.fallback, request);
        } catch (fallbackErr) {
          throw this._userFacing(fallbackErr, true);
        }
      }
    }
  }

  /** Convert raw errors into user-facing messages — no internal stack traces. */
  private _userFacing(err: unknown, bothFailed = false): Error {
    if (err instanceof LlmRateLimitError) {
      return new Error('AI usage limit reached. Please wait a moment before trying again.');
    }
    if (bothFailed) {
      return new Error(
        'The AI coach is temporarily unavailable. Please try again in a few minutes.',
      );
    }
    return new Error('The AI coach is temporarily unavailable. Please try again shortly.');
  }

  private async _track(provider: string, usage: UsageStats | undefined): Promise<void> {
    try {
      await recordLlmUsage(provider, 1, usage?.promptTokens ?? 0, usage?.completionTokens ?? 0);
    } catch {
      // Non-fatal
    }
  }
}
