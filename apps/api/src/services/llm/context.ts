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

// A full session can exceed the budget on its own. Keep set order and
// distinguish unknown values from zero, skipped sets, warm-ups and holds.
const setFields = [
  'setIndex',
  'load',
  'loadUnit',
  'reps',
  'rir',
  'seconds',
  'assistance',
  'isWarmup',
  'status',
];
type Row = Record<string, unknown>;
function fitSessions(sessions: Row[], maxChars: number) {
  const kept: Row[] = [];
  const result = { truncated: true, setFields, sessions: kept };
  const fits = () => JSON.stringify(result).length <= maxChars;
  for (const session of sessions) {
    const { exercises, userNotes, skipNote, ...summary } = session;
    const groups: Row[] = [];
    const next: Row = { ...summary, exercises: groups };
    kept.push(next);
    if (!fits()) {
      kept.pop();
      break;
    }
    if (!Array.isArray(exercises)) continue;
    for (const exercise of exercises) {
      const sets: unknown[][] = [];
      groups.push({ exerciseSlug: exercise.exerciseSlug, sets });
      if (!fits()) {
        groups.pop();
        return result;
      }
      for (const set of exercise.sets ?? []) {
        sets.push(setFields.map((key) => set[key] ?? null));
        if (!fits()) {
          sets.pop();
          if (!sets.length) groups.pop();
          return result;
        }
      }
    }
    for (const [key, value] of Object.entries({ userNotes, skipNote })) {
      if (!value) continue;
      next[key] = value;
      if (!fits()) delete next[key];
    }
  }
  return kept.length ? result : { truncated: true };
}

// Tool results must remain parseable JSON, even after applying the budget.
export function trimToolResultContent(content: string, maxChars: number): string {
  if (content.length <= maxChars) return content;
  const result: Record<string, unknown> = { truncated: true };
  const data = JSON.parse(content) as Row;
  if (Array.isArray(data.sessions) && data.sessions[0]?.exercises) {
    return JSON.stringify(fitSessions(data.sessions, maxChars));
  }
  // Preserve the full schedule before allocating space to exercise details.
  // A long Monday should never leave the model with just the weekend.
  if (Array.isArray(data.days) && data.days[0]?.items) {
    const days = data.days.map(({ key, name, kind }) => ({
      key,
      name,
      kind,
      items: [] as unknown[],
    }));
    const compact = {
      ...data,
      truncated: true,
      itemFields: ['exerciseSlug', 'targetSets', 'repMin', 'repMax', 'unit', 'perSide', 'restSec'],
      days,
    };
    if (JSON.stringify(compact).length <= maxChars) {
      for (const [i, day] of data.days.entries()) {
        for (const item of day.items) {
          days[i]!.items.push(compact.itemFields.map((key) => item[key] ?? null));
          if (JSON.stringify(compact).length > maxChars) {
            days[i]!.items.pop();
            return JSON.stringify(compact);
          }
        }
      }
      return JSON.stringify(compact);
    }
  }
  const fields = Object.entries(data);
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
