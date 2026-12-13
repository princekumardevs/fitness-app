import type { LlmMessage } from './types.js';

// Keep the question and the most recent complete call/result group together.
export function trimHistory(messages: LlmMessage[], maxMessages: number): LlmMessage[] {
  if (messages.length <= maxMessages) return messages;
  const lastQuestion = messages.map((m) => m.role).lastIndexOf('user');
  let start = Math.max(0, messages.length - Math.max(1, maxMessages));
  if (lastQuestion >= 0 && start > lastQuestion) {
    while (start > lastQuestion && messages[start]?.role === 'tool') start--;
    return start === lastQuestion
      ? messages.slice(start)
      : [messages[lastQuestion]!, ...messages.slice(start)];
  }
  while (start < messages.length && messages[start]?.role === 'tool') start++;
  return messages.slice(start);
}

// Tool results must remain parseable JSON, even after applying the budget.
export function trimToolResultContent(content: string, maxChars: number): string {
  if (content.length <= maxChars) return content;
  const result: Record<string, unknown> = { truncated: true };
  const fields = Object.entries(JSON.parse(content) as Record<string, unknown>);
  for (const [key, value] of fields) {
    if (JSON.stringify({ ...result, [key]: value }).length <= maxChars) result[key] = value;
  }
  for (const [key, value] of fields) {
    if (!Array.isArray(value) || key in result) continue;
    let items: unknown[] = [];
    const newestFirst = key === 'sessions';
    for (const item of newestFirst ? value : [...value].reverse()) {
      const next = newestFirst ? [...items, item] : [item, ...items];
      if (JSON.stringify({ ...result, [key]: next }).length > maxChars) break;
      items = next;
    }
    if (items.length) result[key] = items;
  }
  return JSON.stringify(result);
}
