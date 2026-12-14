import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { apiClient, ApiError } from '../api/client.js';
import { db, type SyncQueueItem } from '../db/index.js';
import * as manager from '../db/syncManager.js';

type Batch = Parameters<typeof apiClient.sync>[0];
type Reply = Awaited<ReturnType<typeof apiClient.sync>>;
const now = Date.parse('2026-01-10T01:00:00Z');
const manual = { autoFlush: false };
let online = true;
let stop: (() => void) | undefined;
function row(key: string, fields: Partial<SyncQueueItem> = {}): SyncQueueItem {
  return {
    opId: key,
    entity: 'daily',
    clientId: 'daily-' + key,
    action: 'upsert',
    createdAt: now,
    updatedAt: new Date(now).toISOString(),
    payload: { steps: 20 },
    status: 'pending',
    retryCount: 0,
    ...fields,
  };
}
function applied(batch: Batch): Reply {
  return { results: batch.map(({ id }) => ({ id, status: 'applied' })) };
}
function gate() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { release, promise };
}
async function idle(m = manager) {
  if (!m.isSyncFlushing()) return;
  await new Promise<void>((resolve) => {
    const off = m.subscribeToSyncStatus(() => {
      if (!m.isSyncFlushing()) {
        off();
        resolve();
      }
    });
  });
}
async function start(m = manager) {
  stop = m.startSyncManager();
  await idle(m);
}
async function advance(ms: number, m = manager) {
  vi.advanceTimersByTime(ms);
  await idle(m);
}
async function trigger(type: string) {
  (type === 'visibilitychange' ? document : window).dispatchEvent(new Event(type));
  await idle();
}
beforeEach(async () => {
  await db.syncQueue.clear();
  online = true;
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online);
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  vi.setSystemTime(now);
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.reject(new Error('Unexpected HTTP'))),
  );
  await start();
});
afterEach(async () => {
  stop?.();
  stop = undefined;
  await idle();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('retries automatically at the persisted deadline and leaves independent delayed rows intact', async () => {
  const sync = vi
    .spyOn(apiClient, 'sync')
    .mockRejectedValueOnce(new TypeError('network'))
    .mockImplementation(async (ops) => applied(ops));
  await db.syncQueue.bulkAdd([row('a'), row('b', { nextRetryAt: now + 7000 })]);
  await manager.flushSyncQueue();
  expect(await db.syncQueue.toArray()).toMatchObject([
    { opId: 'a', retryCount: 1, nextRetryAt: now + 2000 },
    { opId: 'b', retryCount: 0 },
  ]);
  await advance(1999);
  expect(sync).toHaveBeenCalledTimes(1);
  await advance(1);
  expect(sync.mock.calls.map(([ops]) => ops.map((o) => o.id))).toEqual([['a'], ['a']]);
  expect(await db.syncQueue.toArray()).toMatchObject([{ opId: 'b' }]);
  await advance(5000);
  expect(await db.syncQueue.count()).toBe(0);
  expect(vi.getTimerCount()).toBe(0);
});
it('maintains one wakeup through 2/4/8/16 second backoff and stops at failure five', async () => {
  const sync = vi.spyOn(apiClient, 'sync').mockRejectedValue(new ApiError('busy', 503));
  await db.syncQueue.bulkAdd([row('a'), row('b')]);
  await manager.flushSyncQueue();
  for (const [index, delay] of [2000, 4000, 8000, 16000].entries()) {
    expect(vi.getTimerCount()).toBe(1);
    await advance(delay - 1);
    expect(sync).toHaveBeenCalledTimes(index + 1);
    await advance(1);
  }
  expect(sync).toHaveBeenCalledTimes(5);
  expect((await manager.getFailedSyncOperations()).map((r) => r.retryCount)).toEqual([5, 5]);
  expect(vi.getTimerCount()).toBe(0);
  await advance(60000);
  expect(sync).toHaveBeenCalledTimes(5);
  sync.mockImplementation(async (ops) => applied(ops));
  const [failed] = await manager.getFailedSyncOperations();
  await manager.retryFailedOperation(failed!.id!);
  expect(await db.syncQueue.count()).toBe(1);
});
it('clears a superseded retry timer on a new revision and keeps unrelated work moving', async () => {
  const sync = vi
    .spyOn(apiClient, 'sync')
    .mockRejectedValueOnce(new Error('offline'))
    .mockImplementation(async (ops) => applied(ops));
  await manager.enqueueOperation(row('a'), manual);
  await manager.flushSyncQueue();
  expect(vi.getTimerCount()).toBe(1);
  await manager.enqueueOperation(row('b'));
  await idle();
  expect(sync.mock.calls[1]?.[0].map((o) => o.id)).toEqual(['b']);
  await manager.enqueueOperation(row('new', { clientId: 'daily-a', payload: { steps: 300 } }));
  await idle();
  expect(sync.mock.calls[2]?.[0][0]?.payload.steps).toBe(300);
  expect(vi.getTimerCount()).toBe(0);
  await advance(10000);
  expect(sync).toHaveBeenCalledTimes(3);
});
it('suspends offline, handles early reconnect, then resumes overdue work', async () => {
  const sync = vi
    .spyOn(apiClient, 'sync')
    .mockRejectedValueOnce(new Error('down'))
    .mockImplementation(async (ops) => applied(ops));
  await db.syncQueue.add(row('a'));
  await manager.flushSyncQueue();
  online = false;
  await trigger('offline');
  expect(vi.getTimerCount()).toBe(0);
  await advance(1000);
  online = true;
  await trigger('online');
  expect(sync).toHaveBeenCalledTimes(1);
  expect(vi.getTimerCount()).toBe(1);
  online = false;
  await trigger('offline');
  await advance(9000);
  expect(sync).toHaveBeenCalledTimes(1);
  online = true;
  await trigger('online');
  expect(sync).toHaveBeenCalledTimes(2);
  expect(await db.syncQueue.count()).toBe(0);
});
it.each(['pageshow', 'focus', 'visibilitychange'])(
  'rechecks overdue deadlines on %s after a suspended clock',
  async (type) => {
    const sync = vi.spyOn(apiClient, 'sync').mockImplementation(async (ops) => applied(ops));
    await db.syncQueue.add(row('resumed', { nextRetryAt: now + 2000 }));
    await start();
    vi.setSystemTime(now + 40000);
    await trigger(type);
    expect(sync).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  },
);
it('recreates a manager from persisted deadlines and retires its predecessor', async () => {
  const stale = vi.spyOn(apiClient, 'sync').mockRejectedValue(new Error('network'));
  await db.syncQueue.add(row('a'));
  await manager.flushSyncQueue();
  stop?.();
  stop = undefined;
  expect(vi.getTimerCount()).toBe(0);
  await trigger('online');
  await trigger('focus');
  vi.resetModules();
  const next = await import('../db/syncManager.js');
  const nextDb = (await import('../db/index.js')).db;
  const client = (await import('../api/client.js')).apiClient;
  try {
    const active = vi.spyOn(client, 'sync').mockImplementation(async (ops) => applied(ops));
    await start(next);
    expect(await nextDb.syncQueue.toArray()).toMatchObject([
      { opId: 'a', retryCount: 1, nextRetryAt: now + 2000 },
    ]);
    await advance(2000, next);
    expect(stale).toHaveBeenCalledTimes(1);
    expect(active).toHaveBeenCalledTimes(1);
    expect(await db.syncQueue.count()).toBe(0);
  } finally {
    nextDb.close();
  }
});
it('coalesces simultaneous wakeups behind the existing lock and guards a newer revision', async () => {
  const held = gate(),
    started = gate();
  const sync = vi
    .spyOn(apiClient, 'sync')
    .mockRejectedValueOnce(new Error('network'))
    .mockImplementationOnce(async (ops) => {
      started.release();
      await held.promise;
      return applied(ops);
    })
    .mockImplementation(async (ops) => applied(ops));
  await db.syncQueue.add(row('a'));
  await manager.flushSyncQueue();
  vi.advanceTimersByTime(2000);
  const concurrent = manager.flushSyncQueue();
  await started.promise;
  try {
    window.dispatchEvent(new Event('online'));
    window.dispatchEvent(new Event('pageshow'));
    await manager.enqueueOperation(row('new', { clientId: 'daily-a', payload: { steps: 88 } }));
    expect(sync).toHaveBeenCalledTimes(2);
  } finally {
    held.release();
  }
  await concurrent;
  await idle();
  expect(sync.mock.calls.map(([ops]) => ops[0]?.id)).toEqual(['a', 'a', 'new']);
  expect(await db.syncQueue.count()).toBe(0);
  expect(vi.getTimerCount()).toBe(0);
});
it.each([408, 429, 500, 503])('backs off and recovers from HTTP %i', async (code) => {
  const sync = vi
    .spyOn(apiClient, 'sync')
    .mockRejectedValueOnce(new ApiError('temporary', code))
    .mockImplementation(async (ops) => applied(ops));
  await db.syncQueue.add(row('a'));
  await manager.flushSyncQueue();
  await advance(2000);
  expect(sync).toHaveBeenCalledTimes(2);
  expect(await db.syncQueue.count()).toBe(0);
});
it.each([401, 403])(
  'preserves retry budget and pauses automatic attempts on HTTP %i',
  async (code) => {
    const sync = vi.spyOn(apiClient, 'sync').mockRejectedValue(new ApiError('unauthorized', code));
    await db.syncQueue.bulkAdd([row('a', { retryCount: 4 }), row('b')]);
    await manager.flushSyncQueue();
    await advance(60000);
    expect(sync).toHaveBeenCalledTimes(1);
    expect(await db.syncQueue.toArray()).toMatchObject([
      { status: 'pending', retryCount: 4 },
      { status: 'pending', retryCount: 0 },
    ]);
    sync.mockImplementation(async (ops) => applied(ops));
    await manager.flushSyncQueue();
    expect(await db.syncQueue.count()).toBe(0);
  },
);
it('bounds a stalled fetch and releases the lock without dropping the operation', async () => {
  const began = gate();
  let signal: AbortSignal | null | undefined;
  vi.stubGlobal(
    'fetch',
    vi.fn((_url: string, init: RequestInit) => {
      signal = init.signal;
      began.release();
      if (!signal) return Promise.reject(new Error('Missing deadline'));
      return new Promise<Response>((_, reject) =>
        signal!.addEventListener('abort', () =>
          reject(new DOMException('Timed out', 'AbortError')),
        ),
      );
    }),
  );
  await db.syncQueue.add(row('timeout'));
  const pending = manager.flushSyncQueue();
  await began.promise;
  vi.advanceTimersByTime(30000);
  await pending;
  expect(signal?.aborted).toBe(true);
  expect(manager.isSyncFlushing()).toBe(false);
  expect(await db.syncQueue.toArray()).toMatchObject([{ retryCount: 1, status: 'pending' }]);
});
it.each([
  {},
  { results: null },
  { results: [null] },
  { results: [{ id: 'a', status: 'unknown' }] },
  { results: [] },
])('retains malformed or incomplete responses with bounded retry metadata %#', async (reply) => {
  vi.spyOn(apiClient, 'sync').mockResolvedValue(reply as Reply);
  await db.syncQueue.add(row('a'));
  await manager.flushSyncQueue();
  expect(await db.syncQueue.toArray()).toMatchObject([
    { opId: 'a', retryCount: 1, status: 'pending', nextRetryAt: now + 2000 },
  ]);
});
it('isolates partial results, ambiguity, missing acknowledgments and permanent conflicts', async () => {
  vi.spyOn(apiClient, 'sync').mockResolvedValue({
    results: [
      { id: 'a', status: 'applied' },
      { id: 'b', status: 'skipped' },
      { id: 'c', status: 'conflict', error: 'invalid input' },
      { id: 'd', status: 'applied' },
      { id: 'd', status: 'skipped' },
      { id: 'unknown', status: 'applied' },
    ],
  });
  await db.syncQueue.bulkAdd(['a', 'b', 'c', 'd', 'e'].map((key) => row(key)));
  await manager.flushSyncQueue();
  expect(await db.syncQueue.toArray()).toMatchObject([
    { opId: 'c', status: 'failed', lastError: 'invalid input' },
    { opId: 'd', status: 'pending', retryCount: 1 },
    { opId: 'e', status: 'pending', retryCount: 1 },
  ]);
});

function prefill(count: number) {
  const sessionId = 'parent';
  return [
    row('p', {
      clientId: sessionId,
      entity: 'session',
      isNew: true,
      payload: { clientId: sessionId, date: '2026-01-01', planDayKey: 'D1' },
    }),
    ...Array.from({ length: count }, (_, i) =>
      row('s' + i, {
        clientId: 'set-' + i,
        isNew: true,
        entity: 'set',
        payload: { sessionId, exercise: 'fly', setIndex: i + 1, reps: 8 },
      }),
    ),
  ];
}

it('sends multibyte JSON within the byte and count budgets with exact order and payloads', async () => {
  const rows = Array.from({ length: 305 }, (_, i) => {
    const date = new Date(Date.UTC(2024, 0, i + 1)).toISOString().slice(0, 10);
    return row(String(i), {
      clientId: 'daily-' + date,
      payload: { date, note: i < 120 ? '🏋️測定"\\'.repeat(100) : 'ok', steps: i },
    });
  });
  const batches: Batch[] = [];
  const sizes: number[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init: RequestInit) => {
      const body = String(init.body);
      const ops = JSON.parse(body).operations as Batch;
      sizes.push(new TextEncoder().encode(body).length);
      batches.push(ops);
      return new Response(JSON.stringify(applied(ops)));
    }),
  );
  await db.syncQueue.bulkAdd(rows);
  const result = await manager.flushSyncQueue();
  expect(sizes.reduce((a, b) => a + b, 0)).toBeGreaterThan(51200);
  expect(Math.max(...sizes)).toBeLessThanOrEqual(45 * 1024);
  expect(Math.max(...batches.map((b) => b.length))).toBeLessThanOrEqual(100);
  expect(batches.flat().map((o) => [o.id, o.payload])).toEqual(
    rows.map((r) => [r.opId, r.payload]),
  );
  expect(result).toEqual({ syncedCount: 305, failedCount: 0 });
  expect(await db.syncQueue.count()).toBe(0);
}, 20000);

