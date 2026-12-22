import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { getTodayDateIST, type IDailyLog, type ISession } from '@fitness-app/shared';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from '../App.tsx';
import { api, type SessionDetailResponse } from '../api/client.js';
import { db } from '../db/index.js';
import { operation, write } from '../db/queuedWrites.js';
import { flushSyncQueue, isSyncFlushing } from '../db/syncManager.js';
import { DailyLogForm } from '../components/DailyLogForm.tsx';

type Operations = Parameters<typeof api.sync>[0];
const date = getTodayDateIST();
const legacyDate = '2026-11-02';
const parent = { _id: 'parent', date, planDayKey: 'D1' };
const set = {
  _id: 'set-one',
  sessionId: 'parent',
  clientId: 'client-one',
  exercise: 'fly',
  setIndex: 1,
  reps: 5,
  isWarmup: false,
  loadUnit: 'perHand' as const,
  updatedAt: new Date().toISOString(),
};
let qc: QueryClient;
let detail: SessionDetailResponse;
let daily: IDailyLog;
let sent: Operations;
let online: boolean;

// Keep App, React Query, the real sync manager and IndexedDB. Replace only
// the view controls and the HTTP boundary so delivery order is under test control.
vi.mock('../components/TodayView.tsx', () => ({
  TodayView: ({ onStartSession }: { onStartSession: (key: string) => void }) => {
    qc = useQueryClient();
    return <button onClick={() => onStartSession('D1')}>Start</button>;
  },
}));
vi.mock('../components/HistoryView.tsx', () => ({
  HistoryView: ({
    onSelectSession,
    onAddPastSession,
    sessions,
    onSelectPlanDay,
    onFetchNextPage,
    hasNextPage,
  }: {
    onSelectSession: (id: string) => void;
    onAddPastSession: () => void;
    sessions: { _id?: string; hasPR: boolean }[];
    onSelectPlanDay: (key: string) => void;
    onFetchNextPage: () => void;
    hasNextPage: boolean;
  }) => (
    <>
      <button onClick={() => onSelectSession('parent')}>Open detail</button>
      <button onClick={onAddPastSession}>Past</button>
      <button onClick={() => onSelectPlanDay('D2')}>Filter D2</button>
      {hasNextPage && <button onClick={() => onFetchNextPage()}>Next page</button>}
      <output>{sessions.map((s) => s._id + (s.hasPR ? '*' : '')).join(',')}</output>
    </>
  ),
}));
vi.mock('../components/AddPastSessionModal.tsx', () => ({
  AddPastSessionModal: ({ onSubmit }: { onSubmit: (data: object) => Promise<void> }) => (
    <button
      onClick={() => void onSubmit({ date: legacyDate, planDayKey: 'D1', prefillFromPlan: true })}
    >
      Prefill
    </button>
  ),
}));
vi.mock('../components/SessionLogger.tsx', () => ({
  SessionLogger: ({
    onAddSet,
    onUpdateSet,
    onDeleteSet,
    sets,
  }: {
    onAddSet: (s: string) => void;
    onUpdateSet: (id: string, data: object) => void;
    onDeleteSet: (id: string) => void;
    sets: SessionDetailResponse['sets'];
  }) => (
    <>
      <button onClick={() => onAddSet('fly')}>Active add</button>
      {sets[0] && <button onClick={() => onDeleteSet(sets[0]!.clientId!)}>Remove active</button>}
      {sets.map((s) => (
        <button key={s.clientId} onClick={() => onUpdateSet(s.clientId!, { reps: 19 })}>
          Active {s.reps}
        </button>
      ))}
    </>
  ),
}));
vi.mock('../components/SessionDetailView.tsx', () => ({
  SessionDetailView: ({
    session,
    onUpdateSet,
    onDeleteSet,
    onUpdateSession,
    onAddSet,
    onDelete,
  }: {
    session: SessionDetailResponse | null;
    onUpdateSet: (id: string, data: object) => void;
    onUpdateSession: (id: string, data: object) => void;
    onDeleteSet: (id: string) => void;
    onAddSet: (s: string) => void;
    onDelete: (id: string) => void;
  }) =>
    session ? (
      <>
        <output>
          Detail {session._id} {session.notes} {session.sets.map((s) => s.reps).join(',')}
        </output>
        {[9, 15].map((n) => (
          <button key={n} onClick={() => onUpdateSet('set-one', { reps: n })}>
            Reps {n}
          </button>
        ))}
        {['old', 'latest'].map((notes) => (
          <button key={notes} onClick={() => onUpdateSession('parent', { notes })}>
            Note {notes}
          </button>
        ))}
        <button onClick={() => onDeleteSet('set-one')}>Remove set</button>
        <button onClick={() => onAddSet('fly')}>History add</button>
        <button onClick={() => onDelete('parent')}>Remove session</button>
      </>
    ) : null,
}));
vi.mock('../components/DailyView.tsx', () => ({
  DailyView: ({
    dailyLog,
    dailySyncState,
    onSaveDailyLog,
  }: {
    dailyLog: IDailyLog;
    dailySyncState?: 'pending' | 'failed';
    onSaveDailyLog: (d: IDailyLog) => void;
  }) => (
    <>
      <output>Steps {dailyLog?.steps}</output>
      <button
        onClick={() =>
          onSaveDailyLog({
            date,
            steps: 5,
            calories: 2100,
            caloriesComplete: true,
            confirmedCalories: 2100,
          })
        }
      >
        Confirm intake
      </button>
      <DailyLogForm
        date={date}
        initialData={dailyLog}
        syncState={dailySyncState}
        onSave={() => {}}
      />
      {[100, 300].map((steps) => (
        <button key={steps} onClick={() => onSaveDailyLog({ date, steps })}>
          Save {steps}
        </button>
      ))}
    </>
  ),
}));

