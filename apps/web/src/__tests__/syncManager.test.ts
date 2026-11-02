import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { db } from '../db/index.js';
import {
  enqueueOperation,
  flushSyncQueue,
  getPendingSyncCount,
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
});
