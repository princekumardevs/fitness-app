import { it, expect, vi, afterEach } from 'vitest';
import { GroqProvider } from '../services/llm/groq.js';
import { GeminiProvider } from '../services/llm/gemini.js';
import { LlmRateLimitError } from '../services/llm/types.js';
const generateContent = vi.hoisted(() => vi.fn());
vi.mock('@google/genai', () => ({
  GoogleGenAI: class {
    models = { generateContent };
  },
}));
afterEach(() => {
  vi.unstubAllGlobals();
  generateContent.mockReset();
});
const params = { systemPrompt: 'test', userPrompt: 'log' };
it('rejects token-limited Groq JSON even when syntactically complete', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(
      Response.json({
        choices: [{ message: { content: '{"sets":[]}' }, finish_reason: 'length' }],
      }),
    ),
  );
  await expect(new GroqProvider('test', 'chat', 'parser').jsonOutput(params)).rejects.toThrow();
});
it('rejects Gemini token limits and classifies rate limits', async () => {
  generateContent
    .mockResolvedValueOnce({ text: '{}', candidates: [{ finishReason: 'MAX_TOKENS' }] })
    .mockRejectedValueOnce({ status: 429 });
  const provider = new GeminiProvider('test', 'model');
  await expect(provider.jsonOutput(params)).rejects.toThrow();
  await expect(provider.jsonOutput(params)).rejects.toBeInstanceOf(LlmRateLimitError);
});
it('keeps the user question with tool responses and bounds oversized Gemini tool JSON', async () => {
  generateContent.mockResolvedValueOnce({ text: 'answer' });
  const content = JSON.stringify({ note: 'a'.repeat(5000) });
  await new GeminiProvider('test', 'model').toolCall({
    systemPrompt: 'test',
    tools: [],
    budget: { maxHistoryMessages: 2 },
    messages: [
      { role: 'user', content: 'question' },
      { role: 'assistant', content: '', toolCalls: [{ name: 'history', id: '1', args: {} }] },
      { role: 'tool', content, toolResult: { name: 'history', toolCallId: '1', content } },
    ],
  });
  const contents = generateContent.mock.calls[0]?.[0].contents;
  expect(contents[0].parts[0].text).toBe('question');
  expect(JSON.stringify(contents)).toContain('truncated');
  expect(JSON.stringify(contents)).not.toContain('a'.repeat(2001));
});
