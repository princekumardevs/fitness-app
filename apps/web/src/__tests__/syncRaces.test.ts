import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '../api/client.js';
import { db } from '../db/index.js';
import {
  dismissFailedOperation,
  enqueueOperation,
  flushSyncQueue,
  isSyncFlushing,
  retryFailedOperation,
} from '../db/syncManager.js';

type Reply = Awaited<ReturnType<typeof apiClient.sync>>;
const date = '2026-01-01';
const manual = { autoFlush: false };

function edit(opId: string, steps: number, day = date) {
  return {
    opId,
    entity: 'daily',
    action: 'upsert',
    clientId: 'daily-' + day,
    updatedAt: '2026-01-01T01:00:00.000Z',
    payload: { date: day, steps },
  } as const;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

function holdRequest() {
  const started = deferred<void>();
  const response = deferred<Reply>();
  const sync = vi.spyOn(apiClient, 'sync').mockImplementation(() => {
    started.resolve();
    return response.promise;
  });
  return { started: started.promise, response, sync };
}

async function inFlight() {
  const request = holdRequest();
  const done = flushSyncQueue();
  await request.started;
  return { ...request, done };
}

const applied: Reply = { results: [{ id: 'A', status: 'applied' }] };

describe('sync queue races', () => {
  beforeEach(async () => {
    // This file imports fake-indexeddb before Dexie. No browser storage is used.
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    expect(isSyncFlushing()).toBe(false);
  });

  it.each(['applied', 'skipped'] as const)(
    'retains B after a late %s for A and sends B next',
    async (status) => {
      await enqueueOperation(edit('A', 100), manual);
      const { sync, response, done } = await inFlight();
      await enqueueOperation(edit('B', 200), manual);
      response.resolve({ results: [{ id: 'A', status }] });
      await done;
      expect(await db.syncQueue.toArray()).toMatchObject([{ opId: 'B', status: 'pending' }]);
      expect(sync.mock.calls[0]?.[0][0]?.payload.steps).toBe(100);
      let persisted = 100;
      sync.mockImplementationOnce(async ([op]) => {
        persisted = Number(op?.payload.steps);
        return { results: [{ id: op!.id, status: 'applied' }] };
      });
      await flushSyncQueue();
      expect(persisted).toBe(200);
      expect(await db.syncQueue.count()).toBe(0);
      expect((await db.cachedDailyLogs.get(date))?.steps).toBe(200);
    },
  );

  it('keeps the latest version even when two edits share a millisecond and opId', async () => {
    await enqueueOperation(edit('A', 1), manual);
    const { response, done } = await inFlight();
    await enqueueOperation(edit('A', 2), manual);
    response.resolve(applied);
    await done;
    expect(await db.syncQueue.toArray()).toMatchObject([{ opId: 'A', payload: { steps: 2 } }]);
  });

  it('merges B and C while preserving untouched fields in the optimistic cache', async () => {
    await enqueueOperation(edit('A', 1), manual);
    const { response, done } = await inFlight();
    await enqueueOperation({ ...edit('B', 2), payload: { weightKg: 75 } }, manual);
    await enqueueOperation(edit('C', 3), manual);
    response.resolve(applied);
    await done;
    const fields = { steps: 3, weightKg: 75 };
    expect(await db.cachedDailyLogs.get(date)).toMatchObject(fields);
    expect(await db.syncQueue.toArray()).toMatchObject([{ opId: 'C', payload: fields }]);
  });

  it('serializes simultaneous enqueues without losing either partial edit', async () => {
    await enqueueOperation(edit('A', 1), manual);
    await Promise.all([
      enqueueOperation({ ...edit('B', 2), payload: { weightKg: 73 } }, manual),
      enqueueOperation(edit('C', 3), manual),
    ]);
    expect(await db.syncQueue.toArray()).toMatchObject([{ payload: { steps: 3, weightKg: 73 } }]);
    expect(await db.cachedDailyLogs.get(date)).toMatchObject({ steps: 3, weightKg: 73 });
  });

  it('locks before reading IndexedDB and allows a subsequent flush', async () => {
    await enqueueOperation(edit('A', 1), manual);
    const { sync, started, response } = holdRequest();
    const first = flushSyncQueue();
    const locked = isSyncFlushing();
    const others = [flushSyncQueue(), flushSyncQueue()];
    await started;
    response.resolve(applied);
    await Promise.all([first, ...others]);
    expect(sync).toHaveBeenCalledTimes(1);
    expect(locked).toBe(true);
    expect(isSyncFlushing()).toBe(false);
    await enqueueOperation(edit('B', 2), manual);
    sync.mockResolvedValueOnce({ results: [{ id: 'B', status: 'applied' }] });
    expect((await flushSyncQueue()).syncedCount).toBe(1);
  });

  it('releases the lock after a local snapshot failure', async () => {
    await enqueueOperation(edit('A', 1), manual);
    vi.spyOn(db.syncQueue, 'toArray').mockRejectedValueOnce(new Error('read failed'));
    await expect(flushSyncQueue()).rejects.toThrow('read failed');
    expect(isSyncFlushing()).toBe(false);
    vi.spyOn(apiClient, 'sync').mockResolvedValue(applied);
    expect((await flushSyncQueue()).syncedCount).toBe(1);
  });

  it('honors an auto-flush requested during the previous request without overlap', async () => {
    await enqueueOperation(edit('A', 1), manual);
    const { sync, response, done } = await inFlight();
    await enqueueOperation(edit('B', 2));
    expect(sync).toHaveBeenCalledTimes(1);
    sync.mockResolvedValueOnce({ results: [{ id: 'B', status: 'applied' }] });
    response.resolve(applied);
    await done;
    expect(sync.mock.calls.map(([ops]) => ops[0]?.id)).toEqual(['A', 'B']);
    expect(await db.syncQueue.count()).toBe(0);
  });

  it.each([0, 4])(
    'does not charge B for a network failure of A at retry %i',
    async (retryCount) => {
      await enqueueOperation(edit('A', 1), manual);
      await db.syncQueue.toCollection().modify({ retryCount });
      const { sync, response, done } = await inFlight();
      await enqueueOperation(edit('B', 2), manual);
      response.reject(new Error('interrupted'));
      await done;
      const [queued] = await db.syncQueue.toArray();
      expect(queued).toMatchObject({ opId: 'B', status: 'pending', retryCount: 0 });
      expect(queued?.nextRetryAt).toBeUndefined();
      expect(queued?.lastError).toBeUndefined();
      expect(isSyncFlushing()).toBe(false);
      sync.mockResolvedValueOnce({ results: [{ id: 'B', status: 'applied' }] });
      expect((await flushSyncQueue()).syncedCount).toBe(1);
    },
  );

  it('does not fail B on a stale conflict for A', async () => {
    await enqueueOperation(edit('A', 1), manual);
    const { response, done } = await inFlight();
    await enqueueOperation(edit('B', 2), manual);
    response.resolve({ results: [{ id: 'A', status: 'conflict', error: 'bad A' }] });
    await done;
    expect(await db.syncQueue.toArray()).toMatchObject([{ opId: 'B', status: 'pending' }]);
  });

  it('isolates out-of-order mixed results, unknown IDs and an omitted reply', async () => {
    for (const [index, id] of ['A', 'X', 'Y', 'Z', 'W'].entries()) {
      await enqueueOperation(edit(id, 1, '2026-01-0' + (index + 1)), manual);
    }
    const { response, done } = await inFlight();
    await enqueueOperation(edit('B', 2), manual);
    response.resolve({
      results: [
        { id: 'Y', status: 'conflict', error: 'bad Y' },
        { id: 'Z', status: 'skipped' },
        { id: 'A', status: 'applied' },
        { id: 'unknown', status: 'applied' },
        { id: 'X', status: 'applied' },
      ],
    });
    await done;
    expect(await db.syncQueue.toArray()).toMatchObject([
      { opId: 'B', status: 'pending' },
      { opId: 'Y', status: 'failed', lastError: 'bad Y' },
      { opId: 'W', status: 'pending' },
    ]);
  });

  it('a stale dismiss cannot delete a retried row with a newer edit', async () => {
    await enqueueOperation(edit('A', 1), manual);
    await db.syncQueue.toCollection().modify({ status: 'failed' });
    const id = (await db.syncQueue.toArray())[0]!.id!;
    const { started, response } = holdRequest();
    const retry = retryFailedOperation(id);
    await started;
    await enqueueOperation(edit('B', 2), manual);
    await dismissFailedOperation(id);
    const beforeReply = await db.syncQueue.get(id);
    response.resolve(applied);
    await retry;
    expect(beforeReply?.opId).toBe('B');
    expect(await db.syncQueue.toArray()).toMatchObject([{ opId: 'B' }]);
  });

  it('leaves ambiguous duplicate IDs recoverable without consuming a different record', async () => {
    await enqueueOperation(edit('A', 1), manual);
    await enqueueOperation(edit('A', 2, '2026-01-02'), manual);
    await enqueueOperation(edit('X', 3, '2026-01-03'), manual);
    vi.spyOn(apiClient, 'sync').mockResolvedValue({
      results: [
        { id: 'A', status: 'applied' },
        { id: 'X', status: 'applied' },
      ],
    });
    await flushSyncQueue();
    expect(await db.syncQueue.toArray()).toMatchObject([
      { clientId: 'daily-2026-01-01', status: 'pending' },
      { clientId: 'daily-2026-01-02', status: 'pending' },
    ]);
  });

  it('replays a legacy row without changing the ID or sending local metadata', async () => {
    const old = edit('legacy', 123);
    await db.syncQueue.add({ ...old, createdAt: 1 });
    db.close();
    await db.open();
    const sync = vi.spyOn(apiClient, 'sync').mockResolvedValue({
      results: [{ id: 'legacy', status: 'applied' }],
    });
    await flushSyncQueue();
    const { opId, ...fields } = old;
    expect(sync).toHaveBeenCalledWith([{ ...fields, id: opId }]);
    expect(await db.syncQueue.count()).toBe(0);
  });

  it('does not let an older network failure delay an unrelated new edit on another record', async () => {
    await enqueueOperation(edit('A', 1), manual);
    await enqueueOperation(edit('X', 1, '2026-01-02'), manual);
    const { response, done } = await inFlight();
    await enqueueOperation(edit('B', 2), manual);
    response.reject(new Error('lost connection'));
    await done;
    expect(await db.syncQueue.toArray()).toMatchObject([
      { opId: 'B', retryCount: 0 },
      { opId: 'X', retryCount: 1, lastError: 'lost connection' },
    ]);
  });

  it.each(['set', 'session'] as const)(
    'retains a compensating delete for an in-flight %s create',
    async (entity) => {
      const op = {
        ...edit('A', 1),
        entity,
        clientId: 'new-' + entity,
        isNew: true,
        payload:
          entity === 'session'
            ? { date, planDayKey: 'D1' }
            : { sessionId: 's', exercise: 'db-fly', setIndex: 1 },
      };
      await enqueueOperation(op, manual);
      const { response, done } = await inFlight();
      await enqueueOperation(
        { ...op, opId: 'B', action: 'delete', payload: {}, isNew: false },
        manual,
      );
      response.resolve(applied);
      await done;
      expect(await db.syncQueue.toArray()).toMatchObject([{ opId: 'B', action: 'delete' }]);
    },
  );

  it('remembers a possibly delivered create across connection close and reopen', async () => {
    const op = {
      ...edit('A', 1),
      entity: 'session' as const,
      clientId: 'new',
      isNew: true,
      payload: { date, planDayKey: 'D1' },
    };
    await enqueueOperation(op, manual);
    vi.spyOn(apiClient, 'sync').mockRejectedValue(new Error('reply lost'));
    await flushSyncQueue();
    db.close();
    await db.open();
    await enqueueOperation(
      { ...op, opId: 'B', action: 'delete', payload: {}, isNew: false },
      manual,
    );
    expect(await db.syncQueue.toArray()).toMatchObject([{ opId: 'B', action: 'delete' }]);
  });

  it('recovers B on a fresh manager while the disconnected manager has a late reply', async () => {
    await enqueueOperation(edit('A', 1), manual);
    const { response, done } = await inFlight();
    vi.resetModules();
    const other = await import('../db/syncManager.js');
    const otherDb = (await import('../db/index.js')).db;
    const client = (await import('../api/client.js')).apiClient;
    try {
      await other.enqueueOperation(edit('B', 2), manual);
      response.resolve(applied);
      await done;
      expect(await otherDb.syncQueue.toArray()).toMatchObject([{ opId: 'B' }]);
      const sync = vi
        .spyOn(client, 'sync')
        .mockResolvedValue({ results: [{ id: 'B', status: 'applied' }] });
      await other.flushSyncQueue();
      expect(sync.mock.calls[0]?.[0][0]?.payload.steps).toBe(2);
      expect(await db.syncQueue.count()).toBe(0);
    } finally {
      otherDb.close();
    }
  });

  it('serializes managers when an origin-wide lock is available', async () => {
    const contended = deferred<void>();
    let tail = Promise.resolve();
    let requests = 0;
    const request = vi.fn((_name: string, run: () => Promise<unknown>) => {
      if (++requests === 2) contended.resolve();
      const result = tail.then(run);
      tail = result.then(() => undefined);
      return result;
    });
    vi.stubGlobal('navigator', { onLine: true, locks: { request } });
    vi.resetModules();
    const other = await import('../db/syncManager.js');
    const otherDb = (await import('../db/index.js')).db;
    const client = (await import('../api/client.js')).apiClient;
    try {
      await enqueueOperation(edit('A', 1), manual);
      const { response, done } = await inFlight();
      const second = vi.spyOn(client, 'sync').mockImplementation(async () => {
        contended.resolve();
        return applied;
      });
      const alsoDone = other.flushSyncQueue();
      await contended.promise;
      response.resolve(applied);
      await Promise.all([done, alsoDone]);
      expect(second).not.toHaveBeenCalled();
      expect(request).toHaveBeenCalledTimes(2);
    } finally {
      otherDb.close();
    }
  });
});
