import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { getTodayDateIST, type IDailyLog, type ISession } from '@fitness-app/shared';
import App from '../App.tsx';
import { api, type SessionDetailResponse } from '../api/client.js';
import { db } from '../db/index.js';
import { fetchSession, fetchWorkoutList } from '../db/syncCache.js';
import { enqueueOperation, flushSyncQueue } from '../db/syncManager.js';

vi.mock('../components/TodayView.tsx', () => ({
  TodayView: ({ onStartSession }: { onStartSession: (key: string) => void }) => (
    <button onClick={() => onStartSession('D1')}>Begin</button>
  ),
}));
vi.mock('../components/DailyView.tsx', () => ({
  DailyView: ({ dailyLog }: { dailyLog?: IDailyLog }) =>
    dailyLog ? <output>Steps {dailyLog.steps}</output> : null,
}));
vi.mock('../components/SessionLogger.tsx', () => ({
  SessionLogger: ({ session }: { session: ISession }) => <output>Notes {session.notes}</output>,
}));

const date = getTodayDateIST();
const updatedAt = new Date().toISOString();
const session = { _id: 'session-1', date, planDayKey: 'D1' };

function holdRead<T>() {
  let release!: (value: T) => void;
  let start!: () => void;
  const started = new Promise<void>((resolve) => {
    start = resolve;
  });
  const response = new Promise<T>((resolve) => {
    release = resolve;
  });
  return {
    started,
    release,
    read: () => {
      start();
      return response;
    },
  };
}

beforeEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()));
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('[]')),
  );
  vi.spyOn(api, 'getPlan').mockResolvedValue([
    { key: 'D1', kind: 'training', name: 'Push', items: [] },
  ]);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('limits offline previews to the requested dates and applies pending session changes', async () => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  const saved = {
    ...session,
    date: '2026-12-24',
    clientId: session._id,
    updatedAt,
    status: 'planned' as const,
  };
  await db.cachedSessions.bulkPut([
    saved,
    { ...saved, _id: 'old', clientId: 'old', date: '2026-12-20', status: 'in_progress' },
    { ...saved, _id: 'later', clientId: 'later', date: '2026-12-31' },
  ]);
  await enqueueOperation(
    {
      opId: 'skip',
      entity: 'session',
      action: 'upsert',
      clientId: saved._id,
      updatedAt,
      payload: { status: 'skipped' },
    },
    { autoFlush: false },
  );
  expect(await fetchWorkoutList('2026-12-24', '2026-12-30')).toEqual([
    { ...saved, status: 'skipped' },
  ]);
  expect(await db.syncQueue.count()).toBe(1);
  expect(fetch).not.toHaveBeenCalled();
});

it('keeps a pending daily edit visible and durable when an earlier GET returns', async () => {
  const read = holdRead<IDailyLog[]>();
  vi.spyOn(api, 'getDailyLogs').mockImplementation(read.read);
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: /Health/i }));
  await waitFor(() => read.started);
  await act(async () => {
    await enqueueOperation(
      {
        opId: 'B',
        entity: 'daily',
        action: 'upsert',
        clientId: 'daily-' + date,
        updatedAt,
        payload: { date, steps: 300 },
      },
      { autoFlush: false },
    );
    read.release([{ date, steps: 100, weightKg: 75 }]);
  });
  const visible = await screen.findByText(/^Steps /);
  expect(visible.textContent).toBe('Steps 300');
  expect(await db.cachedDailyLogs.get(date)).toMatchObject({ steps: 300, weightKg: 75 });
  expect(await db.syncQueue.count()).toBe(1);
});

it('rejects stale session fields even if the edit is acknowledged before the GET returns', async () => {
  const read = holdRead<SessionDetailResponse>();
  vi.spyOn(api, 'createSession').mockResolvedValue(session);
  vi.spyOn(api, 'getSession').mockImplementation(read.read);
  vi.spyOn(api, 'sync').mockResolvedValue({ results: [{ id: 'B', status: 'applied' }] });
  render(<App />);
  fireEvent.click(await screen.findByText('Begin'));
  await waitFor(() => read.started);
  await act(async () => {
    await enqueueOperation(
      {
        opId: 'B',
        entity: 'session',
        action: 'upsert',
        clientId: session._id,
        updatedAt,
        payload: { notes: 'new' },
      },
      { autoFlush: false },
    );
    await flushSyncQueue();
    read.release({ ...session, notes: 'old', sets: [] });
  });
  const visible = await screen.findByText(/^Notes /);
  expect(visible.textContent).toBe('Notes new');
  expect(await db.cachedSessions.get(session._id)).toMatchObject({ notes: 'new', date, sets: [] });
  expect(await db.syncQueue.count()).toBe(0);
});

it('reconciles pending set edits, creates and deletes only for the relevant session', async () => {
  const read = holdRead<SessionDetailResponse>();
  vi.spyOn(api, 'getSession').mockImplementation(read.read);
  const result = fetchSession(session._id);
  await read.started;
  const fields = {
    sessionId: session._id,
    loadUnit: 'perHand' as const,
    exercise: 'db-fly',
    isWarmup: false,
    updatedAt,
  };
  const existing = { ...fields, clientId: 'one', setIndex: 1, reps: 5 };
  const removed = { ...fields, clientId: 'two', setIndex: 2, reps: 8 };
  const add = { ...fields, clientId: 'three', setIndex: 3, reps: 10 };
  for (const [clientId, payload] of [
    ['one', { reps: 12 }],
    ['two', {}],
    ['three', add],
    ['other', { ...add, sessionId: 'unrelated' }],
  ] as const) {
    await enqueueOperation(
      {
        opId: clientId,
        clientId,
        entity: 'set',
        updatedAt,
        payload,
        action: clientId === 'two' ? 'delete' : 'upsert',
      },
      { autoFlush: false },
    );
  }
  read.release({ ...session, sets: [existing, removed] });
  const expected = [{ ...existing, reps: 12 }, add];
  expect((await result)?.sets).toEqual(expected);
  expect((await db.cachedSessions.get(session._id))?.sets).toEqual(expected);
  expect(await db.syncQueue.count()).toBe(4);
});
