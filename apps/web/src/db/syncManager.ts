import { db, type SyncQueueItem, type CachedSession, type CachedSet } from './index.js';
import { apiClient, ApiError } from '../api/client.js';
import {
  batches,
  planQueue,
  reKeyPullUpSlug,
  uniqueResults,
  wireOperation,
  type Batch,
} from './syncBatch.js';
import { applyDailyEdit, applySetEdit, recordAppliedEdit } from './syncCache.js';

const MAX_RETRIES = 5;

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
  await db.transaction('rw', db.syncQueue, db.cachedDailyLogs, async () => {
    const item = await db.syncQueue.get(id);
    if (item?.status !== 'failed') return;
    if (item.entity === 'daily' && 'caloriesComplete' in item.payload) {
      // A discarded optimistic confirmation cannot become a saved one offline.
      const date = String(item.payload.date);
      const cached = await db.cachedDailyLogs.get(date);
      if (cached?.updatedAt === item.updatedAt) {
        await db.cachedDailyLogs.update(date, {
          caloriesComplete: undefined,
          confirmedCalories: undefined,
        });
      }
    }
    await db.syncQueue.delete(id);
  });
  notifyListeners();
  wake();
}

export type Mutation = Omit<SyncQueueItem, 'id' | 'createdAt' | 'revision'>;

type SyncOutcome = { item: SyncQueueItem; status: SyncReply['results'][number]['status'] };
const observers = new Set<(outcomes: SyncOutcome[]) => void>();

export function subscribeToSyncResults(observer: (outcomes: SyncOutcome[]) => void) {
  observers.add(observer);
  return () => {
    observers.delete(observer);
  };
}

