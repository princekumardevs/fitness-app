import { trimHistory, trimToolResultContent } from './context.js';
/**
 * Groq LLM provider — OpenAI-compatible REST API.
 * Base URL: https://api.groq.com/openai/v1
 *
 * Rate-limit headers read and exposed; throws typed errors for callers to handle.
 */

import {
  type LlmProvider,
  type ChatParams,
  type ChatResult,
  type ToolCallParams,
  type ToolCallResult,
  type JsonParams,
  type UsageStats,
  type RateLimitInfo,
  type ToolCallRef,
  type LlmMessage,
  type TokenBudget,
  DEFAULT_BUDGET,
  LlmRateLimitError,
  LlmContextTooLargeError,
  LlmUnavailableError,
} from './types.js';

// ─── OpenAI-wire-format types (Groq is OpenAI-compatible) ────────────────────

interface OAIMessage {
  role: string;
  content: string | null;
  tool_calls?: Array<{
    id: string;
    type: 'function';
    function: { name: string; arguments: string };
  }>;
  tool_call_id?: string;
  name?: string;
}

interface OAITool {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: unknown;
  };
}

interface OAIResponse {
  id: string;
  choices: Array<{
    message: {
      role: string;
      content: string | null;
      tool_calls?: Array<{
        id: string;
        type: 'function';
        function: { name: string; arguments: string };
      }>;
    };
    finish_reason: string;
  }>;
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

interface OAIStreamChunk {
  choices: Array<{
    delta: { content?: string };
    finish_reason: string | null;
  }>;
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function parseRateLimitHeaders(headers: Headers): RateLimitInfo {
  const info: RateLimitInfo = {};

  const limitReq = headers.get('x-ratelimit-limit-requests');
  const limitTok = headers.get('x-ratelimit-limit-tokens');
  const remReq = headers.get('x-ratelimit-remaining-requests');
  const remTok = headers.get('x-ratelimit-remaining-tokens');
  const resetReq = headers.get('x-ratelimit-reset-requests');
  const resetTok = headers.get('x-ratelimit-reset-tokens');
  const retryAfter = headers.get('retry-after');

  if (limitReq) info.limitRequests = parseInt(limitReq, 10);
  if (limitTok) info.limitTokens = parseInt(limitTok, 10);
  if (remReq) info.remainingRequests = parseInt(remReq, 10);
  if (remTok) info.remainingTokens = parseInt(remTok, 10);
  if (resetReq) info.resetRequestsMs = parseGroqResetDuration(resetReq);
  if (resetTok) info.resetTokensMs = parseGroqResetDuration(resetTok);
  if (retryAfter) info.retryAfterMs = parseFloat(retryAfter) * 1000;

  return info;
}

/** Groq uses "1.234s" or "1234ms" format for reset times */
function parseGroqResetDuration(s: string): number {
  const parts = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+(?:\.\d+)?)s)?(?:(\d+(?:\.\d+)?)ms)?$/.exec(s);
  if (!parts) return NaN;
  return (
    Number(parts[1] ?? 0) * 3600000 +
    Number(parts[2] ?? 0) * 60000 +
    Number(parts[3] ?? 0) * 1000 +
    Number(parts[4] ?? 0)
  );
}

function applyBudget(budget: Partial<TokenBudget> | undefined): TokenBudget {
  return { ...DEFAULT_BUDGET, ...budget };
}

function trimSystemPrompt(prompt: string, maxChars: number): string {
  if (prompt.length <= maxChars) return prompt;
  return prompt.slice(0, maxChars - 3) + '...';
}

/** Convert our internal LlmMessage[] to OpenAI wire format */
function toOAIMessages(messages: LlmMessage[], maxToolResultChars: number): OAIMessage[] {
  const result: OAIMessage[] = [];
  for (const m of messages) {
    if (m.role === 'tool' && m.toolResult) {
      result.push({
        role: 'tool',
        content: trimToolResultContent(m.toolResult.content, maxToolResultChars),
        tool_call_id: m.toolResult.toolCallId,
        name: m.toolResult.name,
      });
    } else if (m.role === 'assistant' && m.toolCalls && m.toolCalls.length > 0) {
      result.push({
        role: 'assistant',
        content: null,
        tool_calls: m.toolCalls.map((tc) => ({
          id: tc.id,
          type: 'function' as const,
          function: {
            name: tc.name,
            arguments: JSON.stringify(tc.args),
          },
        })),
      });
    } else {
      result.push({
        role: m.role,
        content: m.content,
      });
    }
  }
  return result;
}

