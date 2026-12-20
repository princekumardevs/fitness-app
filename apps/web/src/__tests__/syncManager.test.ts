import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { db } from '../db/index.js';
import {
  enqueueOperation,
  flushSyncQueue,
  getLastSuccessfulSyncAt,
  getPendingSyncCount,
  getFailedSyncOperations,
  retryFailedOperation,
  dismissFailedOperation,
} from '../db/syncManager.js';
import { apiClient } from '../api/client.js';

describe('syncManager', () => {
  beforeEach(async () => {
    await db.syncQueue.clear();
    await db.cachedSessions.clear();
    await db.cachedSets.clear();
    await db.cachedDailyLogs.clear();
    vi.restoreAllMocks();
  });

  it('retains a conflicted confirmation for review and clears a dismissed optimistic check', async () => {
    const date = '2024-01-15';
    const updatedAt = new Date().toISOString();
    await db.cachedDailyLogs.put({ date, updatedAt, calories: 2200 });
    await enqueueOperation(
      {
        entity: 'daily',
        clientId: 'daily-' + date,
        action: 'upsert',
        updatedAt,
        opId: 'check',
        payload: { date, caloriesComplete: true, confirmedCalories: 2200 },
      },
      { autoFlush: false },
    );
    vi.spyOn(apiClient, 'sync').mockResolvedValue({
      results: [{ id: 'check', status: 'conflict' }],
    });
    await flushSyncQueue();
    const failed = await getFailedSyncOperations();
    expect(failed).toHaveLength(1);
    await dismissFailedOperation(failed[0]!.id!);
    expect((await db.cachedDailyLogs.get(date))?.caloriesComplete).toBeUndefined();
    expect((await db.cachedDailyLogs.get(date))?.calories).toBe(2200);
  });

  it('timestamps only acknowledged writes, ignoring idle checks and skipped operations', async () => {
    localStorage.clear();
    await flushSyncQueue();
    expect(getLastSuccessfulSyncAt()).toBeNull();
    const sync = vi.spyOn(apiClient, 'sync');
    for (const status of ['skipped', 'applied'] as const) {
      sync.mockResolvedValueOnce({ results: [{ id: status, status }] });
      await enqueueOperation(
        {
          opId: status,
          entity: 'daily',
          action: 'upsert',
          clientId: 'daily-2026-11-02',
          updatedAt: new Date().toISOString(),
          payload: { date: '2026-11-02', steps: 42 },
        },
        { autoFlush: false },
      );
      await flushSyncQueue();
      expect(Boolean(getLastSuccessfulSyncAt())).toBe(status === 'applied');
    }
    const time = getLastSuccessfulSyncAt();
    await flushSyncQueue();
    expect(getLastSuccessfulSyncAt()).toBe(time);
  });

  it('enqueues an operation and updates cache', async () => {
    await enqueueOperation(
      {
        opId: 'op-1',
        entity: 'daily',
        action: 'upsert',
        clientId: 'daily-2026-11-02',
        updatedAt: '2026-11-02T08:00:00.000Z',
        payload: {
          date: '2026-11-02',
          weightKg: 60.5,
        },
      },
      { autoFlush: false },
    );

    const pending = await getPendingSyncCount();
    expect(pending).toBe(1);

    const cachedDaily = await db.cachedDailyLogs.get('2026-11-02');
    expect(cachedDaily).toBeTruthy();
    expect(cachedDaily?.weightKg).toBe(60.5);
  });

  it('flushes pending operations via apiClient.sync and drains queue', async () => {
    const mockSync = vi.spyOn(apiClient, 'sync').mockResolvedValue({
      results: [{ id: 'op-sess-1', status: 'applied' }],
    });

    await enqueueOperation(
      {
        opId: 'op-sess-1',
        entity: 'session',
        action: 'upsert',
        clientId: 'sess-123',
        updatedAt: '2026-11-02T09:00:00.000Z',
        payload: {
          date: '2026-11-02',
          planDayKey: 'D1',
        },
      },
      { autoFlush: false },
    );

    const result = await flushSyncQueue();
    expect(result.syncedCount).toBe(1);
    expect(mockSync).toHaveBeenCalledTimes(1);

    const remaining = await getPendingSyncCount();
    expect(remaining).toBe(0);
  });

  it('retains operations in queue if network sync fails', async () => {
    vi.spyOn(apiClient, 'sync').mockRejectedValue(new Error('Network offline'));

    await enqueueOperation(
      {
        opId: 'op-fail-1',
        entity: 'daily',
        action: 'upsert',
        clientId: 'daily-2026-11-02',
        updatedAt: '2026-11-02T08:00:00.000Z',
        payload: { date: '2026-11-02', weightKg: 61.0 },
      },
      { autoFlush: false },
    );

    const result = await flushSyncQueue();
    expect(result.syncedCount).toBe(0);
    expect(result.failedCount).toBe(1);

    const remaining = await getPendingSyncCount();
    expect(remaining).toBe(1);
  });

  it('collapses offline create + edit + edit into a single upsert', async () => {
    await enqueueOperation(
      {
        opId: 'op-c1',
        entity: 'set',
        action: 'upsert',
        clientId: 'client-set-1',
        updatedAt: '2026-11-02T08:00:00.000Z',
        isNew: true,
        payload: {
          sessionId: 'sess-1',
          exercise: 'incline-db-press',
          setIndex: 1,
          load: 10,
          reps: 10,
        },
      },
      { autoFlush: false },
    );

    await enqueueOperation(
      {
        opId: 'op-c2',
        entity: 'set',
        action: 'upsert',
        clientId: 'client-set-1',
        updatedAt: '2026-11-02T08:01:00.000Z',
        payload: { load: 12.5, reps: 12 },
      },
      { autoFlush: false },
    );

    expect(await getPendingSyncCount()).toBe(1);
    const items = await db.syncQueue.toArray();
    expect(items[0]?.payload['load']).toBe(12.5);
    expect(items[0]?.payload['reps']).toBe(12);
    expect(items[0]?.payload['exercise']).toBe('incline-db-press');
  });

  it('collapses offline create + edit + delete into zero queued operations', async () => {
    await enqueueOperation(
      {
        opId: 'op-create',
        entity: 'set',
        action: 'upsert',
        clientId: 'client-set-del',
        updatedAt: '2026-11-02T08:00:00.000Z',
        isNew: true,
        payload: { sessionId: 'sess-1', exercise: 'incline-db-press', setIndex: 1, load: 10 },
      },
      { autoFlush: false },
    );

    await enqueueOperation(
      {
        opId: 'op-del',
        entity: 'set',
        action: 'delete',
        clientId: 'client-set-del',
        updatedAt: '2026-11-02T08:02:00.000Z',
        payload: {},
      },
      { autoFlush: false },
    );

    expect(await getPendingSyncCount()).toBe(0);
    expect(await db.syncQueue.count()).toBe(0);
  });

  it('isolates conflict failures without blocking other operations and exposes failed items', async () => {
    vi.spyOn(apiClient, 'sync').mockResolvedValue({
      results: [
        { id: 'op-bad', status: 'conflict', error: 'Invalid reps' },
        { id: 'op-good', status: 'applied' },
      ],
    });

    await enqueueOperation(
      {
        opId: 'op-bad',
        entity: 'set',
        action: 'upsert',
        clientId: 'client-bad',
        updatedAt: '2026-11-02T08:00:00.000Z',
        payload: { reps: 999 },
      },
      { autoFlush: false },
    );
    await enqueueOperation(
      {
        opId: 'op-good',
        entity: 'daily',
        action: 'upsert',
        clientId: 'daily-2026-11-02',
        updatedAt: '2026-11-02T08:01:00.000Z',
        payload: { date: '2026-11-02', weightKg: 60 },
      },
      { autoFlush: false },
    );

    const res = await flushSyncQueue();
    expect(res.syncedCount).toBe(1);
    expect(res.failedCount).toBe(1);

    // Pending queue is 0 (won't block future syncs), failed item is visible
    expect(await getPendingSyncCount()).toBe(0);
    const failed = await getFailedSyncOperations();
    expect(failed).toHaveLength(1);
    expect(failed[0]?.opId).toBe('op-bad');
    expect(failed[0]?.lastError).toBe('Invalid reps');

    // Dismissing removes it
    await dismissFailedOperation(failed[0]!.id!);
    expect(await getFailedSyncOperations()).toHaveLength(0);
  });

  it('applies exponential backoff on transient failures and marks permanently failed after max retries', async () => {
    vi.spyOn(apiClient, 'sync').mockRejectedValue(new Error('Server 503'));

    await enqueueOperation(
      {
        opId: 'op-retry-1',
        entity: 'daily',
        action: 'upsert',
        clientId: 'daily-2026-11-03',
        updatedAt: '2026-11-03T08:00:00.000Z',
        payload: { date: '2026-11-03', weightKg: 60 },
      },
      { autoFlush: false },
    );

    await flushSyncQueue();
    const afterFirst = await db.syncQueue.toArray();
    expect(afterFirst[0]?.retryCount).toBe(1);
    expect(afterFirst[0]?.nextRetryAt).toBeGreaterThan(Date.now());

    // Immediate second flush skips item because backoff hasn't elapsed
    const secondRes = await flushSyncQueue();
    expect(secondRes.syncedCount).toBe(0);
    expect(secondRes.failedCount).toBe(0);

    // Simulate max retries reached and retryFailedOperation works
    await db.syncQueue.update(afterFirst[0]!.id!, { retryCount: 4, nextRetryAt: 0 });
    await flushSyncQueue();
    const failed = await getFailedSyncOperations();
    expect(failed).toHaveLength(1);

    vi.spyOn(apiClient, 'sync').mockResolvedValue({
      results: [{ id: 'op-retry-1', status: 'applied' }],
    });
    await retryFailedOperation(failed[0]!.id!);
    expect(await getFailedSyncOperations()).toHaveLength(0);
    expect(await getPendingSyncCount()).toBe(0);
  });

  it('persists offline confirmation separately and clears it on a later calorie edit', async () => {
    const date = '2024-02-10';
    const queue = (n: number, patch: Record<string, unknown>) =>
      enqueueOperation(
        {
          entity: 'daily',
          clientId: 'daily-' + date,
          action: 'upsert',
          updatedAt: new Date(1000 + n).toISOString(),
          opId: 'day-' + n,
          payload: { date, ...patch },
        },
        { autoFlush: false },
      );
    await queue(1, { calories: 2500 });
    await queue(2, { caloriesComplete: true, confirmedCalories: 2500 });
    db.close();
    await db.open();
    expect((await db.cachedDailyLogs.get(date))?.caloriesComplete).toBe(true);
    expect((await db.syncQueue.toArray()).map((r) => r.payload)).toEqual([
      { date, calories: 2500 },
      { date, caloriesComplete: true, confirmedCalories: 2500 },
    ]);
    await queue(3, { calories: 2400 });
    expect((await db.cachedDailyLogs.get(date))?.caloriesComplete).toBeUndefined();
    const sync = vi.spyOn(apiClient, 'sync').mockImplementation(async (operations) => ({
      results: operations.map((o) => ({ id: o.id, status: 'applied' as const })),
    }));
    await flushSyncQueue();
    expect(sync).toHaveBeenCalledTimes(3);
    expect(await db.syncQueue.count()).toBe(0);
  });

  it('retries the original finish once, behind the parent and sets', async () => {
    const updatedAt = new Date().toISOString();
    const make = (opId: string, entity: 'session' | 'set', payload: Record<string, unknown>) =>
      enqueueOperation(
        {
          opId,
          entity,
          clientId: entity === 'session' ? 'old-ppl' : 'set',
          payload,
          action: 'upsert',
          updatedAt,
        },
        { autoFlush: false },
      );
    await make('create', 'session', { clientId: 'old-ppl', planDayKey: 'D2', date: '2026-11-02' });
    await make('set', 'set', { sessionId: 'old-ppl', exercise: 'weighted-pull-up', reps: 5 });
    const finish = { status: 'completed', finishedAt: updatedAt, notes: 'keep', fatigue: 3 };
    await make('finish', 'session', finish);
    await make('double-tap', 'session', finish);
    expect((await db.syncQueue.toArray()).map((op) => op.opId)).toEqual([
      'create',
      'set',
      'finish',
    ]);
    const send = vi.spyOn(apiClient, 'sync').mockImplementation(async (ops) => ({
      results: ops.map((op) => ({ id: op.id, status: 'applied' as const })),
    }));
    send
      .mockResolvedValueOnce({ results: [{ id: 'create', status: 'applied' }] })
      .mockResolvedValueOnce({ results: [{ id: 'set', status: 'applied' }] })
      .mockRejectedValueOnce(new TypeError());
    await flushSyncQueue();
    const pending = await db.syncQueue.toArray();
    expect(pending).toMatchObject([{ opId: 'finish', payload: finish }]);
    await db.syncQueue.update(pending[0]!.id!, { nextRetryAt: 0 });
    await flushSyncQueue();
    expect(send.mock.calls.map(([ops]) => ops.map((o) => o.id))).toEqual([
      ['create'],
      ['set'],
      ['finish'],
      ['finish'],
    ]);
    expect(await db.syncQueue.count()).toBe(0);
  });
});
