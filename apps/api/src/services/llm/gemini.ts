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
} from './types.js';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function applyBudget(budget: Partial<TokenBudget> | undefined): TokenBudget {
  return { ...DEFAULT_BUDGET, ...budget };
}

function trimSystemPrompt(prompt: string, maxChars: number): string {
  if (prompt.length <= maxChars) return prompt;
  return prompt.slice(0, maxChars - 3) + '...';
}

function trimHistory(messages: LlmMessage[], maxMessages: number): LlmMessage[] {
  if (messages.length <= maxMessages) return messages;
  return messages.slice(-maxMessages);
}

function trimToolResultContent(content: string, maxChars: number): string {
  if (content.length <= maxChars) return content;
  return content.slice(0, maxChars - 20) + ' ...[truncated]';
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
    this.ai = new GoogleGenAI({ apiKey });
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
          systemInstruction: systemPrompt,
          maxOutputTokens: budget.maxTokens,
        },
      });

      const usage = this.extractUsage(response);
      return { text: response.text ?? '', usage };
    } catch (err) {
      throw new LlmUnavailableError(this.name, err instanceof Error ? err.message : String(err));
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
          systemInstruction: systemPrompt,
          tools: [{ functionDeclarations }],
          maxOutputTokens: budget.maxTokens,
        },
      });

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
      throw new LlmUnavailableError(this.name, err instanceof Error ? err.message : String(err));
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

      return response.text ?? '';
    } catch (err) {
      throw new LlmUnavailableError(this.name, err instanceof Error ? err.message : String(err));
    }
  }

  // ─── stream ──────────────────────────────────────────────────────────────
  // Gemini doesn't stream in the same way as OpenAI; simulate by emitting
  // the full response as a single chunk (matches existing coach.ts behaviour).

  async stream(params: ChatParams, onDelta: (chunk: string) => void): Promise<ChatResult> {
    const result = await this.chat(params);
    if (result.text) {
      onDelta(result.text);
    }
    return result;
  }

  // ─── Helpers ─────────────────────────────────────────────────────────────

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