it('accounts for the JSON envelope and separators at the exact byte boundary', async () => {
  const rows = [row('a', { payload: { note: '' } }), row('b')];
  const wire = rows.map(({ opId: id, entity, action, clientId, updatedAt, payload }) => ({
    id,
    entity,
    action,
    clientId,
    updatedAt,
    payload,
  }));
  const bytes = new TextEncoder().encode(JSON.stringify({ operations: wire })).length;
  rows[0]!.payload.note = 'x'.repeat(45 * 1024 - bytes + 1);
  const sync = vi.spyOn(apiClient, 'sync').mockImplementation(async (ops) => applied(ops));
  await db.syncQueue.bulkAdd(rows);
  await manager.flushSyncQueue();
  expect(sync.mock.calls.map(([ops]) => ops.length)).toEqual([1, 1]);
});
it.each([413, 400, 422])(
  'isolates a single HTTP %i rejection by reducing the batch without changing IDs',
  async (code) => {
    const rows = ['a', 'bad', 'b', 'c'].map((key) => row(key));
    const saved: string[] = [];
    const sync = vi.spyOn(apiClient, 'sync').mockImplementation(async (ops) => {
      if (ops.some((o) => o.id === 'bad')) throw new ApiError('rejected', code);
      saved.push(...ops.map((o) => o.id));
      return applied(ops);
    });
    await db.syncQueue.bulkAdd(rows);
    expect(await manager.flushSyncQueue()).toEqual({ syncedCount: 3, failedCount: 1 });
    expect(saved).toEqual(['a', 'b', 'c']);
    expect(sync.mock.calls.length).toBeLessThanOrEqual(7);
    const [failed] = await manager.getFailedSyncOperations();
    expect(failed).toMatchObject({ opId: 'bad', retryCount: 0, status: 'failed' });
    expect(failed?.lastError).toContain(String(code));
    const count = sync.mock.calls.length;
    await manager.flushSyncQueue();
    expect(sync).toHaveBeenCalledTimes(count);
  },
);
it('keeps an individually oversized operation visible and preserves a valid near-limit singleton', async () => {
  const sync = vi.spyOn(apiClient, 'sync').mockImplementation(async (ops) => applied(ops));
  const oversized = row('big', { payload: { note: '🍎'.repeat(13000) } });
  const valid = row('valid', { payload: { note: 'x'.repeat(48000) } });
  await db.syncQueue.bulkAdd([oversized, valid, row('small')]);
  await manager.flushSyncQueue();
  expect(sync.mock.calls.map(([ops]) => ops.map((o) => o.id))).toEqual([['valid'], ['small']]);
  expect(await manager.getFailedSyncOperations()).toMatchObject([
    { opId: 'big', payload: oversized.payload, status: 'failed' },
  ]);
});
it('waits for a confirmed parent across batches and leaves children unsent on transient failure', async () => {
  const rows = prefill(205);
  const saved = new Set<string>();
  const sync = vi.spyOn(apiClient, 'sync').mockImplementation(async (ops) => {
    if (ops.some((op) => op.id === 'p') && !saved.has('p') && sync.mock.calls.length === 1)
      throw new Error('temporarily down');
    const available = saved.has('p');
    return {
      results: ops.map((op) => {
        if (op.entity === 'set' && !available)
          return { id: op.id, status: 'conflict' as const, error: 'unknown parent' };
        saved.add(op.id);
        return { id: op.id, status: 'applied' as const };
      }),
    };
  });
  await db.syncQueue.bulkAdd([...rows, row('independent')]);
  await manager.flushSyncQueue();
  expect(saved.has('independent')).toBe(true);
  const waiting = await db.syncQueue.toArray();
  expect(waiting).toHaveLength(206);
  expect(waiting[0]?.retryCount).toBe(1);
  expect(waiting.slice(1).every((r) => r.isNew && r.retryCount === 0)).toBe(true);
  await advance(2000);
  expect(saved.size).toBe(207);
  expect(await db.syncQueue.count()).toBe(0);
  expect(
    sync.mock.calls
      .flatMap(([ops]) => ops)
      .filter((o) => o.entity === 'set')
      .every((o) => o.payload.sessionId === 'parent'),
  ).toBe(true);
}, 20000);
it('prevents a previously delayed parent from exposing a child to a premature conflict', async () => {
  const rows = prefill(1);
  rows[0]!.nextRetryAt = now + 4000;
  rows[0]!.isNew = false;
  const sync = vi.spyOn(apiClient, 'sync').mockImplementation(async (ops) => applied(ops));
  await db.syncQueue.bulkAdd([...rows, row('free')]);
  await manager.flushSyncQueue();
  expect(sync.mock.calls.flatMap(([ops]) => ops.map((o) => o.id))).toEqual(['free']);
  vi.setSystemTime(now + 4000);
  await manager.flushSyncQueue();
  expect(sync.mock.calls.flatMap(([ops]) => ops.map((o) => o.id))).toEqual(['free', 'p', 's0']);
});
it('blocks only dependents of a failed parent, then releases them on manual parent retry', async () => {
  const sync = vi.spyOn(apiClient, 'sync').mockImplementation(async (ops) => ({
    results: ops.map(({ id }) => ({ id, status: id === 'p' ? 'conflict' : 'applied' })),
  }));
  await db.syncQueue.bulkAdd([...prefill(2), row('other')]);
  await manager.flushSyncQueue();
  expect(sync.mock.calls.flatMap(([ops]) => ops.map((o) => o.id))).toEqual(['p', 'other']);
  const pending = await db.syncQueue.toArray();
  expect(pending.map((r) => r.status)).toEqual(['failed', 'pending', 'pending']);
  expect(vi.getTimerCount()).toBe(0);
  sync.mockImplementation(async (ops) => applied(ops));
  await manager.retryFailedOperation(pending[0]!.id!);
  expect(await db.syncQueue.count()).toBe(0);
});
it('rechecks later chunks if an edit replaces a row while the first chunk is in flight', async () => {
  const held = gate(),
    began = gate();
  const sync = vi
    .spyOn(apiClient, 'sync')
    .mockImplementationOnce(async (ops) => {
      began.release();
      await held.promise;
      return applied(ops);
    })
    .mockImplementation(async (ops) => applied(ops));
  await db.syncQueue.bulkAdd(Array.from({ length: 101 }, (_, i) => row(String(i))));
  const done = manager.flushSyncQueue();
  await began.promise;
  try {
    await manager.enqueueOperation(
      row('replacement', { clientId: 'daily-100', payload: { steps: 44 } }),
      manual,
    );
  } finally {
    held.release();
  }
  await done;
  expect(sync.mock.calls.flatMap(([ops]) => ops.map((o) => o.id))).not.toContain('100');
  expect(await db.syncQueue.toArray()).toMatchObject([{ opId: 'replacement', revision: 1 }]);
});
it('stops before sending later batches after disposal, preserving the remaining queue', async () => {
  const held = gate(),
    began = gate();
  const sync = vi.spyOn(apiClient, 'sync').mockImplementation(async (ops) => {
    began.release();
    await held.promise;
    return applied(ops);
  });
  await db.syncQueue.bulkAdd(Array.from({ length: 104 }, (_, i) => row(String(i))));
  const done = manager.flushSyncQueue();
  await began.promise;
  stop?.();
  stop = undefined;
  held.release();
  await done;
  window.dispatchEvent(new Event('online'));
  await idle();
  expect(sync).toHaveBeenCalledTimes(1);
  expect(await db.syncQueue.count()).toBe(4);
  expect(vi.getTimerCount()).toBe(0);
});