async function coalesce(op: Mutation): Promise<void> {
  const pending = await db.syncQueue.where('clientId').equals(op.clientId).toArray();
  const current = pending
    .filter((item) => item.status !== 'failed' && item.entity === op.entity)
    .at(-1);
  if (
    op.entity === 'session' &&
    op.payload.finishedAt &&
    current?.payload.finishedAt &&
    current.payload.status === 'completed'
  )
    return;
  // A confirmation must never inherit a pending calorie write or its timestamp.
  if (
    current?.id === undefined ||
    (op.entity === 'session' && (op.payload.finishedAt || current.payload.finishedAt)) ||
    (op.entity === 'daily' &&
      Object.hasOwn(current.payload, 'caloriesComplete') !==
        Object.hasOwn(op.payload, 'caloriesComplete'))
  ) {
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

  // A soft delete must not erase unsynced edits to a persisted record.
  // Otherwise a later undo can bring back its pre-edit contents.
  if (
    op.action === 'delete' &&
    current.action === 'upsert' &&
    current.isNew === undefined &&
    (op.entity === 'session' || op.entity === 'set')
  ) {
    await db.syncQueue.add({ ...op, status: 'pending', retryCount: 0, createdAt: Date.now() });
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
    await db.cachedDailyLogs.put({ ...applyDailyEdit(cached, payload, date), updatedAt });
  } else if (op.entity === 'session') {
    const cached = await db.cachedSessions.get(clientId);
    if (op.action === 'delete') {
      // Keep the details for offline undo. An unsent create has no history.
      if (!cached?._id) return db.cachedSessions.delete(clientId);
      await db.cachedSessions.update(clientId, { deletedAt: updatedAt, updatedAt });
      return;
    }
    await db.cachedSessions.put({ ...cached, ...payload, clientId, updatedAt } as CachedSession);
  } else if (op.entity === 'set') {
    // The offline detail reader uses the embedded sets. Keep that projection
    // current even if the acknowledgement arrives while the view is closed.
    if (typeof payload.sessionId === 'string') {
      const parent = await db.cachedSessions.get(payload.sessionId);
      if (parent?.sets) {
        applySetEdit({ ...parent, sets: parent.sets }, op);
        await db.cachedSessions.update(payload.sessionId, { sets: parent.sets });
      }
    }
    if (op.action === 'delete') return db.cachedSets.delete(clientId);
    const cached = await db.cachedSets.get(clientId);
    await db.cachedSets.put({ ...cached, ...payload, clientId, updatedAt } as CachedSet);
  }
}

async function persistOperations(inputs: Mutation[]) {
  await db.transaction(
    'rw',
    db.syncQueue,
    db.cachedDailyLogs,
    db.cachedSessions,
    db.cachedSets,
    async () => {
      for (const input of inputs) {
        const op =
          input.entity === 'set' ? { ...input, payload: reKeyPullUpSlug(input.payload) } : input;
        await coalesce(op);
        try {
          await updateCache(op);
        } catch {
          // A cache failure must not discard a queued mutation.
        }
      }
    },
  );
  notifyListeners();
}

export async function enqueueOperation(
  opInput: Mutation,
  options: { autoFlush?: boolean } = { autoFlush: true },
): Promise<void> {
  await persistOperations([opInput]);
  if (options.autoFlush !== false) wake();
  else if (!isFlushing) await scheduleRetry();
}

// Persist a user action (including any dependent prefill rows) before
// publishing optimistic state. Only an exact, committed result can authorize
// follow-up actions such as opening a server-generated ID or offering undo.
export async function submitOperations(ops: [Mutation, ...Mutation[]], onQueued: () => void) {
  const first = ops[0];
  let outcome: SyncOutcome | undefined;
  const unsubscribe = subscribeToSyncResults((results) => {
    outcome ??= results.find(
      ({ item }) =>
        item.opId === first.opId &&
        item.clientId === first.clientId &&
        item.entity === first.entity,
    );
  });
  try {
    await persistOperations(ops);
    onQueued();
    if (
      first.entity === 'session' &&
      first.payload.status === 'completed' &&
      first.payload.finishedAt
    ) {
      wake();
      return 'queued' as const;
    }
    if (!disposed && !authPaused && navigator.onLine) {
      if (isFlushing) {
        flushRequested = true;
        await new Promise<void>((resolve) => {
          const stop = subscribeToSyncStatus(() => {
            if (!isFlushing) {
              stop();
              resolve();
            }
          });
        });
      } else {
        await flushSyncQueue();
      }
    }
    return outcome?.status ?? 'queued';
  } finally {
    unsubscribe();
  }
}

let isFlushing = false;
let flushRequested = false;
let disposed = false;
let authPaused = false;
let lifecycle = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let scheduleVersion = 0;
let disposeActive: (() => void) | undefined;

function online() {
  return typeof navigator === 'undefined' || navigator.onLine;
}
function requestFlush() {
  if (disposed || !online()) return;
  if (isFlushing) {
    flushRequested = true;
    return;
  }
  return flushSyncQueue();
}

function cancelWakeup() {
  ++scheduleVersion;
  if (timer !== undefined) clearTimeout(timer);
  timer = undefined;
}

function arm(delay: number) {
  cancelWakeup();
  if (!disposeActive || authPaused || !online()) return;
  const token = scheduleVersion;
  timer = setTimeout(
    () => {
      if (token !== scheduleVersion) return;
      timer = undefined;
      wake();
    },
    Math.max(0, Math.min(delay, 2147483647)),
  );
}

async function scheduleRetry() {
  cancelWakeup();
  if (!disposeActive || authPaused || !online()) return;
  const token = scheduleVersion;
  try {
    const rows = await db.syncQueue.toArray();
    if (token !== scheduleVersion) return;
    let earliest = Infinity;
    for (const { item, before } of planQueue(rows)) {
      if (!before.length && item.nextRetryAt !== undefined)
        earliest = Math.min(earliest, item.nextRetryAt);
    }
    if (Number.isFinite(earliest)) arm(earliest - Date.now());
  } catch {
    // A transient local storage failure must not spin or strand the scheduler.
    if (token === scheduleVersion) arm(2000);
  }
}

function wake() {
  if (disposed || authPaused || !online()) return;
  // flushSyncQueue rearms on local failure. An event has no caller to
  // receive the rejection, unlike an explicit flush.
  void requestFlush()?.catch(() => undefined);
}

// Explicit ownership avoids abandoned listeners after remounts and reloads.
export function startSyncManager() {
  disposeActive?.();
  disposed = false;
  authPaused = false;
  const generation = ++lifecycle;
  const resume = () => {
    if (!document.hidden) wake();
  };
  window.addEventListener('online', wake);
  window.addEventListener('offline', cancelWakeup);
  window.addEventListener('pageshow', wake);
  window.addEventListener('focus', resume);
  document.addEventListener('visibilitychange', resume);
  disposeActive = () => {
    if (generation !== lifecycle) return;
    ++lifecycle;
    disposed = true;
    flushRequested = false;
    cancelWakeup();
    window.removeEventListener('online', wake);
    window.removeEventListener('offline', cancelWakeup);
    window.removeEventListener('pageshow', wake);
    window.removeEventListener('focus', resume);
    document.removeEventListener('visibilitychange', resume);
    disposeActive = undefined;
  };
  wake();
  return disposeActive;
}

type SyncReply = Awaited<ReturnType<typeof apiClient.sync>>;
type Totals = { syncedCount: number; failedCount: number };
// Older clients also timestamped empty queue checks.
const LAST_SYNC_KEY = 'fittrack:last-applied-sync';
export function getLastSuccessfulSyncAt() {
  try {
    return localStorage.getItem(LAST_SYNC_KEY);
  } catch {
    return null;
  }
}
function markSyncSuccess() {
  try {
    localStorage.setItem(LAST_SYNC_KEY, new Date().toISOString());
  } catch {
    /* ignore */
  }
}

function matches(item: SyncQueueItem, current: SyncQueueItem | undefined) {
  return (
    current &&
    current.status !== 'failed' &&
    current.opId === item.opId &&
    current.revision === item.revision &&
    current.retryCount === item.retryCount
  );
}

// Later chunks and reduced HTTP 413 requests may have waited behind network
// I/O. Recheck the snapshot, and mark only the creates about to be transmitted.
async function prepare(items: SyncQueueItem[]) {
  return db.transaction('rw', db.syncQueue, async () => {
    const current = await db.syncQueue.bulkGet(items.map((item) => item.id!));
    const ready = items.filter(
      (item, i) =>
        matches(item, current[i]) &&
        (!current[i]?.nextRetryAt || current[i]!.nextRetryAt! <= Date.now()),
    );
    for (const item of ready) {
      if (item.isNew) await db.syncQueue.update(item.id!, { isNew: false });
    }
    return ready;
  });
}

async function reconcile(
  items: SyncQueueItem[],
  reply: unknown,
  reason: string,
  permanent = false,
) {
  const results = uniqueResults(reply);
  const outcomes: SyncOutcome[] = [];
  let failures = 0;
  // Compare and apply each outcome in one write transaction. In particular,
  // neither a stale partial reply nor a failed reduced request can charge B for A.
  await db.transaction('rw', db.syncQueue, async () => {
    for (const item of items) {
      const id = item.id!;
      if (!matches(item, await db.syncQueue.get(id))) continue;
      const result = results.get(item.opId);
      if (result?.status === 'applied' || result?.status === 'skipped') {
        await db.syncQueue.delete(id);
        outcomes.push({ item, status: result.status });
        continue;
      }
      ++failures;
      if (permanent || result?.status === 'conflict') {
        await db.syncQueue.update(id, {
          status: 'failed',
          lastError: result?.error ?? reason,
          nextRetryAt: undefined,
        });
        outcomes.push({ item, status: 'conflict' });
        continue;
      }
      const nextRetry = (item.retryCount ?? 0) + 1;
      const exhausted = nextRetry >= MAX_RETRIES;
      await db.syncQueue.update(id, {
        status: exhausted ? 'failed' : 'pending',
        retryCount: nextRetry,
        nextRetryAt: exhausted
          ? undefined
          : Date.now() + Math.min(60_000, 1000 * Math.pow(2, nextRetry)),
        lastError: reason,
      });
    }
  });
  return { outcomes, failures };
}

async function flushBatches(generation: number) {
  const totals: Totals = { syncedCount: 0, failedCount: 0 };
  const confirmed = new Set<SyncQueueItem>();
  const plan = planQueue(await db.syncQueue.toArray());
  const canSend = () => generation === lifecycle && !disposed && !authPaused && online();

  async function send(batch: Batch): Promise<void> {
    if (!canSend()) return;
    const local = batch.rejection || batch.ambiguous;
    const items = local ? batch.items : await prepare(batch.items);
    if (!items.length || !canSend()) return;
    let reply: SyncReply | undefined;
    let permanent = !!batch.rejection;
    let reason =
      batch.rejection ??
      (batch.ambiguous ? 'Ambiguous operation ID' : 'Missing or invalid sync acknowledgment');
    if (!local) {
      try {
        reply = await apiClient.sync(items.map(wireOperation));
      } catch (error) {
        const status = error instanceof ApiError ? error.status : undefined;
        if (status === 401 || status === 403) {
          // A credentials problem applies to the entire request. Leave all
          // retry budgets intact until sign-in or an explicit manual flush.
          if (generation === lifecycle) authPaused = true;
          return;
        }
        if (status === 413 || status === 400 || status === 422) {
          if (items.length > 1) {
            const middle = Math.floor(items.length / 2);
            await send({ items: items.slice(0, middle) });
            await send({ items: items.slice(middle) });
            return;
          }
          permanent = true;
          reason =
            status === 413
              ? 'HTTP 413: operation is too large'
              : 'HTTP ' + status + ': invalid sync operation';
        } else {
          reason = error instanceof Error ? error.message : 'Network sync error';
        }
      }
    }
    const { outcomes, failures } = await reconcile(items, reply, reason, permanent);
    if (outcomes.some(({ status }) => status === 'applied')) markSyncSuccess();
    totals.failedCount += failures;
    for (const { item, status } of outcomes) {
      if (status === 'conflict') continue;
      confirmed.add(item);
      totals.syncedCount++;
      if (status === 'applied') recordAppliedEdit(item);
    }
    if (outcomes.length) for (const observer of observers) observer(outcomes);
  }
  for (const batch of batches(plan, confirmed)) {
    if (!canSend()) break;
    await send(batch);
  }
  return totals;
}

export async function flushSyncQueue(): Promise<Totals> {
  const totals = { syncedCount: 0, failedCount: 0 };
  if (disposed || isFlushing || !online()) return totals;
  // Acquire synchronously, before even opening the queue transaction.
  isFlushing = true;
  authPaused = false;
  cancelWakeup();
  notifyListeners();
  try {
    do {
      flushRequested = false;
      const generation = lifecycle;
      const locks = typeof navigator !== 'undefined' && navigator.locks;
      const result = locks
        ? await locks.request('FitnessAppDB:sync', () => flushBatches(generation))
        : await flushBatches(generation);
      totals.syncedCount += result.syncedCount;
      totals.failedCount += result.failedCount;
      if (!flushRequested) await scheduleRetry();
    } while (flushRequested && !disposed && !authPaused && online());
    return totals;
  } catch (error) {
    // A manual flush can also preempt a pending timer. Retry a failed
    // local read after a delay, then recheck the persisted deadlines.
    arm(2000);
    throw error;
  } finally {
    isFlushing = false;
    notifyListeners();
  }
}

export function isSyncFlushing(): boolean {
  return isFlushing;
}
