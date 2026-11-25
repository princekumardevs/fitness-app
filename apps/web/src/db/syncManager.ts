import {
  db,
  type SyncQueueItem,
  type CachedDailyLog,
  type CachedSession,
  type CachedSet,
} from './index.js';
import { apiClient } from '../api/client.js';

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
  await db.syncQueue.update(id, {
    status: 'pending',
    retryCount: 0,
    nextRetryAt: undefined,
    lastError: undefined,
  });
  notifyListeners();
  await flushSyncQueue();
}

export async function dismissFailedOperation(id: number): Promise<void> {
  await db.syncQueue.delete(id);
  notifyListeners();
}

export async function enqueueOperation(
  opInput: Omit<SyncQueueItem, 'id' | 'createdAt'>,
  options: { autoFlush?: boolean } = { autoFlush: true },
): Promise<void> {
  const op =
    opInput.entity === 'set' ? { ...opInput, payload: reKeyPullUpSlug(opInput.payload) } : opInput;
  // Collapse pending operations for the same (entity, clientId)
  const existingPending = (await db.syncQueue.toArray()).filter(
    (item) =>
      item.status !== 'failed' && item.entity === op.entity && item.clientId === op.clientId,
  );
  const latestExisting = existingPending[existingPending.length - 1];

  if (latestExisting?.id !== undefined) {
    if (latestExisting.action === 'upsert' && op.action === 'upsert') {
      await db.syncQueue.update(latestExisting.id, {
        opId: op.opId,
        updatedAt: op.updatedAt,
        payload: { ...latestExisting.payload, ...op.payload },
        retryCount: 0,
        nextRetryAt: undefined,
      });
    } else if (latestExisting.action === 'upsert' && op.action === 'delete') {
      if (latestExisting.isNew) {
        // Offline create -> edit -> delete collapses to zero server operations
        await db.syncQueue.delete(latestExisting.id);
        if (op.entity === 'session') {
          const childSets = (await db.syncQueue.toArray()).filter(
            (item) =>
              item.status !== 'failed' &&
              item.entity === 'set' &&
              item.payload['sessionId'] === op.clientId,
          );
          for (const child of childSets) {
            if (child.id !== undefined) await db.syncQueue.delete(child.id);
          }
        }
      } else {
        await db.syncQueue.update(latestExisting.id, {
          opId: op.opId,
          action: 'delete',
          updatedAt: op.updatedAt,
          payload: op.payload,
          retryCount: 0,
          nextRetryAt: undefined,
        });
      }
    } else if (latestExisting.action === 'delete' && op.action === 'upsert') {
      await db.syncQueue.update(latestExisting.id, {
        opId: op.opId,
        action: 'upsert',
        updatedAt: op.updatedAt,
        payload: op.payload,
        retryCount: 0,
        nextRetryAt: undefined,
      });
    } else {
      await db.syncQueue.add({
        ...op,
        status: 'pending',
        retryCount: 0,
        createdAt: Date.now(),
      });
    }
  } else {
    const item: SyncQueueItem = {
      ...op,
      status: 'pending',
      retryCount: 0,
      createdAt: Date.now(),
    };
    await db.syncQueue.add(item);
  }

  // Update in-memory / local caches for optimistic offline reads
  try {
    if (op.entity === 'daily' && op.action === 'upsert') {
      const date = (op.payload['date'] as string) || op.clientId.replace(/^daily-/, '');
      await db.cachedDailyLogs.put({
        date,
        ...op.payload,
        updatedAt: op.updatedAt,
      } as CachedDailyLog);
    } else if (op.entity === 'session') {
      if (op.action === 'upsert') {
        await db.cachedSessions.put({
          clientId: op.clientId,
          ...op.payload,
          updatedAt: op.updatedAt,
        } as CachedSession);
      } else if (op.action === 'delete') {
        await db.cachedSessions.delete(op.clientId);
      }
    } else if (op.entity === 'set') {
      if (op.action === 'upsert') {
        await db.cachedSets.put({
          clientId: op.clientId,
          ...op.payload,
          updatedAt: op.updatedAt,
        } as CachedSet);
      } else if (op.action === 'delete') {
        await db.cachedSets.delete(op.clientId);
      }
    }
  } catch {
    // Cache failures shouldn't prevent queue insertion
  }

  notifyListeners();

  // If online and autoFlush is enabled, kick off flush asynchronously
  if (options.autoFlush !== false && typeof navigator !== 'undefined' && navigator.onLine) {
    void flushSyncQueue();
  }
}

let isFlushing = false;

export async function flushSyncQueue(): Promise<{ syncedCount: number; failedCount: number }> {
  if (isFlushing) {
    return { syncedCount: 0, failedCount: 0 };
  }

  // Check connectivity
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { syncedCount: 0, failedCount: 0 };
  }

  const now = Date.now();
  const allItems = await db.syncQueue.toArray();
  const items = allItems.filter(
    (item) => item.status !== 'failed' && (!item.nextRetryAt || item.nextRetryAt <= now),
  );
  if (items.length === 0) {
    return { syncedCount: 0, failedCount: 0 };
  }

  isFlushing = true;
  notifyListeners();

  try {
    const operations = items.map((item) => ({
      id: item.opId,
      entity: item.entity,
      action: item.action,
      clientId: item.clientId,
      updatedAt: item.updatedAt,
      payload: item.entity === 'set' ? reKeyPullUpSlug(item.payload) : item.payload,
    }));

    const response = await apiClient.sync(operations);
    let syncedCount = 0;
    let failedCount = 0;

    for (const res of response.results) {
      const matchingItem = items.find((i) => i.opId === res.id);
      if (!matchingItem?.id) continue;

      if (res.status === 'applied' || res.status === 'skipped') {
        await db.syncQueue.delete(matchingItem.id);
        syncedCount++;
      } else {
        // Conflict or validation error: mark permanently failed so it doesn't block the queue
        await db.syncQueue.update(matchingItem.id, {
          status: 'failed',
          lastError: res.error ?? 'Sync conflict',
        });
        failedCount++;
      }
    }

    notifyListeners();
    return { syncedCount, failedCount };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Network sync error';
    for (const item of items) {
      if (item.id === undefined) continue;
      const nextRetry = (item.retryCount ?? 0) + 1;
      if (nextRetry >= MAX_RETRIES) {
        await db.syncQueue.update(item.id, {
          status: 'failed',
          retryCount: nextRetry,
          lastError: errMsg,
        });
      } else {
        const backoffMs = Math.min(60_000, 1000 * Math.pow(2, nextRetry));
        await db.syncQueue.update(item.id, {
          retryCount: nextRetry,
          nextRetryAt: Date.now() + backoffMs,
          lastError: errMsg,
        });
      }
    }
    notifyListeners();
    return { syncedCount: 0, failedCount: items.length };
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
    void flushSyncQueue();
  });
}
