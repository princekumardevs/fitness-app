import 'fake-indexeddb/auto';
import { fireEvent, cleanup, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import {
  defaultEquipment,
  gymDays,
  gymStart,
  gymAlternatives,
  hybridTraining,
  type EquipmentSettings,
  type ISession,
  type ISetLog,
  type TrainingSelection,
} from '@fitness-app/shared';
import { api, ApiError } from '../api/client.ts';
import { GymPanel } from '../components/GymPanel.tsx';
import { SessionLogger } from '../components/SessionLogger.tsx';
import { ReplacementPreview } from '../components/ReplacementPreview.tsx';
import { useTraining } from '../hooks/useTraining.ts';
import { editEquipment, readEquipment, syncEquipment } from '../db/equipment.ts';
import { db } from '../db/index.ts';
import { operation, write } from '../db/queuedWrites.ts';
import { buildBlockReport, blockRange } from '../blockReport.ts';
import { nextWorkout } from '../nextWorkout.ts';

const selected: TrainingSelection = { revision: 1, choices: [{ program: 'gym', from: gymStart }] };
const panelChanged = vi.fn();
function Panel({ today = '2027-01-03' }: { today?: string } = {}) {
  const training = useTraining(true, panelChanged);
  return <GymPanel today={today} training={training} onReview={vi.fn()} />;
}
function renderPanel(today?: string) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <Panel today={today} />
    </QueryClientProvider>,
  );
}
afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  localStorage.clear();
  await Promise.all(db.tables.map((table) => table.clear()));
});

it('previews all twelve weeks without writes and caches only an acknowledged selection for offline use', async () => {
  const get = vi.spyOn(api, 'getTraining').mockResolvedValue({ revision: 0, choices: [] });
  const save = vi.spyOn(api, 'selectTraining').mockResolvedValue(selected);
  const view = renderPanel();
  const select = await screen.findByText('Select Gym program');
  fireEvent.click(screen.getByText('Preview all 12 weeks'));
  const weeks = screen.getByLabelText('Gym preview week');
  for (let i = 1; i <= 12; i++) {
    fireEvent.change(weeks, { target: { value: String(i) } });
    expect(
      screen.getByText(new RegExp(`^${[46, 55, 66][i - 1] ?? 74} working sets · RIR`)),
    ).toBeTruthy();
    expect(screen.getByText(/Sat · Lower B/)).toBeTruthy();
  }
  fireEvent.click(select);
  fireEvent.click(screen.getByText('Cancel'));
  expect(save).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Select Gym program'));
  fireEvent.click(screen.getByText('Confirm Gym program'));
  expect(await screen.findByText('Selected · Hybrid schedule')).toBeTruthy();
  expect(screen.getByText('Gym · Starts 4 Jan')).toBeTruthy();
  expect(screen.getByText('Return to previous schedule')).toBeTruthy();
  expect(screen.getByText('Use saved D1–D7 plan')).toBeTruthy();
  expect(screen.queryByText('Select Gym program')).toBeNull();
  expect(save.mock.calls[0]?.[0]).toEqual({ revision: 0, program: 'gym' });
  expect(panelChanged).toHaveBeenCalledOnce();
  view.unmount();
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  get.mockRejectedValue(new TypeError());
  renderPanel();
  expect(screen.getByText('Selected · Hybrid schedule')).toBeTruthy();
  expect(screen.getByText('Gym · Starts 4 Jan')).toBeTruthy();
  expect(screen.getByText('Reconnect to confirm your training plan.')).toBeTruthy();
  expect(screen.queryByText('Return to previous schedule')).toBeNull();
  expect(await db.syncQueue.count()).toBe(0);
});

it('rereads after a stale selection and requires a new decision', async () => {
  vi.spyOn(api, 'getTraining')
    .mockResolvedValueOnce({ revision: 0, choices: [] })
    .mockResolvedValue(selected);
  const save = vi.spyOn(api, 'selectTraining').mockRejectedValue(new ApiError('Conflict', 409));
  renderPanel();
  fireEvent.click(await screen.findByText('Select Gym program'));
  fireEvent.click(screen.getByText('Confirm Gym program'));
  await screen.findByRole('alert');
  expect(await screen.findByText('Return to previous schedule')).toBeTruthy();
  expect(panelChanged).not.toHaveBeenCalled();
  expect(save).toHaveBeenCalledOnce();
});

const slug = 'incline-db-press';
const row: ISetLog = {
  sessionId: 'session',
  clientId: 'set',
  exercise: slug,
  setIndex: 1,
  load: 22.5,
  loadUnit: 'perHand',
  isWarmup: false,
  reps: 10,
  rir: 3,
  updatedAt: '2027-01-04T10:00:00.000Z',
};
const day = gymDays(1)[0]!;
const session: ISession = {
  _id: 'session',
  date: gymStart,
  planDayKey: day.key,
  prescription: day,
  status: 'in_progress',
  replacementAccess: { enabled: true, locked: [] },
};

