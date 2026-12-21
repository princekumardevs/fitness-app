import 'fake-indexeddb/auto';
import { QueryClient } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { hybridDays, hybridTraining, mappingKey, performedPlan } from '@fitness-app/shared';
import { db } from '../db/index.js';
import { api, type SessionDetailResponse } from '../api/client.js';
import { fetchSession } from '../db/syncCache.js';
import { newSet, operation, write } from '../db/queuedWrites.js';
import {
  discardReplacement,
  dismissFailedOperation,
  flushSyncQueue,
  reviewReplacement,
} from '../db/syncManager.js';
import { ReplacementPreview } from '../components/ReplacementPreview.tsx';

const id = 'workout';
const key = ['session', id];
const original = 'weighted-pull-up',
  target = 'db-pullover';
const session: SessionDetailResponse = {
  _id: id,
  date: hybridTraining.start,
  planDayKey: 'D1',
  status: 'in_progress',
  prescription: hybridDays(hybridTraining, hybridTraining.start)[0],
  sets: [],
  replacementAccess: { enabled: true, locked: [] },
};
let qc: QueryClient;
let online = false;
beforeEach(async () => {
  online = false;
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online);
  qc = new QueryClient();
  qc.setQueryData(key, session);
  await db.cachedSessions.put({ ...session, clientId: id, updatedAt: 'now' });
});
afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  await Promise.all([db.syncQueue.clear(), db.cachedSets.clear(), db.cachedSessions.clear()]);
});
const choice = () => operation('replacement', id, { index: 1, original, target });
it('requires a capable session and respects the confirmed inventory, including empty lists', () => {
  const props = { session, index: 1, sets: [], onReplace: vi.fn() };
  const profile = {
    perHand: [5],
    total: [],
    added: [],
    bench: true,
    pullUpBar: false,
    parallelBars: false,
  };
  const { rerender } = render(
    <ReplacementPreview {...props} session={{ ...session, replacementAccess: undefined }} />,
  );
  expect(screen.queryByText('Replace for today')).toBeNull();
  rerender(<ReplacementPreview {...props} profile={profile} />);
  expect(screen.queryByText('Replace for today')).toBeNull();
  rerender(<ReplacementPreview {...props} profile={{ ...profile, total: [5] }} />);
  expect(screen.getByText('Replace for today')).toBeTruthy();
  rerender(
    <ReplacementPreview
      {...props}
      session={{ ...session, replacementAccess: { enabled: true, locked: [target] } }}
    />,
  );
  expect(screen.queryByText('Replace for today')).toBeNull();
});
it('rejects a second tap and stale slot writes, and keeps warm-up locks after local removal', async () => {
  await write(qc, choice());
  await expect(write(qc, choice())).rejects.toThrow();
  const swapped = await fetchSession(id);
  expect(performedPlan(swapped)?.items[1]?.exercise).toBe(target);
  const row = newSet(id, { exercise: target, isWarmup: true, setIndex: 1 });
  await write(qc, row);
  await write(qc, operation('set', row.clientId, { sessionId: id }, 'delete'));
  await expect(
    write(
      qc,
      operation('replacement', id, {
        index: 1,
        original,
        target: original,
        mapping: mappingKey(swapped),
      }),
    ),
  ).rejects.toThrow();
  expect(await db.syncQueue.count()).toBe(1);
});

it('orders both Upper B choices around sets and edits made under different revisions', async () => {
  const upper = {
    ...session,
    planDayKey: 'D4',
    prescription: hybridDays(hybridTraining, hybridTraining.start)[3],
  };
  qc.setQueryData(key, upper);
  await db.cachedSessions.put({ ...upper, clientId: id, updatedAt: 'now' });
  const first = operation('replacement', id, {
    index: 1,
    original: 'pull-up-bw',
    target: 'lat-focused-db-row',
  });
  await write(qc, first);
  const row = newSet(id, { exercise: 'lat-focused-db-row', setIndex: 1, reps: 12 });
  await write(qc, row);
  const second = operation('replacement', id, {
    index: 4,
    original: 'seated-db-shoulder-press',
    target: 'pike-push-up',
    mapping: `1:${first.opId}`,
  });
  await write(qc, second);
  await write(qc, operation('set', row.clientId, { sessionId: id, reps: 14 }));
  await write(qc, operation('session', id, { finishedAt: 'now', status: 'completed' }));
  const loaded = await fetchSession(id);
  expect(performedPlan(loaded)?.items[1]?.exercise).toBe('lat-focused-db-row');
  expect(performedPlan(loaded)?.items[4]?.exercise).toBe('pike-push-up');
  expect(loaded?.sets).toMatchObject([{ exercise: 'lat-focused-db-row', reps: 14 }]);
  const send = vi.spyOn(api, 'sync').mockImplementation(async (ops) => ({
    results: ops.map((op) => ({ id: op.id, status: 'applied' as const })),
  }));
  online = true;
  await flushSyncQueue();
  expect(send.mock.calls.map(([batch]) => batch.map((op) => op.entity))).toEqual([
    ['replacement'],
    ['set'],
    ['replacement'],
    ['set'],
    ['session'],
  ]);
  expect(send.mock.calls[1]![0][0]!.payload).toMatchObject({
    mapping: `1:${first.opId}`,
    reps: 12,
  });
  expect(send.mock.calls[3]![0][0]!.payload).toMatchObject({
    mapping: `2:${second.opId}`,
    reps: 14,
  });
  expect(await db.syncQueue.count()).toBe(0);
});

it('holds the dependent set and finish after a competing save, until explicit review', async () => {
  const swap = choice();
  await write(qc, swap);
  await write(
    qc,
    newSet(id, { exercise: target, setIndex: 1, reps: 16, load: 10, loadUnit: 'total' }),
  );
  await write(qc, operation('session', id, { finishedAt: 'now', status: 'completed' }));
  const send = vi
    .spyOn(api, 'sync')
    .mockResolvedValue({ results: [{ id: swap.opId, status: 'conflict' }] });
  vi.spyOn(api, 'getSession').mockResolvedValue(session);
  online = true;
  await flushSyncQueue();
  await flushSyncQueue();
  expect(send).toHaveBeenCalledTimes(1);
  expect(send.mock.calls[0]![0]).toHaveLength(1);
  const failed = (await db.syncQueue.toArray())[0]!;
  expect(failed.status).toBe('failed');
  await dismissFailedOperation(failed.id!);
  const held = await reviewReplacement(failed);
  expect(held.map((row) => row.entity)).toEqual(['replacement', 'set', 'session']);
  expect(held[1]?.payload).toMatchObject({ exercise: target, reps: 16, mapping: `1:${swap.opId}` });
  await db.syncQueue.update(held[1]!.id!, { revision: 2 });
  expect(await discardReplacement(held)).toBe(false);
  expect(await db.syncQueue.count()).toBe(3);
  expect(await discardReplacement(await reviewReplacement(failed))).toBe(true);
  expect(await db.syncQueue.count()).toBe(0);
});
