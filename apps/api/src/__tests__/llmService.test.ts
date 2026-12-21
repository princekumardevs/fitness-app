/**
 * LLM service layer — comprehensive test suite.
 * All 9 scenarios from the design spec, fully mocked (no live API calls).
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  LlmService,
  getLlmService,
  resetLlmService,
  setLlmService,
} from '../services/llm/index.js';
import {
  LlmRateLimitError,
  LlmContextTooLargeError,
  LlmUnavailableError,
} from '../services/llm/types.js';
import type {
  LlmProvider,
  ChatParams,
  ChatResult,
  ToolCallParams,
  ToolCallResult,
  JsonParams,
} from '../services/llm/index.js';

// Mock llmUsage so DB isn't required in unit tests
vi.mock('../services/llmUsage.js', () => ({
  recordLlmUsage: vi.fn().mockResolvedValue(undefined),
  getTodayUsage: vi.fn().mockResolvedValue({ warning: null }),
  LlmUsage: {},
}));

// ─── Mock provider factory ────────────────────────────────────────────────────

function makeMockProvider(name: string) {
  return {
    name,
    chat: vi.fn<LlmProvider['chat']>(),
    toolCall: vi.fn<LlmProvider['toolCall']>(),
    jsonOutput: vi.fn<LlmProvider['jsonOutput']>(),
    stream: vi.fn<LlmProvider['stream']>(),
  } satisfies LlmProvider;
}

// ─── Shared params ────────────────────────────────────────────────────────────

const chatParams: ChatParams = {
  systemPrompt: 'You are a coach.',
  messages: [{ role: 'user', content: 'Hello coach' }],
};

const toolParams: ToolCallParams = {
  systemPrompt: 'You are a coach.',
  messages: [{ role: 'user', content: 'What is my weight trend?' }],
  tools: [
    {
      name: 'get_weight_trend',
      description: 'Gets weight trend',
      parameters: { type: 'object', properties: { days: { type: 'integer' } } },
    },
  ],
};

const jsonParams: JsonParams = {
  systemPrompt: 'Extract JSON.',
  userPrompt: 'incline 15kg 10 reps',
};

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('LlmService', () => {
  let primary: ReturnType<typeof makeMockProvider>;
  let fallback: ReturnType<typeof makeMockProvider>;
  let svc: LlmService;

  beforeEach(() => {
    primary = makeMockProvider('groq');
    fallback = makeMockProvider('gemini');
    svc = new LlmService(primary, fallback);
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
    resetLlmService();
  });

  // ── Scenario 1: Success ───────────────────────────────────────────────────

  describe('1. Success path', () => {
    it('chat() returns primary provider result', async () => {
      const expected: ChatResult = {
        text: 'You are doing great!',
        usage: { promptTokens: 10, completionTokens: 20, totalTokens: 30 },
      };
      primary.chat.mockResolvedValueOnce(expected);

      const result = await svc.chat(chatParams);

      expect(result.text).toBe('You are doing great!');
      expect(primary.chat).toHaveBeenCalledOnce();
      expect(fallback.chat).not.toHaveBeenCalled();
    });

    it('toolCall() returns tool calls on first LLM turn', async () => {
      const expected: ToolCallResult = {
        toolCalls: [{ id: 'tc-1', name: 'get_weight_trend', args: { days: 7 } }],
      };
      primary.toolCall.mockResolvedValueOnce(expected);

      const result = await svc.toolCall(toolParams);

      expect(result.toolCalls).toHaveLength(1);
      expect(result.toolCalls![0]!.name).toBe('get_weight_trend');
    });

    it('jsonOutput() returns raw JSON string from primary', async () => {
      primary.jsonOutput.mockResolvedValueOnce('{"sets":[{"reps":10}]}');

      const result = await svc.jsonOutput(jsonParams);

      expect(result).toContain('"reps":10');
    });

    it('stream() calls onDelta for each chunk and returns final text', async () => {
      const chunks: string[] = [];
      primary.stream.mockImplementationOnce(
        async (_params: ChatParams, onDelta: (c: string) => void) => {
          onDelta('Hello ');
          onDelta('coach!');
          return { text: 'Hello coach!' };
        },
      );

      const result = await svc.stream(chatParams, (c) => chunks.push(c));

      expect(chunks).toEqual(['Hello ', 'coach!']);
      expect(result.text).toBe('Hello coach!');
    });
  });

  // ── Scenario 2: 429 with fallback ─────────────────────────────────────────

  describe('2. 429 with fallback', () => {
    it('retries primary once on 429, then falls back to Gemini on second 429', async () => {
      vi.useFakeTimers();
      const rl = { retryAfterMs: 10 };
      primary.chat
        .mockRejectedValueOnce(new LlmRateLimitError('groq', rl))
        .mockRejectedValueOnce(new LlmRateLimitError('groq', rl));
      fallback.chat.mockResolvedValueOnce({ text: 'From Gemini fallback' });

      const promise = svc.chat(chatParams);
      await vi.runAllTimersAsync();
      const result = await promise;

      expect(result.text).toBe('From Gemini fallback');
      expect(primary.chat).toHaveBeenCalledTimes(2);
      expect(fallback.chat).toHaveBeenCalledOnce();
      vi.useRealTimers();
    });

    it('returns user-facing rate-limit message when both providers 429', async () => {
      vi.useFakeTimers();
      const rl = { retryAfterMs: 10 };
      primary.chat
        .mockRejectedValueOnce(new LlmRateLimitError('groq', rl))
        .mockRejectedValueOnce(new LlmRateLimitError('groq', rl));
      fallback.chat.mockRejectedValueOnce(new LlmRateLimitError('gemini', rl));

      // Collect the settled result without letting the rejection go unhandled.
      // We attach .catch() immediately so there is no unhandled-rejection window,
      // then advance timers, then assert on the settled value.
      let caughtError: Error | null = null;
      const promise = svc.chat(chatParams).catch((e: Error) => {
        caughtError = e;
      });
      await vi.runAllTimersAsync();
      await promise;

      vi.useRealTimers();
      expect(caughtError).not.toBeNull();
      expect(caughtError!.message).toMatch(/AI usage limit reached/);
    });
  });

  // ── Scenario 3: 413 trim and retry ───────────────────────────────────────

  it('does not replay a stream after output has started', async () => {
    primary.stream.mockImplementationOnce(async (_, delta) => {
      delta('partial');
      throw new Error('broken');
    });
    await expect(svc.stream(chatParams, vi.fn())).rejects.toThrow(/unavailable/);
    expect(fallback.stream).not.toHaveBeenCalled();
  });
  it('does not resend an oversized log unchanged to the primary or cut the log', async () => {
    primary.jsonOutput.mockRejectedValueOnce(new LlmContextTooLargeError('groq'));
    fallback.jsonOutput.mockResolvedValueOnce('{}');
    expect(await svc.jsonOutput(jsonParams)).toBe('{}');
    expect(primary.jsonOutput).toHaveBeenCalledOnce();
    expect(fallback.jsonOutput).toHaveBeenCalledWith(jsonParams);
  });
  it('falls back without waiting through a long provider cooldown', async () => {
    primary.chat.mockRejectedValueOnce(new LlmRateLimitError('groq', { retryAfterMs: 3600000 }));
    fallback.chat.mockResolvedValueOnce({ text: 'ok' });
    await expect(svc.chat(chatParams)).resolves.toMatchObject({ text: 'ok' });
    expect(primary.chat).toHaveBeenCalledOnce();
  });
  describe('3. 413 trim context, retry once', () => {
    it('falls back to Gemini after primary 413 and trimmed retry also fails', async () => {
      primary.chat
        .mockRejectedValueOnce(new LlmContextTooLargeError('groq'))
        .mockRejectedValueOnce(new LlmContextTooLargeError('groq'));
      fallback.chat.mockResolvedValueOnce({ text: 'Fallback response' });

      const result = await svc.chat({
        ...chatParams,
        messages: [
          { role: 'user', content: 'msg1' },
          { role: 'assistant', content: 'rep1' },
          { role: 'user', content: 'msg2' },
          { role: 'assistant', content: 'rep2' },
        ],
      });

      expect(result.text).toBe('Fallback response');
      const recent = [
        { role: 'user', content: 'msg2' },
        { role: 'assistant', content: 'rep2' },
      ];
      expect(primary.chat.mock.calls[1]?.[0].messages).toEqual(recent);
      expect(fallback.chat.mock.calls[0]?.[0].messages).toEqual(recent);
      expect(fallback.chat).toHaveBeenCalledOnce();
    });

    it('succeeds on trimmed retry without hitting fallback', async () => {
      primary.chat
        .mockRejectedValueOnce(new LlmContextTooLargeError('groq'))
        .mockResolvedValueOnce({ text: 'Trimmed retry succeeded' });

      const result = await svc.chat(chatParams);

      expect(result.text).toBe('Trimmed retry succeeded');
      expect(fallback.chat).not.toHaveBeenCalled();
    });
  });

  // ── Scenario 4: Bad JSON response ────────────────────────────────────────

  describe('4. Bad JSON from provider', () => {
    it('jsonOutput() propagates empty/garbage string — caller parses defensively', async () => {
      primary.jsonOutput.mockResolvedValueOnce('{ invalid json {{{{');

      const raw = await svc.jsonOutput(jsonParams);

      expect(raw).toContain('invalid json');
    });
  });

  // ── Scenario 5: Tool-call round trip ─────────────────────────────────────

  describe('5. Tool-call round trip', () => {
    it('handles multi-turn: first call returns tool calls, second returns final text', async () => {
      primary.toolCall
        .mockResolvedValueOnce({
          toolCalls: [{ id: 'tc-1', name: 'get_weight_trend', args: { days: 7 } }],
        })
        .mockResolvedValueOnce({
          text: 'Your weight trend over 7 days shows 75.2 kg.',
        });

      const r1 = await svc.toolCall(toolParams);
      expect(r1.toolCalls).toHaveLength(1);
      expect(r1.text).toBeUndefined();

      const r2 = await svc.toolCall({
        ...toolParams,
        messages: [
          ...toolParams.messages,
          { role: 'assistant', content: '', toolCalls: r1.toolCalls! },
          {
            role: 'tool',
            content: '{"weightKg": 75.2}',
            toolResult: {
              toolCallId: 'tc-1',
              name: 'get_weight_trend',
              content: '{"weightKg": 75.2}',
            },
          },
        ],
      });
      expect(r2.text).toContain('75.2 kg');
      expect(r2.toolCalls).toBeUndefined();
    });
  });

  // ── Scenario 6: Streaming ────────────────────────────────────────────────

  describe('6. Streaming', () => {
    it('calls onDelta for every chunk and accumulates full text', async () => {
      const chunks: string[] = [];
      primary.stream.mockImplementationOnce(
        async (_p: ChatParams, onDelta: (c: string) => void) => {
          onDelta('Based ');
          onDelta('on ');
          onDelta('your data...');
          return { text: 'Based on your data...' };
        },
      );

      const result = await svc.stream(chatParams, (c) => chunks.push(c));

      expect(chunks).toEqual(['Based ', 'on ', 'your data...']);
      expect(result.text).toBe('Based on your data...');
    });
  });

  // ── Scenario 7: Missing API key / unavailable ─────────────────────────────

  describe('7. Provider unavailable (missing key / 401)', () => {
    it('falls back to Gemini when Groq provider throws unavailable', async () => {
      primary.chat.mockRejectedValueOnce(
        new LlmUnavailableError('groq', 'HTTP 401: invalid api key'),
      );
      fallback.chat.mockResolvedValueOnce({ text: 'Gemini saved the day' });

      const result = await svc.chat(chatParams);

      expect(result.text).toBe('Gemini saved the day');
      expect(fallback.chat).toHaveBeenCalledOnce();
    });

    it('throws user-facing error when no fallback configured', async () => {
      const noFallbackSvc = new LlmService(primary, null);
      primary.chat.mockRejectedValueOnce(
        new LlmUnavailableError('groq', 'HTTP 401: invalid api key'),
      );

      await expect(noFallbackSvc.chat(chatParams)).rejects.toThrow(/temporarily unavailable/);
    });
  });

  // ── Scenario 8: Model not in live list (startup warning) ─────────────────

  describe('8. Model not in live list (startup warning)', () => {
    it('verifyGroqModels logs a warning but does not throw for unknown model', async () => {
      const { verifyGroqModels } = await import('../services/llm/config.js');
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});

      const originalFetch = globalThis.fetch;
      globalThis.fetch = vi.fn().mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers(),
        json: async () => ({
          data: [{ id: 'llama3-8b-8192' }, { id: 'llama3-70b-8192' }],
        }),
      } as unknown as Response);

      await expect(
        verifyGroqModels({
          primaryProvider: 'groq',
          fallbackProvider: 'gemini',
          groq: {
            apiKey: 'test-key',
            modelChat: 'non-existent-model-120b',
            modelParser: 'non-existent-model-20b',
            baseUrl: 'https://api.groq.com/openai/v1',
          },
          gemini: { apiKey: '', model: 'gemini-2.5-flash' },
          dailyRequestBudget: 200,
          dailyTokenBudget: 50000,
        }),
      ).resolves.not.toThrow();

      expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('NOT found in live models'));

      globalThis.fetch = originalFetch;
      warnSpy.mockRestore();
      infoSpy.mockRestore();
    });
  });

  // ── Scenario 9: Every option fails ─────────────────────────────────────

  describe('9. Both primary and fallback fail', () => {
    it('throws user-facing error (no stack trace in message)', async () => {
      primary.chat.mockRejectedValueOnce(new LlmUnavailableError('groq', 'server error'));
      fallback.chat.mockRejectedValueOnce(new LlmUnavailableError('gemini', 'server error'));

      await expect(svc.chat(chatParams)).rejects.toThrow(
        /temporarily unavailable.*try again in a few minutes/i,
      );
    });

    it('error message contains no stack trace or internal class names', async () => {
      primary.chat.mockRejectedValueOnce(new LlmUnavailableError('groq', 'boom'));
      fallback.chat.mockRejectedValueOnce(new LlmUnavailableError('gemini', 'boom'));

      let errorMessage = '';
      try {
        await svc.chat(chatParams);
      } catch (err) {
        errorMessage = (err as Error).message;
      }

      expect(errorMessage).not.toContain(' at ');
      expect(errorMessage).not.toContain('LlmUnavailableError');
      expect(errorMessage.length).toBeGreaterThan(0);
    });
  });

  // ── Singleton helpers ─────────────────────────────────────────────────────

  describe('Singleton getLlmService()', () => {
    it('uses Workers AI only when explicitly selected and authenticates separately on failover', async () => {
      vi.stubEnv('LLM_PROVIDER_PRIMARY', 'groq');
      vi.stubEnv('LLM_PROVIDER_FALLBACK', 'cloudflare');
      vi.stubEnv('GROQ_API_KEY', 'test-primary');
      vi.stubEnv('CLOUDFLARE_ACCOUNT_ID', 'a'.repeat(32));
      vi.stubEnv('CLOUDFLARE_AI_TOKEN', 'test-backup');
      const fetch = vi
        .fn()
        .mockResolvedValueOnce(new Response(null, { status: 503 }))
        .mockResolvedValueOnce(
          Response.json({
            choices: [{ message: { content: 'backup response' }, finish_reason: 'stop' }],
          }),
        );
      vi.stubGlobal('fetch', fetch);
      try {
        expect(getLlmService().fallbackName).toBe('cloudflare');
        expect((await getLlmService().toolCall(toolParams)).text).toBe('backup response');
        expect(fetch.mock.calls[1]?.[0]).toBe(
          `https://api.cloudflare.com/client/v4/accounts/${'a'.repeat(32)}/ai/v1/chat/completions`,
        );
        expect(fetch.mock.calls[1]?.[1].headers.Authorization).toBe('Bearer test-backup');
        expect(JSON.parse(fetch.mock.calls[1]?.[1].body).model).toBe('@cf/openai/gpt-oss-120b');
        resetLlmService();
        vi.stubEnv('LLM_PROVIDER_FALLBACK', undefined);
        vi.stubEnv('GEMINI_API_KEY', 'test-alternate');
        expect(getLlmService().fallbackName).toBeNull();
      } finally {
        vi.unstubAllGlobals();
        vi.unstubAllEnvs();
      }
    });
    it('uses the configured backup directly when primary credentials are missing', () => {
      vi.stubEnv('LLM_PROVIDER_PRIMARY', 'gemini');
      vi.stubEnv('LLM_PROVIDER_FALLBACK', 'groq');
      vi.stubEnv('GEMINI_API_KEY', '');
      vi.stubEnv('GROQ_API_KEY', 'test');
      try {
        expect(getLlmService().primaryName).toBe('groq');
        expect(getLlmService().fallbackName).toBeNull();
      } finally {
        vi.unstubAllEnvs();
      }
    });
    it('returns the same instance on repeated calls', () => {
      setLlmService(svc);
      expect(getLlmService()).toBe(svc);
      expect(getLlmService()).toBe(svc);
    });

    it('resetLlmService() clears the singleton so next call builds fresh', () => {
      setLlmService(svc);
      resetLlmService();
      const a = getLlmService();
      const b = getLlmService();
      expect(a).toBe(b); // same new instance
      expect(a).not.toBe(svc); // but different from original
    });
  });
});
