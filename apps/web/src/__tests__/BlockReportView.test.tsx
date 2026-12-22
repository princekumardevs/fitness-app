import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { type ISetLog } from '@fitness-app/shared';
import App from '../App.tsx';
import { api, ApiError } from '../api/client.ts';
import { BlockReportView } from '../components/BlockReportView.tsx';
import { db } from '../db/index.ts';

const start = '2027-01-04';
const today = '2027-01-14';
const hold: ISetLog = {
  exercise: 'wall-handstand',
  setIndex: 1,
  seconds: 31,
  loadUnit: 'total',
  clientId: 'hold',
  sessionId: 'workout',
  updatedAt: start,
  isWarmup: false,
};
const workout = {
  date: start,
  _id: 'workout',
  planDayKey: 'D1',
  status: 'completed' as const,
  sets: [
    hold,
    { ...hold, exercise: 'incline-db-press', seconds: undefined, reps: 9, load: 12, rir: 1 },
  ],
};

function showReport(date = today) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <BlockReportView start={start} today={date} saved={false} />
    </QueryClientProvider>,
  );
}

beforeEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()));
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('[]')),
  );
  vi.spyOn(api, 'getActivity').mockResolvedValue({
    sessions: [workout],
    nextCursor: null,
    muscles: { 'incline-db-press': 'chest' },
    targets: { chest: { min: 1, max: 4 } },
  });
  vi.spyOn(api, 'getDailyLogs').mockResolvedValue([{ date: start, weightKg: 72 }]);
  vi.spyOn(api, 'getMeasurements').mockResolvedValue([
    { date: start, waist: 85 },
    { date: today, waist: 84 },
  ]);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

it('opens the saved block from Today and the plan without activating nutrition or changing training', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2027-03-29T06:00:00Z'));
  vi.spyOn(api, 'getBlock').mockResolvedValue({
    start,
    bars: true,
    pike: false,
    diet: { kcal: 2000, protein: 100, fat: 50, meals: [], notes: '', estimates: [] },
  });
  const save = vi.spyOn(api, 'setBlock');
  const nutrition = vi.spyOn(api, 'saveNutritionGoal');
  const decision = vi.spyOn(api, 'decideNutrition');
  const { unmount } = render(<App />);
  const review = await screen.findByRole('button', { name: 'Review block' });
  expect(api.getActivity).not.toHaveBeenCalled();
  fireEvent.click(review);
  expect(await screen.findByText('Block report')).toBeTruthy();
  expect(await screen.findByText('Consistency')).toBeTruthy();
  expect(api.getActivity).toHaveBeenCalledWith(
    { scope: 'range', from: start, to: '2027-03-28' },
    undefined,
    expect.anything(),
  );
  expect(api.getMeasurements).toHaveBeenCalledWith(start, '2027-03-28');
  fireEvent.click(screen.getByText(/Back to Today/));
  fireEvent.click(await screen.findByRole('button', { name: /Review training plan/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'Review block' }));
  expect(await screen.findByText('Saved Hybrid plan · 12 weeks')).toBeTruthy();
  fireEvent.click(screen.getByText(/Back to training plan/));
  expect(await screen.findByText('Training plan')).toBeTruthy();
  expect(save).not.toHaveBeenCalled();
  expect(nutrition).not.toHaveBeenCalled();
  expect(decision).not.toHaveBeenCalled();
  unmount();
  expect(await db.syncQueue.count()).toBe(0);
});

it('uses queued corrections through today and preserves the queue and cached logs', async () => {
  const edit = { action: 'upsert' as const, createdAt: 1, updatedAt: today };
  await db.syncQueue.bulkAdd([
    { ...edit, opId: 'move', entity: 'session', clientId: 'workout', payload: { date: today } },
    {
      ...edit,
      opId: 'hold',
      entity: 'set',
      clientId: 'hold',
      payload: { sessionId: 'workout', seconds: 28 },
    },
    {
      ...edit,
      opId: 'weight',
      entity: 'daily',
      clientId: `daily-${start}`,
      payload: { weightKg: 70 },
    },
  ]);
  const queued = await db.syncQueue.toArray();
  showReport();
  expect(await screen.findByText(`Latest: 28 s · ${today}`)).toBeTruthy();
  expect(screen.queryByText(/Milestone reached/)).toBeNull();
  expect(screen.getByText(`Latest: 9 reps · ${today}`)).toBeTruthy();
  expect(screen.getByText(/12 kg total/)).toBeTruthy();
  expect(screen.getByText(/Week 2 .*Partial/)).toBeTruthy();
  expect(await screen.findByText('70.00 kg · 1 weigh-in')).toBeTruthy();
  expect(screen.getByText(`84 cm · ${today} (-1.0 cm)`)).toBeTruthy();
  expect(api.getDailyLogs).toHaveBeenCalledWith(start, today);
  expect(await db.syncQueue.toArray()).toEqual(queued);
  expect(await db.cachedDailyLogs.count()).toBe(0);
});