it('uses the performed dumbbell target, offers a small step without applying it and keeps actual RIR on the timer', async () => {
  const item = gymAlternatives(day, 0)[0]!;
  const add = vi.fn(),
    update = vi.fn(),
    timer = vi.fn();
  const dock = document.createElement('div');
  const client = new QueryClient();
  const prior = {
    sessionDate: gymStart,
    sets: [row, { ...row, setIndex: 2, rir: 4 }],
    target: item,
    completeForProgression: true,
  };
  function draw(sets: ISetLog[], ready = true) {
    return (
      <QueryClientProvider client={client}>
        <SessionLogger
          session={{ ...session, date: '2027-01-08' }}
          planDay={{ ...day, items: [item] }}
          sets={sets}
          lastSetsByExercise={{ [slug]: prior }}
          historyReady={ready}
          gymProfile={{ [slug]: { increment: 1.25, note: 'Bench 3' } }}
          onAddSet={add}
          onUpdateSet={update}
          onDeleteSet={vi.fn()}
          onTriggerTimer={timer}
          onBackToToday={vi.fn()}
          onFinishSession={vi.fn()}
          restPreview={{ sessionId: 'session', exercise: slug, container: dock }}
        />
      </QueryClientProvider>
    );
  }
  const { rerender } = render(draw([]));
  expect(screen.getByText(/Try 23.75 kg per hand × 6/)).toBeTruthy();
  expect(screen.getByText(/Target RIR 3–4 · Bench 3/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /Add Set/ }));
  expect(add).toHaveBeenCalledWith(
    slug,
    expect.objectContaining({ load: 22.5, recommendedLoad: 23.75 }),
  );
  rerender(draw([], false));
  expect(screen.queryByText(/23.75/)).toBeNull();
  rerender(draw([row]));
  expect(dock.textContent).toContain('6–10 reps · RIR 3–4');
  expect(dock.textContent).toContain('22.5 kg per hand');
  expect(dock.textContent).not.toContain('15 kg');
  fireEvent.click(screen.getByLabelText('+1.25'));
  expect(update).toHaveBeenCalledWith('set', { load: 23.75 });
  fireEvent.click(screen.getByRole('button', { name: '4' }));
  expect(update).toHaveBeenCalledWith('set', { rir: 4 });
  expect(timer).toHaveBeenCalledWith(180, slug);
});

it('keeps a second alternative and old unsent work across an offline choice, and locks the whole slot', async () => {
  const lower = {
    ...session,
    planDayKey: 'D2',
    date: '2027-01-05',
    prescription: gymDays(1)[1]!,
    sets: [],
  };
  const qc = new QueryClient();
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  qc.setQueryData(['session', lower._id], lower);
  await db.cachedSessions.put({ ...lower, clientId: 'session', updatedAt: 'now' });
  await write(qc, operation('daily', 'legacy', { date: '2026-12-01', steps: 1100 }));
  const old = await db.syncQueue.toArray();
  const swap = vi.fn(async (index: number, original: string, target: string) => {
    await write(qc, operation('replacement', 'session', { index, original, target }));
  });
  const props = { session: lower, sets: [], index: 0, onReplace: swap };
  const { rerender } = render(<ReplacementPreview {...props} />);
  fireEvent.click(screen.getByText('Replace for today'));
  fireEvent.change(screen.getByLabelText('Alternative'), { target: { value: 'smith-squat' } });
  expect(screen.getByText(/Smith Squat · 2 × 8–12 · kg plates/)).toBeTruthy();
  fireEvent.click(screen.getByText('Confirm replacement'));
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Confirm replacement' }).hasAttribute('disabled'),
    ).toBe(false),
  );
  expect(swap).toHaveBeenCalledWith(0, 'hack-squat', 'smith-squat');
  expect(screen.queryByRole('alert')).toBeNull();
  const rows = await db.syncQueue.toArray();
  expect(rows[0]).toEqual(old[0]);
  expect(rows[1]?.payload).toMatchObject({ target: 'smith-squat' });
  expect((await db.cachedSessions.get('session'))?.replacements?.changes[0]?.item?.exercise).toBe(
    'smith-squat',
  );
  rerender(
    <ReplacementPreview {...props} sets={[{ ...row, exercise: 'leg-press', deletedAt: 'now' }]} />,
  );
  expect(screen.queryByText('Replace for today')).toBeNull();
});

it('keeps pending Gym setup notes and fractional increments separate from a remote edit', async () => {
  const current = await readEquipment();
  const settings: EquipmentSettings = {
    ...defaultEquipment,
    active: 'Gym',
    Gym: { [slug]: { note: 'Seat 3', increment: 0.25 } },
  };
  await editEquipment(current, settings);
  const remote = {
    revision: current.revision + 1,
    settings: { ...settings, Gym: { [slug]: { note: 'Seat 4', increment: 0.25 } } },
  };
  vi.spyOn(api, 'saveEquipment').mockRejectedValue(new ApiError('Conflict', 409));
  vi.spyOn(api, 'getEquipment').mockResolvedValue(remote);
  await syncEquipment();
  const local = await readEquipment();
  expect(local).toMatchObject({ settings, conflict: remote });
  expect(await db.syncQueue.count()).toBe(0);
  await editEquipment(local, 'server');
  expect(await readEquipment()).toEqual(remote);
});

