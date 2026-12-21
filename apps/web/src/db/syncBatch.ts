import type { apiClient } from '../api/client.js';
import type { SyncQueueItem } from './index.js';

type WireOperation = Parameters<typeof apiClient.sync>[0][number];
type Result = Awaited<ReturnType<typeof apiClient.sync>>['results'][number];

// Express accepts 50 KiB. Reserve 10% for grouped requests. An indivisible
// operation may use the full limit when it fits in its own JSON envelope.
const BODY_LIMIT = 50 * 1024;
const GROUP_LIMIT = 45 * 1024;
const MAX_OPERATIONS = 100;
const encoder = new TextEncoder();
const envelopeBytes = encoder.encode(JSON.stringify({ operations: [] })).length;

export function reKeyPullUpSlug(payload: Record<string, unknown>): Record<string, unknown> {
  const ex = payload['exercise'];
  if (ex === 'pull-up' || ex === 'pullup') {
    const load = payload['load'];
    const targetSlug = typeof load === 'number' && load > 0 ? 'weighted-pull-up' : 'pull-up-bw';
    return { ...payload, exercise: targetSlug };
  }
  return payload;
}

export function wireOperation(item: SyncQueueItem): WireOperation {
  // JSON omits undefined. Only explicit clears use the existing nullable wire fields.
  const payload = { ...item.payload };
  if (item.entity === 'set' && item.action === 'upsert') {
    for (const field of ['seconds', 'load', 'reps', 'rir']) {
      if (field in payload && payload[field] === undefined) payload[field] = null;
    }
  }
  return {
    id: item.opId,
    entity: item.entity,
    action: item.action,
    clientId: item.clientId,
    updatedAt: item.updatedAt,
    payload: item.entity === 'set' ? reKeyPullUpSlug(payload) : item.payload,
  };
}

type Planned = { item: SyncQueueItem; before: SyncQueueItem[]; ambiguous: boolean };

// A transmitted create loses isNew=true before the request. Include retries,
// old creates without that flag and restorations. Ordinary notes on an
// existing session don't make it a new prerequisite for an earlier set.
export function planQueue(rows: SyncQueueItem[]): Planned[] {
  const parents = new Map<string, SyncQueueItem>();
  const ids = new Set<string>(),
    duplicates = new Set<string>();
  for (const row of rows) {
    if (
      row.entity === 'session' &&
      row.action === 'upsert' &&
      (row.isNew !== undefined ||
        row.payload.clientId === row.clientId ||
        row.payload.date !== undefined ||
        row.payload.deletedAt === null)
    ) {
      parents.set(row.clientId, row);
    }
    if (row.status === 'failed') continue;
    if (ids.has(row.opId)) duplicates.add(row.opId);
    ids.add(row.opId);
  }
  const prior = new Map<string, SyncQueueItem>();
  const ordered: Planned[] = [],
    deferred: Planned[] = [];
  for (const item of rows) {
    if (item.status === 'failed') continue;
    const key = item.entity + ':' + item.clientId;
    const previous = prior.get(key);
    prior.set(key, item);
    const parent =
      item.entity === 'replacement'
        ? parents.get(item.clientId)
        : item.entity === 'set' && typeof item.payload.sessionId === 'string'
          ? parents.get(item.payload.sessionId)
          : undefined;
    const before: SyncQueueItem[] = [];
    if (parent) before.push(parent);
    if (previous) before.push(previous);
    if (
      item.entity === 'replacement' ||
      item.payload.mapping !== undefined ||
      item.payload.finishedAt
    ) {
      const sessionId = item.entity === 'set' ? item.payload.sessionId : item.clientId;
      for (const row of rows) {
        if (row.id! >= item.id!) continue;
        if (row.entity === 'replacement' && row.clientId === sessionId) before.push(row);
        if (
          item.entity === 'replacement' &&
          row.entity === 'set' &&
          row.payload.mapping &&
          row.payload.sessionId === sessionId
        )
          before.push(row);
      }
    }
    if (
      item.entity === 'session' &&
      item.payload.status === 'completed' &&
      item.payload.finishedAt
    ) {
      for (const row of rows)
        if (row.entity === 'set' && row.payload.sessionId === item.clientId && row.id! < item.id!)
          before.push(row);
    }
    // Older queues can contain a child ahead of its parent.
    const target = parent && parent.id! > item.id! ? deferred : ordered;
    target.push({ item, before, ambiguous: duplicates.has(item.opId) });
  }
  return ordered.concat(deferred);
}

export interface Batch {
  items: SyncQueueItem[];
  rejection?: string;
  ambiguous?: boolean;
}

// Maintain insertion order and force a response boundary at dependencies.
// The caller updates confirmed only after conditional IndexedDB reconciliation.
export function* batches(plan: Planned[], confirmed: Set<SyncQueueItem>): Generator<Batch> {
  let items: SyncQueueItem[] = [];
  let bytes = envelopeBytes;
  const take = () => {
    const batch = { items };
    items = [];
    bytes = envelopeBytes;
    return batch;
  };
  for (const { item, before, ambiguous } of plan) {
    if (item.nextRetryAt && item.nextRetryAt > Date.now()) continue;
    if (before.some((row) => items.includes(row))) yield take();
    if (!before.every((row) => confirmed.has(row))) continue;
    if (ambiguous) {
      if (items.length) yield take();
      yield { items: [item], ambiguous: true };
      continue;
    }
    let size: number;
    try {
      size = encoder.encode(JSON.stringify(wireOperation(item))).length;
    } catch {
      if (items.length) yield take();
      yield { items: [item], rejection: 'Operation cannot be serialized as JSON' };
      continue;
    }
    if (items.length && (items.length >= MAX_OPERATIONS || bytes + 1 + size > GROUP_LIMIT))
      yield take();
    if (envelopeBytes + size > BODY_LIMIT) {
      yield { items: [item], rejection: 'HTTP 413: operation exceeds the 50 KiB request limit' };
      continue;
    }
    bytes += size + (items.length ? 1 : 0);
    items.push(item);
  }
  if (items.length) yield take();
}

// Unknown, missing, duplicated and malformed results cannot acknowledge data.
export function uniqueResults(reply: unknown) {
  const results = new Map<string, Result>();
  if (!reply || typeof reply !== 'object' || !('results' in reply) || !Array.isArray(reply.results))
    return results;
  const seen = new Set<string>();
  for (const result of reply.results) {
    if (!result || typeof result.id !== 'string') continue;
    if (seen.has(result.id)) {
      results.delete(result.id);
      continue;
    }
    seen.add(result.id);
    if (!['applied', 'skipped', 'conflict'].includes(result.status)) continue;
    if (result.error !== undefined && typeof result.error !== 'string') continue;
    results.set(result.id, result);
  }
  return results;
}