it('rearms an outstanding retry after a manual flush hits a local read failure', async () => {
  const sync = vi.spyOn(apiClient, 'sync').mockImplementation(async (ops) => applied(ops));
  await db.syncQueue.add(row('delayed', { nextRetryAt: now + 2000 }));
  await start();
  vi.spyOn(db.syncQueue, 'toArray').mockRejectedValueOnce(new Error('storage busy'));
  await expect(manager.flushSyncQueue()).rejects.toThrow('storage busy');
  expect(manager.isSyncFlushing()).toBe(false);
  await advance(2000);
  expect(sync).toHaveBeenCalledTimes(1);
  expect(await db.syncQueue.count()).toBe(0);
});

it('starts with an overdue parent behind a legacy child, without changing identifiers', async () => {
  const sync = vi.spyOn(apiClient, 'sync').mockImplementation(async (ops) => applied(ops));
  const [parent, child] = prefill(1);
  await db.syncQueue.bulkAdd([
    child!,
    { ...parent!, isNew: undefined, retryCount: 2, nextRetryAt: now - 1 },
  ]);
  await start();
  expect(sync.mock.calls.map(([ops]) => ops.map((o) => o.id))).toEqual([['p'], ['s0']]);
  expect(await db.syncQueue.count()).toBe(0);
});

