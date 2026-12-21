import { it, expect, vi, afterEach } from 'vitest';
import { GroqProvider } from '../services/llm/groq.js';
import { GeminiProvider } from '../services/llm/gemini.js';
import { LlmRateLimitError } from '../services/llm/types.js';
import { trimToolResultContent } from '../services/llm/context.js';
const generateContent = vi.hoisted(() => vi.fn());
const generateContentStream = vi.hoisted(() => vi.fn());
vi.mock('@google/genai', () => ({
  GoogleGenAI: class {
    models = { generateContent, generateContentStream };
  },
}));
afterEach(() => {
  vi.unstubAllGlobals();
  generateContent.mockReset();
  generateContentStream.mockReset();
});
const params = { systemPrompt: 'test', userPrompt: 'log' };
it('keeps the full plan overview when individual day details must be trimmed', () => {
  const days = Array.from({ length: 7 }, (_, i) => ({
    key: `D${i + 1}`,
    kind: 'training',
    items: Array.from({ length: 10 }, () => ({
      exerciseSlug: 'incline-db-press',
      targetSets: 3,
      repMin: 8,
      repMax: 12,
      restSec: 120,
    })),
  }));
  const result = trimToolResultContent(JSON.stringify({ days }), 1000);
  expect(result.length).toBeLessThanOrEqual(1000);
  expect(JSON.parse(result).days).toHaveLength(7);
  expect(JSON.parse(result).days[0].items[0][0]).toBe('incline-db-press');
});
it('streams quick Groq replies from the small model with low reasoning effort', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValue(
      new Response('data: {"choices":[{"delta":{"content":"Ready"}}]}\n\ndata: [DONE]\n\n'),
    );
  vi.stubGlobal('fetch', fetch);
  const delta = vi.fn();
  await new GroqProvider('test', 'openai/gpt-oss-120b', 'openai/gpt-oss-20b').stream(
    { messages: [], systemPrompt: 'test', quick: true },
    delta,
  );
  expect(JSON.parse(fetch.mock.calls[0]?.[1].body)).toMatchObject({
    model: 'openai/gpt-oss-20b',
    stream: true,
    reasoning_effort: 'low',
  });
  expect(delta).toHaveBeenCalledWith('Ready');
});
it('passes actual Gemini chunks through and rejects incomplete streams', async () => {
  const provider = new GeminiProvider('test', 'model');
  const delta = vi.fn();
  generateContentStream
    .mockResolvedValueOnce([
      { text: 'First' },
      { text: ' second', candidates: [{ finishReason: 'STOP' }] },
    ])
    .mockResolvedValueOnce([{ text: 'partial' }]);
  const args = { systemPrompt: 'test', messages: [] };
  expect((await provider.stream(args, delta)).text).toBe('First second');
  expect(delta).toHaveBeenCalledTimes(2);
  await expect(provider.stream(args, delta)).rejects.toThrow();
});
it('retains the newest workout, units, effort and all 18 sets under the tool budget', () => {
  const exercises = Array.from({ length: 6 }, (_, i) => ({
    exerciseSlug: `example-${i}`,
    exerciseName: `Example ${i}`,
    sets: [1, 2, 3].map((setIndex) => ({
      setIndex,
      load: 10,
      loadUnit: 'perHand',
      reps: 10,
      rir: 0,
      isWarmup: false,
      status: 'done',
    })),
  }));
  const content = JSON.stringify({ sessions: [{ date: '2026-01-01', exercises }] });
  expect(content.length).toBeGreaterThan(2000);
  const result = trimToolResultContent(content, 2000);
  expect(result.length).toBeLessThanOrEqual(2000);
  const session = JSON.parse(result).sessions[0];
  expect(session.date).toBe('2026-01-01');
  expect(session.exercises).toHaveLength(6);
  expect(session.exercises[5].sets).toHaveLength(3);
  expect(result).toContain('perHand');
  expect(result).toContain('rir');
});
it('keeps partial evidence even if a single exercise exceeds the entire budget', () => {
  const sets = Array.from({ length: 100 }, (_, i) => ({ setIndex: i + 1, reps: 8 }));
  const content = JSON.stringify({
    sessions: [{ date: '2026-02-01', exercises: [{ exerciseSlug: 'press', sets }] }],
  });
  const result = trimToolResultContent(content, 500);
  expect(result.length).toBeLessThanOrEqual(500);
  expect(JSON.parse(result)).toMatchObject({ truncated: true, sessions: [{ date: '2026-02-01' }] });
  expect(JSON.parse(result).sessions[0].exercises[0].sets.length).toBeGreaterThan(0);
});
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
