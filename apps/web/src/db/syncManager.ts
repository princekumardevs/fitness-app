import {
  db,
  type SyncQueueItem,
  type CachedDailyLog,
  type CachedSession,
  type CachedSet,
} from './index.js';
import { apiClient } from '../api/client.js';
import { recordAppliedEdit } from './syncCache.js';

const MAX_RETRIES = 5;

function reKeyPullUpSlug(payload: Record<string, unknown>): Record<string, unknown> {
  const ex = payload['exercise'];
  if (ex === 'pull-up' || ex === 'pullup') {
    const load = payload['load'];
    const targetSlug = typeof load === 'number' && load > 0 ? 'weighted-pull-up' : 'pull-up-bw';
    return { ...payload, exercise: targetSlug };
  }
  return payload;
}

type StatusListener = () => void;
const listeners = new Set<StatusListener>();

function notifyListeners() {
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      // ignore listener errors
    }
  }
}

export function subscribeToSyncStatus(listener: StatusListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export async function getPendingSyncCount(): Promise<number> {
  try {
    const items = await db.syncQueue.toArray();
    return items.filter((i) => i.status !== 'failed').length;
  } catch {
    return 0;
  }
}

export async function getFailedSyncOperations(): Promise<SyncQueueItem[]> {
  try {
    const items = await db.syncQueue.toArray();
    return items.filter((i) => i.status === 'failed');
  } catch {
    return [];
  }
}

export async function retryFailedOperation(id: number): Promise<void> {
  await db.transaction('rw', db.syncQueue, async () => {
    const item = await db.syncQueue.get(id);
    if (item?.status !== 'failed') return;
    await db.syncQueue.update(id, {
      status: 'pending',
      revision: (item.revision ?? 0) + 1,
      retryCount: 0,
      nextRetryAt: undefined,
      lastError: undefined,
    });
  });
  notifyListeners();
  await requestFlush();
}

export async function dismissFailedOperation(id: number): Promise<void> {
  await db.transaction('rw', db.syncQueue, async () => {
    if ((await db.syncQueue.get(id))?.status === 'failed') await db.syncQueue.delete(id);
  });
  notifyListeners();
}

type Mutation = Omit<SyncQueueItem, 'id' | 'createdAt' | 'revision'>;

async function coalesce(op: Mutation): Promise<void> {
  const pending = await db.syncQueue.where('clientId').equals(op.clientId).toArray();
  const current = pending
    .filter((item) => item.status !== 'failed' && item.entity === op.entity)
    .at(-1);
  if (current?.id === undefined) {
    await db.syncQueue.add({ ...op, status: 'pending', retryCount: 0, createdAt: Date.now() });
    return;
  }

  // Only an unsent offline create can disappear without a compensating delete.
  if (
    current.action === 'upsert' &&
    current.isNew &&
    !current.retryCount &&
    op.action === 'delete'
  ) {
    await db.syncQueue.delete(current.id);
    if (op.entity === 'session') {
      await db.syncQueue
        .filter(
          (child) =>
            child.status !== 'failed' &&
            child.entity === 'set' &&
            child.payload.sessionId === op.clientId,
        )
        .delete();
    }
    return;
  }

  await db.syncQueue.update(current.id, {
    opId: op.opId,
    // Caller-generated IDs can repeat for two edits in the same millisecond.
    revision: (current.revision ?? 0) + 1,
    action: op.action,
    updatedAt: op.updatedAt,
    payload:
      current.action === 'upsert' && op.action === 'upsert'
        ? { ...current.payload, ...op.payload }
        : op.payload,
    retryCount: 0,
    nextRetryAt: undefined,
    lastError: undefined,
  });
}

async function updateCache(op: Mutation): Promise<void> {
  const { clientId, payload, updatedAt } = op;
  if (op.entity === 'daily' && op.action === 'upsert') {
    const date = (payload.date as string) || clientId.replace(/^daily-/, '');
    const cached = await db.cachedDailyLogs.get(date);
    await db.cachedDailyLogs.put({ ...cached, ...payload, date, updatedAt } as CachedDailyLog);
  } else if (op.entity === 'session') {
    if (op.action === 'delete') return db.cachedSessions.delete(clientId);
    const cached = await db.cachedSessions.get(clientId);
    await db.cachedSessions.put({ ...cached, ...payload, clientId, updatedAt } as CachedSession);
  } else if (op.entity === 'set') {
    if (op.action === 'delete') return db.cachedSets.delete(clientId);
    const cached = await db.cachedSets.get(clientId);
    await db.cachedSets.put({ ...cached, ...payload, clientId, updatedAt } as CachedSet);
  }
}

export async function enqueueOperation(
  opInput: Mutation,
  options: { autoFlush?: boolean } = { autoFlush: true },
): Promise<void> {
  const op =
    opInput.entity === 'set' ? { ...opInput, payload: reKeyPullUpSlug(opInput.payload) } : opInput;
  await db.transaction(
    'rw',
    db.syncQueue,
    db.cachedDailyLogs,
    db.cachedSessions,
    db.cachedSets,
    async () => {
      await coalesce(op);
      try {
        await updateCache(op);
      } catch {
        // A cache failure must not discard a queued mutation.
      }
    },
  );
  notifyListeners();
  if (options.autoFlush !== false && typeof navigator !== 'undefined' && navigator.onLine) {
    void requestFlush();
  }
}

let isFlushing = false;
let flushRequested = false;

function requestFlush() {
  if (isFlushing) {
    flushRequested = true;
    return;
  }
  return flushSyncQueue();
}

async function snapshot() {
  return db.transaction('rw', db.syncQueue, async () => {
    const now = Date.now();
    const items = (await db.syncQueue.toArray()).filter(
      (item) => item.status !== 'failed' && (!item.nextRetryAt || item.nextRetryAt <= now),
    );
    // Commit before dispatch. Even after a crash or lost response, the server
    // may have created these records, so a later delete must reach it.
    for (const item of items) {
      if (item.isNew && item.id !== undefined) await db.syncQueue.update(item.id, { isNew: false });
    }
    return items;
  });
}

type SyncReply = Awaited<ReturnType<typeof apiClient.sync>>;

async function flushBatch() {
  const items = await snapshot();
  let syncedCount = 0;
  let failedCount = 0;
  if (!items.length) return { syncedCount, failedCount };

  let response: SyncReply | undefined;
  let networkError = 'Network sync error';
  try {
    response = await apiClient.sync(
      items.map((item) => ({
        id: item.opId,
        entity: item.entity,
        action: item.action,
        clientId: item.clientId,
        updatedAt: item.updatedAt,
        payload: item.entity === 'set' ? reKeyPullUpSlug(item.payload) : item.payload,
      })),
    );
  } catch (err) {
    if (err instanceof Error) networkError = err.message;
  }

  // An ID must identify exactly one sent operation and one result. Leave
  // ambiguous or missing acknowledgements queued instead of guessing.
  const results = new Map<string, SyncReply['results'][number]>();
  if (response) {
    const sent = new Set<string>();
    const ambiguous = new Set<string>();
    for (const { opId } of items) {
      if (sent.has(opId)) ambiguous.add(opId);
      sent.add(opId);
    }
    for (const result of response.results) {
      if (results.has(result.id)) ambiguous.add(result.id);
      results.set(result.id, result);
    }
    for (const id of ambiguous) results.delete(id);
  }

  // No network I/O inside IndexedDB transactions. Compare and apply each
  // outcome in the same write transaction, including retry metadata.
  await db.transaction('rw', db.syncQueue, async () => {
    for (const item of items) {
      if (item.id === undefined) continue;
      const current = await db.syncQueue.get(item.id);
      if (
        !current ||
        current.status === 'failed' ||
        current.opId !== item.opId ||
        current.revision !== item.revision
      )
        continue;

      if (response) {
        const result = results.get(item.opId);
        if (!result) continue;
        if (result.status === 'applied' || result.status === 'skipped') {
          await db.syncQueue.delete(item.id);
          if (result.status === 'applied') recordAppliedEdit(item);
          syncedCount++;
        } else {
          await db.syncQueue.update(item.id, {
            status: 'failed',
            lastError: result.error ?? 'Sync conflict',
          });
          failedCount++;
        }
      } else {
        if (current.retryCount !== item.retryCount) continue;
        const nextRetry = (item.retryCount ?? 0) + 1;
        const exhausted = nextRetry >= MAX_RETRIES;
        await db.syncQueue.update(item.id, {
          status: exhausted ? 'failed' : 'pending',
          retryCount: nextRetry,
          nextRetryAt: exhausted
            ? undefined
            : Date.now() + Math.min(60_000, 1000 * Math.pow(2, nextRetry)),
          lastError: networkError,
        });
        failedCount++;
      }
    }
  });
  return { syncedCount, failedCount };
}

export async function flushSyncQueue(): Promise<{ syncedCount: number; failedCount: number }> {
  const totals = { syncedCount: 0, failedCount: 0 };
  if (isFlushing || (typeof navigator !== 'undefined' && !navigator.onLine)) return totals;

  // Acquire synchronously, before even opening the queue transaction.
  isFlushing = true;
  notifyListeners();
  try {
    do {
      flushRequested = false;
      const locks = typeof navigator !== 'undefined' && navigator.locks;
      const result = locks
        ? await locks.request('FitnessAppDB:sync', flushBatch)
        : await flushBatch();
      totals.syncedCount += result.syncedCount;
      totals.failedCount += result.failedCount;
    } while (flushRequested && (typeof navigator === 'undefined' || navigator.onLine));
    return totals;
  } finally {
    isFlushing = false;
    notifyListeners();
  }
}

export function isSyncFlushing(): boolean {
  return isFlushing;
}

// Auto-register network listeners when in browser
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    void requestFlush();
  });
}