function toOAITools(tools: ToolCallParams['tools']): OAITool[] {
  return tools.map((t) => ({
    type: 'function',
    function: {
      name: t.name,
      description: t.description,
      parameters: t.parameters,
    },
  }));
}

function extractUsage(response: OAIResponse): UsageStats | undefined {
  if (!response.usage) return undefined;
  return {
    promptTokens: response.usage.prompt_tokens,
    completionTokens: response.usage.completion_tokens,
    totalTokens: response.usage.total_tokens,
  };
}

// ─── Provider ─────────────────────────────────────────────────────────────────

export class GroqProvider implements LlmProvider {
  constructor(
    private readonly apiKey: string,
    private readonly chatModel: string,
    private readonly parserModel: string,
    private readonly baseUrl: string = 'https://api.groq.com/openai/v1',
    readonly name: 'groq' | 'cloudflare' = 'groq',
  ) {}

  private reasoning(model: string) {
    return this.name === 'groq' && model.startsWith('openai/gpt-oss-')
      ? { reasoning_effort: 'low' }
      : {};
  }

  // ─── Internal fetch helper ───────────────────────────────────────────────

  private async callApi(
    endpoint: string,
    body: Record<string, unknown>,
    signal?: AbortSignal,
  ): Promise<{ data: OAIResponse; rl: RateLimitInfo }> {
    const url = `${this.baseUrl}${endpoint}`;
    const res = await fetch(url, {
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(18000)])
        : AbortSignal.timeout(18000),
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ...this.reasoning(String(body.model)), ...body }),
    });

    const rl = parseRateLimitHeaders(res.headers);

    if (res.status === 429) {
      throw new LlmRateLimitError(this.name, rl);
    }
    if (res.status === 413) {
      throw new LlmContextTooLargeError(this.name);
    }
    if (!res.ok) {
      throw new LlmUnavailableError(this.name);
    }

    const data = (await res.json()) as OAIResponse;
    const choice = data.choices[0];
    if (
      !choice ||
      !['stop', 'tool_calls'].includes(choice.finish_reason) ||
      (!choice.message.tool_calls?.length && !choice.message.content?.trim())
    )
      throw new LlmUnavailableError(this.name);
    return { data, rl };
  }

  // ─── chat ────────────────────────────────────────────────────────────────

  async chat(params: ChatParams): Promise<ChatResult> {
    const budget = applyBudget(params.budget);
    const systemPrompt = trimSystemPrompt(params.systemPrompt, budget.maxSystemPromptChars);
    const history = trimHistory(params.messages, budget.maxHistoryMessages);

    const messages: OAIMessage[] = [
      { role: 'system', content: systemPrompt },
      ...toOAIMessages(history, budget.maxToolResultChars),
    ];

    const { data } = await this.callApi(
      '/chat/completions',
      {
        model: this.chatModel,
        messages,
        max_tokens: budget.maxTokens,
      },
      params.signal,
    );

    return {
      text: data.choices[0]?.message.content ?? '',
      usage: extractUsage(data),
    };
  }

  // ─── toolCall ────────────────────────────────────────────────────────────

  async toolCall(params: ToolCallParams): Promise<ToolCallResult> {
    const budget = applyBudget(params.budget);
    const systemPrompt = trimSystemPrompt(params.systemPrompt, budget.maxSystemPromptChars);
    const history = trimHistory(params.messages, budget.maxHistoryMessages);

    const messages: OAIMessage[] = [
      { role: 'system', content: systemPrompt },
      ...toOAIMessages(history, budget.maxToolResultChars),
    ];

    const { data } = await this.callApi(
      '/chat/completions',
      {
        model: this.chatModel,
        messages,
        tools: toOAITools(params.tools),
        tool_choice: 'auto',
        max_tokens: budget.maxTokens,
      },
      params.signal,
    );

    const choice = data.choices[0];
    if (!choice) {
      return { text: '', usage: extractUsage(data) };
    }

    // Model wants to call tools
    if (choice.message.tool_calls && choice.message.tool_calls.length > 0) {
      const toolCalls: ToolCallRef[] = choice.message.tool_calls.map((tc) => {
        const args: unknown = JSON.parse(tc.function.arguments || '{}');
        if (!args || Array.isArray(args) || typeof args !== 'object')
          throw new LlmUnavailableError(this.name);
        return { id: tc.id, name: tc.function.name, args: args as Record<string, unknown> };
      });
      return { toolCalls, usage: extractUsage(data) };
    }

    // Final text
    return {
      text: choice.message.content ?? '',
      usage: extractUsage(data),
    };
  }

  // ─── jsonOutput ──────────────────────────────────────────────────────────

  async jsonOutput(params: JsonParams): Promise<string> {
    const budget = applyBudget(params.budget);
    const systemPrompt = trimSystemPrompt(params.systemPrompt, budget.maxSystemPromptChars);

    const { data } = await this.callApi('/chat/completions', {
      model: this.parserModel,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: params.userPrompt },
      ],
      response_format: { type: 'json_object' },
      max_tokens: budget.maxTokens,
    });

    return data.choices[0]?.message.content ?? '';
  }

  // ─── stream ──────────────────────────────────────────────────────────────

  async stream(params: ChatParams, onDelta: (chunk: string) => void): Promise<ChatResult> {
    const budget = applyBudget(params.budget);
    const systemPrompt = trimSystemPrompt(params.systemPrompt, budget.maxSystemPromptChars);
    const history = trimHistory(params.messages, budget.maxHistoryMessages);

    const messages: OAIMessage[] = [
      { role: 'system', content: systemPrompt },
      ...toOAIMessages(history, budget.maxToolResultChars),
    ];

    const url = `${this.baseUrl}/chat/completions`;
    const res = await fetch(url, {
      signal: params.signal
        ? AbortSignal.any([params.signal, AbortSignal.timeout(18000)])
        : AbortSignal.timeout(18000),
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: params.quick ? this.parserModel : this.chatModel,
        ...this.reasoning(params.quick ? this.parserModel : this.chatModel),
        messages,
        max_tokens: budget.maxTokens,
        stream: true,
        ...(this.name === 'groq' ? { stream_options: { include_usage: true } } : {}),
      }),
    });

    const rl = parseRateLimitHeaders(res.headers);
    if (res.status === 429) throw new LlmRateLimitError(this.name, rl);
    if (res.status === 413) throw new LlmContextTooLargeError(this.name);
    if (!res.ok) {
      throw new LlmUnavailableError(this.name);
    }

    const reader = res.body?.getReader();
    if (!reader) throw new LlmUnavailableError(this.name, 'No response body');

    const decoder = new TextDecoder();
    let fullText = '';
    let usage: UsageStats | undefined;

    // SSE parsing loop
    let complete = false;
    let buffer = '';
    // eslint-disable-next-line no-constant-condition
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        if (!line.startsWith('data: ')) continue;
        const data = line.slice(6).trim();
        if (data === '[DONE]') {
          complete = true;
          break;
        }

        const chunk = JSON.parse(data) as OAIStreamChunk;
        const finish = chunk.choices[0]?.finish_reason;
        if (finish && finish !== 'stop') throw new LlmUnavailableError(this.name);
        if (finish === 'stop') complete = true;
        const delta = chunk.choices[0]?.delta.content;
        if (delta) {
          fullText += delta;
          onDelta(delta);
        }
        if (chunk.usage) {
          usage = {
            promptTokens: chunk.usage.prompt_tokens,
            completionTokens: chunk.usage.completion_tokens,
            totalTokens: chunk.usage.total_tokens,
          };
        }
      }
    }

    if (!complete || !fullText.trim()) throw new LlmUnavailableError(this.name);
    return { text: fullText, usage };
  }
}
