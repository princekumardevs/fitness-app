import { trimHistory, trimToolResultContent } from './context.js';
/**
 * Gemini LLM provider — wraps existing @google/genai SDK.
 * Acts as the fallback provider and handles vision if needed.
 */

import { GoogleGenAI, type Content, type Part } from '@google/genai';
import {
  type LlmProvider,
  type ChatParams,
  type ChatResult,
  type ToolCallParams,
  type ToolCallResult,
  type JsonParams,
  type UsageStats,
  type LlmMessage,
  type ToolCallRef,
  type TokenBudget,
  DEFAULT_BUDGET,
  LlmUnavailableError,
  LlmRateLimitError,
  LlmContextTooLargeError,
} from './types.js';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function classifyError(err: unknown) {
  const status = err && typeof err === 'object' && 'status' in err ? err.status : undefined;
  if (status === 429) return new LlmRateLimitError('gemini', {});
  if (status === 413) return new LlmContextTooLargeError('gemini');
  return new LlmUnavailableError('gemini');
}

function applyBudget(budget: Partial<TokenBudget> | undefined): TokenBudget {
  return { ...DEFAULT_BUDGET, ...budget };
}

function trimSystemPrompt(prompt: string, maxChars: number): string {
  if (prompt.length <= maxChars) return prompt;
  return prompt.slice(0, maxChars - 3) + '...';
}

/** Convert our LlmMessage[] to Gemini Content[] format */
function toGeminiContents(messages: LlmMessage[], maxToolResultChars: number): Content[] {
  const contents: Content[] = [];

  for (const m of messages) {
    if (m.role === 'system') continue; // system is passed separately

    if (m.role === 'tool' && m.toolResult) {
      contents.push({
        role: 'user',
        parts: [
          {
            functionResponse: {
              name: m.toolResult.name,
              response: {
                output: JSON.parse(trimToolResultContent(m.toolResult.content, maxToolResultChars)),
              },
            },
          } as Part,
        ],
      });
    } else if (m.role === 'assistant' && m.toolCalls && m.toolCalls.length > 0) {
      contents.push({
        role: 'model',
        parts: m.toolCalls.map(
          (tc) =>
            ({
              functionCall: {
                name: tc.name,
                args: tc.args,
              },
            }) as Part,
        ),
      });
    } else {
      contents.push({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      });
    }
  }

  return contents;
}

// ─── Provider ─────────────────────────────────────────────────────────────────

export class GeminiProvider implements LlmProvider {
  readonly name = 'gemini';

  private readonly ai: GoogleGenAI;

  constructor(
    apiKey: string,
    private readonly model: string,
  ) {
    this.ai = new GoogleGenAI({ apiKey, httpOptions: { timeout: 18000 } });
  }

  // ─── chat ────────────────────────────────────────────────────────────────

  async chat(params: ChatParams): Promise<ChatResult> {
    const budget = applyBudget(params.budget);
    const systemPrompt = trimSystemPrompt(params.systemPrompt, budget.maxSystemPromptChars);
    const history = trimHistory(params.messages, budget.maxHistoryMessages);

    try {
      const response = await this.ai.models.generateContent({
        model: this.model,
        contents: toGeminiContents(history, budget.maxToolResultChars),
        config: {
          abortSignal: params.signal,
          systemInstruction: systemPrompt,
          maxOutputTokens: budget.maxTokens,
        },
      });
      this.checkResponse(response);

      const usage = this.extractUsage(response);
      return { text: response.text ?? '', usage };
    } catch (err) {
      throw classifyError(err);
    }
  }

  // ─── toolCall ────────────────────────────────────────────────────────────