function gate() {
  let release!: () => void;
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { wait, release };
}
function applied(ops: Operations) {
  return { results: ops.map((op) => ({ id: op.id, status: 'applied' as const })) };
}
function persist(ops: Operations) {
  for (const op of ops) {
    if (op.entity === 'daily') Object.assign(daily, op.payload);
    if (op.entity === 'session') Object.assign(detail, op.payload);
    if (op.entity === 'set') {
      const row = detail.sets.find((s) => s._id === op.clientId || s.clientId === op.clientId);
      if (op.action === 'delete') detail.sets = detail.sets.filter((s) => s !== row);
      else if (row) Object.assign(row, op.payload);
      else detail.sets.push({ ...set, ...op.payload, clientId: op.clientId, _id: 'created' });
    }
  }
  return applied(ops);
}
async function click(label: string) {
  fireEvent.click(await screen.findByText(label));
}
async function history() {
  render(<App />);
  await screen.findByText('Start');
  await click('History');
  await click('Open detail');
  await screen.findByText(/Detail parent/);
}
async function idle() {
  await act(waitForMutations);
}
async function waitForMutations() {
  if (qc.isMutating()) {
    await new Promise<void>((resolve) => {
      const unsubscribe = qc.getMutationCache().subscribe(() => {
        if (!qc.isMutating()) {
          unsubscribe();
          resolve();
        }
      });
    });
  }
  expect(isSyncFlushing()).toBe(false);
  expect(qc.isMutating()).toBe(0);
}
beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
  online = true;
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online);
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('[]')),
  );
  detail = { ...parent, sets: [{ ...set }] };
  daily = { date, steps: 5 };
  sent = [];
  vi.spyOn(api, 'getPlan').mockResolvedValue([
    {
      key: 'D1',
      kind: 'training',
      name: 'Push',
      items: [{ exercise: 'fly', sets: 2, repMin: 8, repMax: 12 }],
    },
  ] as Awaited<ReturnType<typeof api.getPlan>>);
  vi.spyOn(api, 'getHistory').mockResolvedValue({ sessions: [], nextCursor: null });
  vi.spyOn(api, 'getSessions').mockResolvedValue([parent]);
  vi.spyOn(api, 'createSession').mockResolvedValue({
    ...parent,
    status: 'in_progress',
    startedAt: new Date().toISOString(),
  });
  vi.spyOn(api, 'getSession').mockImplementation(async () => structuredClone(detail));
  vi.spyOn(api, 'getDailyLogs').mockImplementation(async () => [{ ...daily }]);
  vi.spyOn(api, 'sync').mockImplementation(async (ops) => {
    sent.push(...ops);
    return persist(ops);
  });
});
afterEach(async () => {
  await idle();
  cleanup();
  qc.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each(['set', 'session', 'daily'] as const)(
  'prevents delayed REST from overwriting the later %s edit',
  async (entity) => {
    const late = gate();
    const rest = vi.fn(async (value: unknown) => {
      if (value === 9 || value === 'old' || value === 100) await late.wait;
      if (entity === 'set') detail.sets[0]!.reps = Number(value);
      if (entity === 'session') detail.notes = String(value);
      if (entity === 'daily') daily.steps = Number(value);
    });
    vi.spyOn(api, 'updateSet').mockImplementation(async (_, d) => {
      await rest(d.reps);
      return set;
    });
    vi.spyOn(api, 'updateSession').mockImplementation(async (_, d) => {
      await rest(d.notes);
      return parent;
    });
    vi.spyOn(api, 'saveDailyLog').mockImplementation(async (_, d) => {
      await rest(d.steps);
      return daily;
    });
    const labels = {
      set: ['Reps 9', 'Reps 15'],
      session: ['Note old', 'Note latest'],
      daily: ['Save 100', 'Save 300'],
    } as const;
    if (entity === 'daily') {
      render(<App />);
      await screen.findByText('Start');
      await click('Health');
      await screen.findByText('Steps 5');
    } else await history();
    try {
      await click(labels[entity][0]);
      await waitFor(() => expect(sent).toHaveLength(1));
      await click(labels[entity][1]);
      await waitFor(() => expect(sent).toHaveLength(2));
    } finally {
      await act(async () => {
        late.release();
        await waitForMutations();
      });
    }
    expect([detail.sets[0]?.reps, detail.notes, daily.steps]).toEqual([
      entity === 'set' ? 15 : 5,
      entity === 'session' ? 'latest' : undefined,
      entity === 'daily' ? 300 : 5,
    ]);
    expect(rest).not.toHaveBeenCalled();
    await screen.findByText(
      entity === 'daily'
        ? 'Steps 300'
        : entity === 'set'
          ? /Detail parent 15/
          : /Detail parent latest 5/,
    );
    await act(async () => {
      expect(await db.syncQueue.count()).toBe(0);
    });
  },
);

it('keeps history page order and restarts pagination when the plan filter changes', async () => {
  const row = { ...parent, durationMin: null, totalHardSets: 1, hasPR: true };
  vi.mocked(api.getHistory)
    .mockResolvedValueOnce({ sessions: [row], nextCursor: 'next' })
    .mockResolvedValueOnce({ sessions: [{ ...row, _id: 'second' }], nextCursor: null })
    .mockResolvedValueOnce({
      sessions: [{ ...row, _id: 'filtered', planDayKey: 'D2' }],
      nextCursor: null,
    });
  render(<App />);
  await screen.findByText('Start');
  expect(api.getHistory).not.toHaveBeenCalled();
  await click('History');
  await click('Next page');
  await screen.findByText('parent,second');
  await click('Filter D2');
  await screen.findByText('filtered');
  expect(vi.mocked(api.getHistory).mock.calls.map(([params]) => params)).toMatchObject([
    { planDay: undefined, cursor: undefined, limit: 50 },
    { planDay: undefined, cursor: 'next', limit: 50 },
    { planDay: 'D2', cursor: undefined, limit: 50 },
  ]);
});

it('keeps a newer optimistic edit and independent notes through an older failure', async () => {
  const first = gate();
  const second = gate();
  vi.mocked(api.sync)
    .mockImplementationOnce(async () => {
      await first.wait;
      throw new Error('lost');
    })
    .mockImplementation(async (ops) => {
      await second.wait;
      return persist(ops);
    });
  const patch = vi.spyOn(api, 'updateSet').mockImplementation(async (_, data) => {
    if (data.reps === 9) {
      await first.wait;
      throw new Error('lost');
    }
    return set;
  });
  await history();
  try {
    await click('Reps 9');
    await waitFor(() => expect(api.sync).toHaveBeenCalledTimes(1));
    await click('Reps 15');
    await click('Note latest');
    await screen.findByText(/Detail parent latest 15/);
    first.release();
    await waitFor(() => expect(api.sync).toHaveBeenCalledTimes(2));
    expect(screen.getByText(/Detail parent latest 15/)).toBeTruthy();
    expect(await db.syncQueue.count()).toBe(2);
    expect(patch).not.toHaveBeenCalled();
  } finally {
    first.release();
    second.release();
  }
  await idle();
  expect(detail.sets[0]?.reps).toBe(15);
  expect(detail.notes).toBe('latest');
});

it('creates a historical session and two prefill children once and navigates using its Mongo ID', async () => {
  const create = vi.spyOn(api, 'createSession').mockResolvedValue(parent);
  const child = vi.spyOn(api, 'createSet').mockResolvedValue(set);
  vi.mocked(api.getSessions).mockImplementation(async () =>
    sent.length ? [{ ...parent, clientId: sent[0]!.clientId } as ISession] : [],
  );
  render(<App />);
  await screen.findByText('Start');
  await click('History');
  await click('Past');
  await click('Prefill');
  await screen.findByText(/Detail parent/);
  expect(create).not.toHaveBeenCalled();
  expect(child).not.toHaveBeenCalled();
  expect(sent).toHaveLength(3);
  const first = sent[0]!;
  expect(first.payload).toMatchObject({
    date: legacyDate,
    planDayKey: 'D1',
    status: 'in_progress',
    startedAt: first.updatedAt,
  });
  expect(new Set(sent.map((op) => op.clientId)).size).toBe(3);
  for (const [i, op] of sent.slice(1).entries()) {
    expect(op.payload).not.toHaveProperty('rir');
    expect(op.payload).toMatchObject({
      sessionId: first.clientId,
      exercise: 'fly',
      setIndex: i + 1,
      load: 0,
      reps: 8,
      isWarmup: false,
    });
  }
});

it('uses the same client identity for a pending active set and its immediate edit', async () => {
  const create = vi.spyOn(api, 'createSet').mockResolvedValue(set);
  const patch = vi.spyOn(api, 'updateSet').mockResolvedValue(set);
  detail.sets = [];
  render(<App />);
  await click('Start');
  await screen.findByText('Active add');
  online = false;
  await click('Active add');
  await click('Active 12');
  await idle();
  const ops = await db.syncQueue.toArray();
  expect(ops).toHaveLength(1);
  expect(ops[0]?.payload).toMatchObject({
    sessionId: 'parent',
    reps: 19,
    clientId: ops[0]?.clientId,
  });
  expect(create).not.toHaveBeenCalled();
  expect(patch).not.toHaveBeenCalled();
});

it('recovers offline writes on a recreated manager without an independent REST fallback', async () => {
  const create = vi.spyOn(api, 'createSet').mockResolvedValue(set);
  await history();
  online = false;
  await act(async () => {
    fireEvent.click(screen.getByText('History add'));
    fireEvent.click(screen.getByText('Note latest'));
    await waitForMutations();
  });
  cleanup();
  const rows = await db.syncQueue.toArray();
  expect(rows).toHaveLength(2);
  expect(api.sync).not.toHaveBeenCalled();
  online = true;
  vi.resetModules();
  const other = await import('../db/syncManager.js');
  const otherDb = (await import('../db/index.js')).db;
  const api2 = (await import('../api/client.js')).api;
  try {
    const sync = vi.spyOn(api2, 'sync').mockImplementation(async (ops) => persist(ops));
    await act(async () => {
      await other.flushSyncQueue();
    });
    expect(sync.mock.calls[0]?.[0].map((op) => op.id)).toEqual(rows.map((row) => row.opId));
    expect(detail.notes).toBe('latest');
    expect(detail.sets).toHaveLength(2);
    expect(create).not.toHaveBeenCalled();
    expect(await db.syncQueue.count()).toBe(0);
  } finally {
    otherDb.close();
  }
});

it('does not resend a history set via REST after losing a sync acknowledgement', async () => {
  const create = vi.spyOn(api, 'createSet').mockResolvedValue(set);
  vi.mocked(api.sync).mockImplementationOnce(async (ops) => {
    persist(ops);
    throw new Error('lost acknowledgement');
  });
  await history();
  await click('History add');
  await idle();
  const [row] = await db.syncQueue.toArray();
  expect(row).toMatchObject({ retryCount: 1, status: 'pending' });
  expect(row?.clientId).toBe(detail.sets[1]?.clientId);
  expect(create).not.toHaveBeenCalled();
});

it('never sends a competing delete and offers set undo only after acknowledgement', async () => {
  const remove = vi.spyOn(api, 'deleteSet').mockResolvedValue({ ok: true });
  const hold = gate();
  vi.mocked(api.sync).mockImplementationOnce(async (ops) => {
    await hold.wait;
    return persist(ops);
  });
  await history();
  try {
    await click('Remove set');
    await waitFor(() => expect(api.sync).toHaveBeenCalledTimes(1));
    expect(screen.queryByText('Set deleted')).toBeNull();
    expect(remove).not.toHaveBeenCalled();
  } finally {
    hold.release();
  }
  await screen.findByText('Set deleted');
  expect(detail.sets).toHaveLength(0);
  const restore = vi.spyOn(api, 'restoreSet').mockResolvedValue(set);
  await act(async () => {
    fireEvent.click(screen.getByText('Undo'));
  });
  expect(restore).toHaveBeenCalledWith('set-one');
});

it('uses ordered synchronization for both session deletion and its undo', async () => {
  const remove = vi.spyOn(api, 'deleteSession').mockResolvedValue({ ok: true });
  const restore = vi.spyOn(api, 'restoreSession').mockResolvedValue(parent);
  await history();
  await click('Remove session');
  await click('Delete Workout');
  await screen.findByText('Workout moved to Recycle Bin');
  await act(async () => {
    fireEvent.click(screen.getByText('Undo'));
    await waitForMutations();
  });
  expect(remove).not.toHaveBeenCalled();
  expect(restore).not.toHaveBeenCalled();
  expect(sent.map((o) => o.action)).toEqual(['delete', 'upsert']);
  expect(sent[1]?.payload.deletedAt).toBeNull();
  expect(sent[1]!.updatedAt > sent[0]!.updatedAt).toBe(true);
});

it('keeps a validation conflict visible without reporting a successful delete', async () => {
  vi.mocked(api.sync).mockImplementation(async (ops) => ({
    results: ops.map((op) => ({ id: op.id, status: 'conflict', error: 'invalid session' })),
  }));
  await history();
  await click('Remove session');
  await click('Delete Workout');
  await idle();
  await screen.findByText('1 failed');
  expect(screen.queryByText('Workout moved to Recycle Bin')).toBeNull();
  expect(await db.syncQueue.toArray()).toMatchObject([
    { status: 'failed', lastError: 'invalid session' },
  ]);
});

it('retains an offline session edit through queued deletion and undo', async () => {
  await history();
  online = false;
  await click('Note latest');
  await idle();
  await click('Remove session');
  await click('Delete Workout');
  await screen.findByText('Workout deletion queued');
  await act(async () => {
    fireEvent.click(screen.getByText('Undo'));
    await waitForMutations();
    const pending = await db.syncQueue.toArray();
    expect(pending.some((row) => row.payload.notes === 'latest')).toBe(true);
    expect(pending.at(-1)?.payload.deletedAt).toBeNull();
  });
  expect(api.sync).not.toHaveBeenCalled();
  online = true;
  await act(async () => {
    await flushSyncQueue();
    expect(await db.syncQueue.count()).toBe(0);
  });
  expect(detail.notes).toBe('latest');
});

it('edits and removes an active set through one writer while its creation is in flight', async () => {
  detail.sets = [];
  const hold = gate();
  const create = vi.spyOn(api, 'createSet').mockResolvedValue(set);
  const remove = vi.spyOn(api, 'deleteSet').mockResolvedValue({ ok: true });
  vi.mocked(api.sync).mockImplementationOnce(async (ops) => {
    sent.push(...ops);
    await hold.wait;
    return persist(ops);
  });
  render(<App />);
  await click('Start');
  try {
    await click('Active add');
    await waitFor(() => expect(sent).toHaveLength(1));
    await click('Active 12');
    await screen.findByText('Active 19');
    expect((await db.syncQueue.toArray())[0]?.clientId).toBe(sent[0]?.clientId);
  } finally {
    hold.release();
  }
  await idle();
  expect(detail.sets.map((s) => s.reps)).toEqual([19]);
  await waitFor(() =>
    expect(qc.getQueryData<SessionDetailResponse>(['session', 'parent'])?.sets[0]?._id).toBe(
      'created',
    ),
  );
  await click('Remove active');
  await idle();
  expect(detail.sets).toHaveLength(0);
  expect(create).not.toHaveBeenCalled();
  expect(remove).not.toHaveBeenCalled();
});

it('sends changed calories before their confirmation without replaying unchanged steps', async () => {
  render(<App />);
  await screen.findByText('Start');
  await click('Health');
  await screen.findByText('Steps 5');
  await click('Confirm intake');
  await idle();
  const calorieRevision = sent[0]?.payload.calorieRevision;
  expect(calorieRevision).toEqual(expect.any(String));
  expect(sent.map((op) => op.payload)).toEqual([
    { date, calories: 2100, calorieRevision },
    { date, caloriesComplete: true, confirmedCalories: 2100, calorieRevision },
  ]);
});

it('does not show Saved while a daily change is pending or rejected', async () => {
  const hold = gate();
  vi.mocked(api.sync).mockImplementationOnce(async (ops) => {
    await hold.wait;
    return { results: ops.map(({ id }) => ({ id, status: 'conflict', error: 'invalid steps' })) };
  });
  render(<App />);
  await screen.findByText('Start');
  await click('Health');
  await screen.findByText('Steps 5');
  try {
    await click('Save 300');
    await screen.findByText('Pending sync');
    expect(screen.queryByText('✓ Saved')).toBeNull();
  } finally {
    await act(async () => {
      hold.release();
      await waitForMutations();
    });
  }
  await screen.findByText('Sync failed');
  await screen.findByText('1 failed');
  expect(screen.queryByText('✓ Saved')).toBeNull();
  expect(await db.syncQueue.toArray()).toMatchObject([
    { status: 'failed', payload: { steps: 300 } },
  ]);
});

it('keeps other sessions, sets and dates independent when reconciling an offline edit', async () => {
  await history();
  online = false;
  const other = {
    ...detail,
    _id: 'other',
    sets: [{ ...set, _id: 'second', sessionId: 'other', clientId: 'other-client' }],
  };
  qc.setQueryData(['session', 'other'], other);
  qc.setQueryData(['daily', '2023-02-01'], [{ date: '2023-02-01', steps: 42 }]);
  await click('Reps 15');
  await idle();
  expect((await db.cachedSessions.get('parent'))?.sets?.[0]?.reps).toBe(15);
  await act(async () => {
    await write(qc, operation('daily', 'daily-' + date, { date, steps: 300 }));
  });
  expect(qc.getQueryData(['session', 'other'])).toEqual(other);
  expect(qc.getQueryData(['daily', '2023-02-01'])).toEqual([{ date: '2023-02-01', steps: 42 }]);
  expect(await db.syncQueue.count()).toBe(2);
});

it('aborts the whole local prefill when a child cannot be persisted', async () => {
  render(<App />);
  await screen.findByText('Start');
  const parentOp = operation('session', 'new-parent', { date, planDayKey: 'D1' });
  const childOp = operation('set', 'new-child', {
    sessionId: 'new-parent',
    exercise: 'fly',
    setIndex: 1,
  });
  const add = db.syncQueue.add.bind(db.syncQueue);
  vi.spyOn(db.syncQueue, 'add').mockImplementation((item) => {
    if (item.entity === 'set') throw new Error('storage full');
    return add(item);
  });
  await act(async () => {
    await expect(write(qc, parentOp, [childOp])).rejects.toThrow('storage full');
    expect(await db.syncQueue.count()).toBe(0);
    expect(await db.cachedSessions.get('new-parent')).toBeUndefined();
  });
  expect(api.sync).not.toHaveBeenCalled();
});
