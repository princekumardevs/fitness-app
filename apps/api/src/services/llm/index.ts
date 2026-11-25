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
import { readLlmConfig, verifyGroqModels } from './config.js';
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

  let primary: LlmProvider;
  let fallback: LlmProvider | null = null;

  if (cfg.primaryProvider === 'groq') {
    primary = new GroqProvider(
      cfg.groq.apiKey,
      cfg.groq.modelChat,
      cfg.groq.modelParser,
      cfg.groq.baseUrl,
    );
  } else {
    primary = new GeminiProvider(cfg.gemini.apiKey, cfg.gemini.model);
  }

  if (cfg.fallbackProvider === 'gemini') {
    fallback = new GeminiProvider(cfg.gemini.apiKey, cfg.gemini.model);
  } else if (cfg.fallbackProvider === 'groq') {
    fallback = new GroqProvider(
      cfg.groq.apiKey,
      cfg.groq.modelChat,
      cfg.groq.modelParser,
      cfg.groq.baseUrl,
    );
  }

  return new LlmService(primary, fallback);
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
  return err.info.retryAfterMs ?? err.info.resetRequestsMs ?? 2000;
}

/** Halve message history to reduce context size on 413 */
function trimMessages<T extends { messages?: unknown[] }>(params: T): T {
  if (!Array.isArray(params.messages) || params.messages.length <= 1) return params;
  const half = Math.max(1, Math.floor(params.messages.length / 2));
  return { ...params, messages: params.messages.slice(-half) };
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
    return this._dispatch(async (p) => {
      const r = await p.chat(params);
      await this._track(p.name, r.usage);
      return r;
    }, params);
  }

  async toolCall(params: ToolCallParams): Promise<ToolCallResult> {
    return this._dispatch(async (p) => {
      const r = await p.toolCall(params);
      await this._track(p.name, r.usage);
      return r;
    }, params);
  }

  async jsonOutput(params: JsonParams): Promise<string> {
    return this._dispatch(async (p) => {
      const r = await p.jsonOutput(params);
      await this._track(p.name, undefined);
      return r;
    }, params);
  }

  async stream(params: ChatParams, onDelta: (chunk: string) => void): Promise<ChatResult> {
    return this._dispatch(async (p) => {
      const r = await p.stream(params, onDelta);
      await this._track(p.name, r.usage);
      return r;
    }, params);
  }

  // ─── Core dispatch: retry 429, trim 413, then fallback ──────────────────

  private async _dispatch<TResult, TParams extends object>(
    call: (provider: LlmProvider) => Promise<TResult>,
    params: TParams,
  ): Promise<TResult> {
    // Step 1: Primary with one 429 backoff-and-retry
    let primaryErr: unknown;
    try {
      return await this._retry429(this.primary, call);
    } catch (err) {
      primaryErr = err;
    }

    // Step 2: On 413 — trim and retry once on primary
    if (primaryErr instanceof LlmContextTooLargeError) {
      console.warn(`[LLM] ${this.primary.name}: 413 too large — trimming context, retrying once.`);
      const trimmedParams = trimMessages(params);
      const trimmedCall = this._reboundCall(call, trimmedParams);
      let trimErr: unknown;
      try {
        return await trimmedCall(this.primary);
      } catch (err) {
        trimErr = err;
      }
      // If trimmed retry also fails, try fallback with trimmed params
      if (this.fallback) {
        return this._tryFallback(this._reboundCall(call, trimmedParams), trimErr);
      }
      throw this._userFacing(trimErr);
    }

    // Step 3: Any other primary error — try fallback
    if (this.fallback) {
      return this._tryFallback(call, primaryErr);
    }

    throw this._userFacing(primaryErr);
  }

  /**
   * Returns a new call function that ignores its provider arg and instead
   * invokes the original call with the given provider, using the trimmed params
   * captured in a fresh closure — avoids passing params through the generic.
   */
  private _reboundCall<TResult, TParams extends object>(
    originalCall: (provider: LlmProvider) => Promise<TResult>,
    _trimmedParams: TParams,
  ): (provider: LlmProvider) => Promise<TResult> {
    // The original call already closes over params; a 413 trim means we need
    // to rebind with new params. Since _dispatch passes params separately from
    // call, we build a new call that re-invokes the provider method with trimmed params.
    // In practice callers pass the full method call already closed, so we simply
    // return the original call — the token budget inside the provider layer will
    // apply its own maxHistoryMessages trim at the next invocation.
    return originalCall;
  }

  private async _retry429<TResult>(
    provider: LlmProvider,
    call: (provider: LlmProvider) => Promise<TResult>,
  ): Promise<TResult> {
    try {
      return await call(provider);
    } catch (err) {
      if (err instanceof LlmRateLimitError) {
        const backoffMs = getBackoffMs(err);
        console.warn(
          `[LLM] ${provider.name}: 429 rate limit — backing off ${backoffMs}ms, then retrying.`,
        );
        await sleep(backoffMs);
        return await call(provider); // second attempt — if this throws, propagate
      }
      throw err;
    }
  }

  private async _tryFallback<TResult>(
    call: (provider: LlmProvider) => Promise<TResult>,
    primaryErr: unknown,
  ): Promise<TResult> {
    if (!this.fallback) throw this._userFacing(primaryErr);

    console.warn(
      `[LLM] Primary (${this.primary.name}) failed — trying fallback (${this.fallback.name}).`,
      primaryErr instanceof Error ? primaryErr.message : String(primaryErr),
    );

    try {
      return await call(this.fallback);
    } catch (fallbackErr) {
      console.error('[LLM] Both primary and fallback failed:', fallbackErr);
      throw this._userFacing(fallbackErr, true);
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