  async toolCall(params: ToolCallParams): Promise<ToolCallResult> {
    const budget = applyBudget(params.budget);
    const systemPrompt = trimSystemPrompt(params.systemPrompt, budget.maxSystemPromptChars);
    const history = trimHistory(params.messages, budget.maxHistoryMessages);

    // Convert our ToolDefinition (plain JSON Schema) to Gemini FunctionDeclaration format.
    // The SDK's Schema type uses a Type enum but Gemini accepts plain JSON Schema strings at runtime.
    const functionDeclarations = params.tools.map((t) => ({
      name: t.name,
      description: t.description,
      parameters: t.parameters,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    })) as unknown as any[];

    try {
      const response = await this.ai.models.generateContent({
        model: this.model,
        contents: toGeminiContents(history, budget.maxToolResultChars),
        config: {
          abortSignal: params.signal,
          systemInstruction: systemPrompt,
          tools: [{ functionDeclarations }],
          maxOutputTokens: budget.maxTokens,
        },
      });
      this.checkResponse(response);

      if (response.functionCalls && response.functionCalls.length > 0) {
        const toolCalls: ToolCallRef[] = response.functionCalls.map((fc) => ({
          id: fc.name ?? 'unknown',
          name: fc.name ?? 'unknown',
          args: (fc.args as Record<string, unknown>) ?? {},
        }));
        return { toolCalls, usage: this.extractUsage(response) };
      }

      return {
        text: response.text ?? '',
        usage: this.extractUsage(response),
      };
    } catch (err) {
      throw classifyError(err);
    }
  }

  // ─── jsonOutput ──────────────────────────────────────────────────────────

  async jsonOutput(params: JsonParams): Promise<string> {
    const budget = applyBudget(params.budget);
    const systemPrompt = trimSystemPrompt(params.systemPrompt, budget.maxSystemPromptChars);

    try {
      const response = await this.ai.models.generateContent({
        model: this.model,
        contents: params.userPrompt,
        config: {
          systemInstruction: systemPrompt,
          responseMimeType: 'application/json',
          maxOutputTokens: budget.maxTokens,
        },
      });
      this.checkResponse(response);

      return response.text ?? '';
    } catch (err) {
      throw classifyError(err);
    }
  }

  // ─── stream ──────────────────────────────────────────────────────────────
  async stream(params: ChatParams, onDelta: (chunk: string) => void): Promise<ChatResult> {
    const budget = applyBudget(params.budget);
    try {
      const chunks = await this.ai.models.generateContentStream({
        model: this.model,
        contents: toGeminiContents(
          trimHistory(params.messages, budget.maxHistoryMessages),
          budget.maxToolResultChars,
        ),
        config: {
          systemInstruction: trimSystemPrompt(params.systemPrompt, budget.maxSystemPromptChars),
          maxOutputTokens: budget.maxTokens,
          abortSignal: params.signal,
        },
      });
      let text = '';
      let usage: UsageStats | undefined;
      let complete = false;
      for await (const chunk of chunks) {
        const finish = chunk.candidates?.[0]?.finishReason;
        if (finish && finish !== 'STOP') throw new LlmUnavailableError(this.name);
        if (finish) complete = true;
        if (chunk.text) {
          text += chunk.text;
          onDelta(chunk.text);
        }
        usage = this.extractUsage(chunk) ?? usage;
      }
      if (!text.trim() || !complete) throw new LlmUnavailableError(this.name);
      return { text, usage };
    } catch (err) {
      throw classifyError(err);
    }
  }

  // ─── Helpers ─────────────────────────────────────────────────────────────

  private checkResponse(response: Awaited<ReturnType<typeof this.ai.models.generateContent>>) {
    const finish = response.candidates?.[0]?.finishReason;
    if (
      (finish && finish !== 'STOP') ||
      (!response.functionCalls?.length && !response.text?.trim())
    )
      throw new LlmUnavailableError(this.name);
  }

  private extractUsage(
    response: Awaited<ReturnType<typeof this.ai.models.generateContent>>,
  ): UsageStats | undefined {
    const meta = response.usageMetadata;
    if (!meta) return undefined;
    return {
      promptTokens: meta.promptTokenCount ?? 0,
      completionTokens: meta.candidatesTokenCount ?? 0,
      totalTokens: meta.totalTokenCount ?? 0,
    };
  }
}
