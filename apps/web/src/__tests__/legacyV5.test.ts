import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { expect, it, vi } from 'vitest';
import { apiClient } from '../api/client.js';
import { db } from '../db/index.js';
import { flushSyncQueue } from '../db/syncManager.js';

it('opens an existing v5 database and replays only pending work across reloads', async () => {
  // Independent snapshot of 38a477f. Do not create the fixture with the new client.
  const legacy = new Dexie('FitnessAppDB');
  legacy.version(5).stores({
    syncQueue: '++id, opId, entity, action, clientId, createdAt, status',
    cachedSessions: 'clientId, date, planDayKey, deletedAt, status',
    cachedSets: 'clientId, sessionId, exercise, deletedAt, status',
    cachedDailyLogs: 'date',
  });
  const date = '2026-01-01';
  const updatedAt = date + 'T12:00:00.000Z';
  const session = { clientId: 'parent', date, updatedAt, planDayKey: 'A' };
  const set = {
    clientId: 'child',
    sessionId: 'parent',
    exercise: 'weighted-pull-up',
    load: 5,
    reps: 6,
    setIndex: 0,
    loadUnit: 'total',
    isWarmup: false,
    updatedAt,
  };
  const payload = { date, steps: 123 };
  const pending = {
    id: 7,
    opId: 'old',
    entity: 'daily',
    action: 'upsert',
    clientId: 'daily-' + date,
    payload,
    updatedAt,
    createdAt: 1,
    status: 'pending',
    retryCount: 1,
    nextRetryAt: 2,
  };
  const failed = {
    ...pending,
    id: 8,
    opId: 'held',
    entity: 'set',
    clientId: set.clientId,
    payload: set,
    status: 'failed',
    lastError: 'synthetic rejection',
  };
  const sync = vi.spyOn(apiClient, 'sync').mockResolvedValue({
    results: [{ id: 'old', status: 'applied' }],
  });
  try {
    await legacy.table('cachedSessions').add(session);
    await legacy.table('cachedSets').add(set);
    await legacy.table('cachedDailyLogs').add({ ...payload, updatedAt });
    await legacy.table('syncQueue').bulkAdd([pending, failed]);
    legacy.close();

    await db.open();
    expect(db.verno).toBe(5);
    expect(await db.syncQueue.toArray()).toEqual([pending, failed]);
    expect(await db.cachedDailyLogs.get(date)).toEqual({ ...payload, updatedAt });
    await flushSyncQueue();
    db.close();
    await db.open();
    await flushSyncQueue();
    expect(sync).toHaveBeenCalledTimes(1);
    expect(sync).toHaveBeenCalledWith([
      {
        id: 'old',
        entity: 'daily',
        action: 'upsert',
        clientId: pending.clientId,
        updatedAt,
        payload,
      },
    ]);
    expect(await db.syncQueue.toArray()).toEqual([failed]);
    expect(await db.cachedSessions.get('parent')).toEqual(session);
    expect(await db.cachedSets.get('child')).toEqual(set);
  } finally {
    sync.mockRestore();
    legacy.close();
    await db.delete();
  }
});