it('marks partial offline coverage and avoids claiming milestones, targets or missing weeks as zero', async () => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  await db.cachedSessions.put({ ...workout, clientId: 'workout', updatedAt: today });
  await db.cachedDailyLogs.put({ date: start, weightKg: 68, updatedAt: today });
  showReport();
  expect(await screen.findByText(/Only available workouts and skips/)).toBeTruthy();
  expect(screen.getByText(/— days trained/)).toBeTruthy();
  expect(screen.getByText(`Latest: 31 s · ${start}`)).toBeTruthy();
  expect(screen.queryByText(/Milestone reached|within 1–4/)).toBeNull();
  expect(await screen.findByText('68.00 kg · 1 weigh-in')).toBeTruthy();
  expect(screen.getByText(/Cached weigh-ins only/)).toBeTruthy();
  expect(screen.getByText(/Reconnect to view measurements/)).toBeTruthy();
  expect(api.getActivity).not.toHaveBeenCalled();
  expect(api.getDailyLogs).not.toHaveBeenCalled();
  expect(api.getMeasurements).not.toHaveBeenCalled();
});

it('keeps health reads independent and never substitutes cached personal data for rejected reads', async () => {
  await db.cachedDailyLogs.put({ date: start, weightKg: 68, updatedAt: today });
  vi.mocked(api.getDailyLogs).mockRejectedValueOnce(new ApiError('private detail', 403));
  vi.mocked(api.getActivity).mockRejectedValueOnce(new ApiError('private detail', 403));
  showReport();
  expect(await screen.findByText(`84 cm · ${today} (-1.0 cm)`)).toBeTruthy();
  fireEvent.click(await screen.findByText('Weight unavailable · Retry'));
  expect(await screen.findByText('72.00 kg · 1 weigh-in')).toBeTruthy();
  fireEvent.click(await screen.findByText('Workout history unavailable · Retry'));
  expect(await screen.findByText('Milestone reached: 30 s')).toBeTruthy();
  expect(screen.queryByText(/68\.00|private detail/)).toBeNull();
});

it('shows dated comparisons, sample counts and full-week targets even if measurements need retry', async () => {
  const press = workout.sets[1]!;
  vi.mocked(api.getActivity).mockResolvedValue({
    sessions: [
      workout,
      {
        ...workout,
        _id: 'second',
        date: today,
        sets: [
          { ...hold, seconds: 34 },
          { ...press, reps: 12 },
        ],
      },
    ],
    nextCursor: null,
    muscles: { 'incline-db-press': 'chest' },
    targets: { chest: { min: 1, max: 4 } },
  });
  vi.mocked(api.getDailyLogs).mockResolvedValue([
    { date: start, weightKg: 71 },
    { date: '2027-01-06', weightKg: 72 },
    { date: today, weightKg: 70 },
  ]);
  vi.mocked(api.getMeasurements).mockRejectedValueOnce(new ApiError('private detail', 500));
  showReport();
  fireEvent.click(await screen.findByText('Strength'));
  expect(screen.getByText(`First: 9 reps · ${start}`)).toBeTruthy();
  expect(screen.getByText(`Latest: 12 reps · ${today}`)).toBeTruthy();
  fireEvent.click(screen.getByText('Skills'));
  expect(screen.getByText(`Best: 34 s · ${today}`)).toBeTruthy();
  expect(screen.getByText('2 practice sessions')).toBeTruthy();
  fireEvent.click(screen.getByText('Training balance'));
  expect(screen.getAllByText(/1 of 1 targets met/)).toHaveLength(1);
  expect(screen.getByText(/within 1–4/)).toBeTruthy();
  fireEvent.click(screen.getByText('Weight and measurements'));
  expect(await screen.findByText('71.50 kg · 2 weigh-ins')).toBeTruthy();
  expect(screen.getByText('70.00 kg · 1 weigh-in')).toBeTruthy();
  fireEvent.click(await screen.findByText('Measurements unavailable · Retry'));
  expect(await screen.findByText(`84 cm · ${today} (-1.0 cm)`)).toBeTruthy();
});

it('does not read a future block', () => {
  showReport('2027-01-03');
  expect(screen.getByText(`Starts ${start}`)).toBeTruthy();
  expect(api.getActivity).not.toHaveBeenCalled();
  expect(api.getDailyLogs).not.toHaveBeenCalled();
  expect(api.getMeasurements).not.toHaveBeenCalled();
});