it('counts a paired light set once in the Gym report, keeps other programs separate and stops after week 12', () => {
  const workout = {
    ...session,
    status: 'completed' as const,
    sets: [
      { ...row, exercise: 'single-arm-cable-lateral-raise', loadUnit: 'total' as const },
      { ...row, isWarmup: true, rir: 1 },
    ],
  };
  const report = buildBlockReport(
    blockRange(gymStart, '2027-03-29'),
    { complete: true, sessions: [workout, { ...workout, prescription: undefined }] },
    true,
  );
  expect(report.weeks).toHaveLength(12);
  expect(report.weeks[0]).toMatchObject({ workouts: 1, hardSets: 0, workingSets: 1 });
  expect(report.strength[0]?.perSide).toBe(true);
  const plan = {
    schedule: { ...hybridTraining, training: selected },
    options: {},
    originalDays: [],
  };
  expect(nextWorkout('2027-01-07', [], plan)).toMatchObject({
    date: '2027-01-08',
    plan: { name: 'Upper C' },
  });
  expect(nextWorkout('2027-03-28', [], plan)).toEqual({ kind: 'review' });
});

it('shows the pending Gym program state before the block start', async () => {
  const get = vi
    .spyOn(api, 'getTraining')
    .mockResolvedValue({ revision: 1, choices: [{ program: 'gym', from: gymStart }] });
  const view = renderPanel('2027-01-03');
  expect(await screen.findByText(/Gym · Starts 4 Jan/)).toBeTruthy();
  expect(screen.getByText('Selected · Hybrid schedule')).toBeTruthy();
  expect(screen.getByText('Use saved D1–D7 plan')).toBeTruthy();
  expect(screen.getByText('Return to previous schedule')).toBeTruthy();
  expect(screen.queryByText('Select Gym program')).toBeNull();
  view.unmount();
  get.mockRestore();
});

it('resolves a previous choice back to the saved plan', async () => {
  vi.spyOn(api, 'getTraining').mockResolvedValue({
    revision: 3,
    choices: [
      { from: '2026-12-18', program: 'original' },
      { from: gymStart, program: 'gym' },
      { from: '2027-01-10', program: 'previous' },
    ],
  });
  renderPanel('2027-01-12');
  expect(await screen.findByText('Selected · Saved D1–D7 plan')).toBeTruthy();
  expect(screen.getByText('Select Gym program')).toBeTruthy();
  expect(screen.queryByText('Use saved D1–D7 plan')).toBeNull();
  expect(screen.queryByText('Return to previous schedule')).toBeNull();
});

it('lets the completed Gym block choose the saved plan without restarting Gym', async () => {
  const get = vi
    .spyOn(api, 'getTraining')
    .mockResolvedValue({ revision: 1, choices: [{ program: 'gym', from: gymStart }] });
  const save = vi.spyOn(api, 'selectTraining').mockResolvedValue({
    revision: 2,
    choices: [
      { program: 'gym', from: gymStart },
      { program: 'original', from: '2027-03-29' },
    ],
  });
  const view = renderPanel('2027-03-29');
  expect(await screen.findByText(/Block complete/)).toBeTruthy();
  expect(screen.getByText('Choose your next plan below.')).toBeTruthy();
  expect(screen.getByText('Use saved D1–D7 plan')).toBeTruthy();
  expect(screen.getByText('Return to previous schedule')).toBeTruthy();
  expect(screen.queryByText('Select Gym program')).toBeNull();
  fireEvent.click(screen.getByText('Use saved D1–D7 plan'));
  expect(await screen.findByText('Saved D1–D7 plan')).toBeTruthy();
  fireEvent.click(screen.getByText('Confirm change'));
  expect(await screen.findByText('Selected · Saved D1–D7 plan')).toBeTruthy();
  expect(save.mock.calls[0]?.[0]).toMatchObject({ revision: 1, program: 'original' });
  view.unmount();
  get.mockRestore();
  save.mockRestore();
});

it('rejects invalid Gym stations in local equipment storage', async () => {
  const current = await readEquipment();
  await expect(
    editEquipment(current, {
      ...current.settings,
      active: 'Gym',
      Gym: { 'incline-smith-press': { increment: 0 } },
    }),
  ).rejects.toThrow('Invalid equipment settings');
  await expect(
    editEquipment(current, {
      ...current.settings,
      active: 'Gym',
      Gym: { 'not-a-gym-exercise': {} },
    }),
  ).rejects.toThrow('Invalid equipment settings');
  await expect(
    editEquipment(current, {
      ...current.settings,
      active: 'Gym',
      Gym: { 'incline-smith-press': { increment: 0.001 } },
    }),
  ).rejects.toThrow('Invalid equipment settings');
});