it('ignores a replacement during HTTP 413 bisection and delivers the unaffected half', async () => {
  const held = gate(),
    began = gate();
  const sync = vi
    .spyOn(apiClient, 'sync')
    .mockImplementationOnce(async () => {
      began.release();
      await held.promise;
      throw new ApiError('large', 413);
    })
    .mockImplementation(async (ops) => applied(ops));
  await db.syncQueue.bulkAdd([row('a'), row('b')]);
  const done = manager.flushSyncQueue();
  await began.promise;
  try {
    await manager.enqueueOperation(row('a2', { clientId: 'daily-a' }), manual);
  } finally {
    held.release();
  }
  await done;
  expect(sync.mock.calls.map(([ops]) => ops.map((o) => o.id))).toEqual([['a', 'b'], ['b']]);
  expect(await db.syncQueue.toArray()).toMatchObject([{ opId: 'a2', revision: 1, retryCount: 0 }]);
});
it('does not let a duplicate operation ID become unambiguous across chunks', async () => {
  const sync = vi.spyOn(apiClient, 'sync').mockImplementation(async (ops) => applied(ops));
  await db.syncQueue.bulkAdd([
    row('dup'),
    ...Array.from({ length: 101 }, (_, i) => row(String(i))),
    row('dup', { clientId: 'other' }),
  ]);
  await manager.flushSyncQueue();
  expect(sync.mock.calls.flatMap(([ops]) => ops.map((o) => o.id))).not.toContain('dup');
  expect(await db.syncQueue.toArray()).toMatchObject([
    { opId: 'dup', status: 'pending' },
    { opId: 'dup', status: 'pending' },
  ]);
});
it('avoids a tight loop when a failed parent blocks an overdue child', async () => {
  const [parent, child] = prefill(1);
  const sync = vi.spyOn(apiClient, 'sync').mockImplementation(async (ops) => applied(ops));
  await db.syncQueue.bulkAdd([
    { ...parent!, status: 'failed' },
    { ...child!, nextRetryAt: now - 10 },
  ]);
  await start();
  await advance(99999);
  expect(sync).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
  expect(await db.syncQueue.count()).toBe(2);
});
