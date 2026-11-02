import { db, type SyncQueueItem, type CachedDailyLog, type CachedSession, type CachedSet } from './index.js';
import { apiClient } from '../api/client.js';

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
    return await db.syncQueue.count();
  } catch {
    return 0;
  }
}

export async function enqueueOperation(
  op: Omit<SyncQueueItem, 'id' | 'createdAt'>,
  options: { autoFlush?: boolean } = { autoFlush: true },
): Promise<void> {
  const item: SyncQueueItem = {
    ...op,
    createdAt: Date.now(),
  };

  await db.syncQueue.add(item);

  // Update in-memory / local caches for optimistic offline reads
  try {
    if (op.entity === 'daily' && op.action === 'upsert') {
      const date = (op.payload['date'] as string) || op.clientId.replace(/^daily-/, '');
      await db.cachedDailyLogs.put({
        date,
        ...op.payload,
        updatedAt: op.updatedAt,
      } as CachedDailyLog);
    } else if (op.entity === 'session' && op.action === 'upsert') {
      await db.cachedSessions.put({
        clientId: op.clientId,
        ...op.payload,
        updatedAt: op.updatedAt,
      } as CachedSession);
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

  const items = await db.syncQueue.toArray();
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
      payload: item.payload,
    }));

    const response = await apiClient.sync(operations);
    let syncedCount = 0;
    let failedCount = 0;

    for (const res of response.results) {
      if (res.status === 'applied' || res.status === 'skipped') {
        const matchingItem = items.find((i) => i.opId === res.id);
        if (matchingItem?.id) {
          await db.syncQueue.delete(matchingItem.id);
          syncedCount++;
        }
      } else {
        failedCount++;
      }
    }

    notifyListeners();
    return { syncedCount, failedCount };
  } catch (err) {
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
