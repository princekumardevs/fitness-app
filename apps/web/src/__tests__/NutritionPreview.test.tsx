import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, cleanup } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { evaluateNutrition, type NutritionGoal, shiftDateIST } from '@fitness-app/shared';
import { db } from '../db/index.ts';
import { apiClient } from '../api/client.ts';
import { NutritionPreview } from '../components/NutritionPreview.tsx';

vi.mock('../api/client.ts', () => ({
  apiClient: {
    getNutritionReview: vi.fn(),
    decideNutrition: vi.fn(),
    getNutritionDecisions: vi.fn(),
    getDailyLogs: vi.fn(),
    getNutritionGoal: vi.fn(),
    saveNutritionGoal: vi.fn(),
  },
}));
const decide = vi.mocked(apiClient.decideNutrition);
const getReview = vi.mocked(apiClient.getNutritionReview);
let goal: NutritionGoal;
const getGoal = vi.mocked(apiClient.getNutritionGoal);
const saveGoal = vi.mocked(apiClient.saveNutritionGoal);
const read = vi.mocked(apiClient.getDailyLogs);

function history(weights = [60, 60, 60]) {
  return weights.flatMap((weightKg, i) =>
    Array.from({ length: 7 }, (_, j) => ({
      date: shiftDateIST('2026-12-21', i * 7 + j),
      weightKg,
      calories: 2500,
    })),
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2027-01-11T05:00:00Z'));
  getGoal.mockResolvedValue({ enabled: false, revision: 0, version: 1, config: null });
  saveGoal.mockImplementation(
    async ({ version, revision, enabled, config }) =>
      (goal = {
        version,
        revision: revision + 1,
        enabled,
        config,
      }),
  );
  getReview.mockImplementation(async () => {
    const from = '2026-12-21',
      to = '2027-01-10';
    const days = (await read(from, to)).map((d) => ({
      ...d,
      caloriesComplete:
        d.calories != null && d.caloriesComplete === true && d.confirmedCalories === d.calories,
    }));
    const result = evaluateNutrition({
      ...goal.config!,
      days,
      now: new Date(),
      sync: 'clear',
      revision: 'server-revision',
    });
    return { result, days, goalRevision: goal.revision, from, to, dismissed: false };
  });
  vi.mocked(apiClient.getNutritionDecisions).mockResolvedValue([]);
  read.mockResolvedValue(history());
});
afterEach(async () => {
  cleanup();
  vi.useRealTimers();
  read.mockReset();
  decide.mockReset();
  getReview.mockReset();
  getGoal.mockReset();
  saveGoal.mockReset();
  await db.syncQueue.clear();
});

function edit(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}
async function open(client = new QueryClient()) {
  render(
    <QueryClientProvider client={client}>
      <NutritionPreview />
    </QueryClientProvider>,
  );
  expect(read).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Lean bulk'));
  await screen.findByLabelText('Current kcal/day');
  edit('Current kcal/day', '2500');
  edit('Minimum kcal', '1900');
  edit('Maximum kcal', '3000');
}
function calculate() {
  fireEvent.click(screen.getByRole('button', { name: 'Confirm target and enable' }));
}
async function confirm(client: QueryClient, days = history()) {
  read.mockResolvedValue(
    days.map((d) => ({ ...d, caloriesComplete: true, confirmedCalories: d.calories })),
  );
  await client.invalidateQueries({ queryKey: ['insights'] });
  await screen.findByText('Days logged · IST');
}

describe('saved Daily preview', () => {
  it('uses only explicit bound confirmations and reloads settings on reopen', async () => {
    const days = history().filter((_, i) => i % 7 < 5);
    const partial = { date: '2027-01-02', calories: 200, caloriesComplete: false };
    read.mockResolvedValue([
      ...days,
      { date: '2026-12-26' },
      { date: '2026-12-27', calories: 0 },
      partial,
    ]);
    const client = new QueryClient();
    await open(client);
    edit('Protein g/kg', '1.8');
    calculate();
    expect(await screen.findByText(/Insufficient data. Confirm/)).toBeTruthy();
    expect(read).toHaveBeenCalledWith('2026-12-21', '2027-01-10');
    expect(screen.getAllByText(/0\/7 confirmed days/)).toHaveLength(3);
    expect(screen.getByText(/Confirm full days/)).toBeTruthy();
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(saveGoal).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: true, confirmTarget: true, revision: 0 }),
    );
    await confirm(client, days);
    expect(screen.getAllByText(/5\/7 confirmed days/)).toHaveLength(3);
    expect(screen.getByText('+100 kcal/day')).toBeTruthy();
    expect(screen.getByText('60.00 kg')).toBeTruthy();
    expect(screen.getByText('≈ 2500 kcal')).toBeTruthy();
    expect(screen.getByText('2600 kcal')).toBeTruthy();
    expect(screen.getByText(/Protein 108 g · Fat 48 g/)).toBeTruthy();
    expect(screen.queryByText('Confirm target change')).toBeNull();
    expect(screen.getByText('Dismiss')).toBeTruthy();
    expect(decide).not.toHaveBeenCalled();
    getGoal.mockResolvedValue(await saveGoal.mock.results[0]!.value);
    fireEvent.click(screen.getByText('Lean bulk'));
    fireEvent.click(screen.getByText('Lean bulk'));
    expect(await screen.findByText('+100 kcal/day')).toBeTruthy();
    fireEvent.click(screen.getByText('Edit goal'));
    expect((screen.getByLabelText('Current kcal/day') as HTMLInputElement).value).toBe('2500');
    expect(await db.syncQueue.count()).toBe(0);
  });
  it('requires new confirmation when a daily record changes after sync', async () => {
    const client = new QueryClient();
    await open(client);
    calculate();
    await screen.findByText(/Insufficient data. Confirm/);
    await confirm(client);
    expect(screen.getByText('+100 kcal/day')).toBeTruthy();
    const changed = history().filter((_, i) => i % 7 < 5);
    changed[0]!.calories = 2400;
    read.mockResolvedValue(
      changed.map((d) => ({ ...d, caloriesComplete: true, confirmedCalories: 2500 })),
    );
    await client.invalidateQueries({ queryKey: ['insights'] });
    expect(await screen.findByText(/Insufficient data. Confirm/)).toBeTruthy();
    expect(screen.getAllByText(/5\/7 confirmed days/)).toHaveLength(2);
    expect(screen.getByText(/4\/7 confirmed days/)).toBeTruthy();
  });
  it('checks limits and resets calibration before reading history', async () => {
    await open();
    edit('Minimum kcal', '2700');
    calculate();
    expect(screen.getByRole('alert')).toBeTruthy();
    edit('Minimum kcal', '1900');
    saveGoal.mockImplementationOnce(async (change) => ({
      ...change,
      revision: 2,
      resetDate: '2026-12-28',
    }));
    calculate();
    expect(await screen.findByText(/Calibration needs/)).toBeTruthy();
    expect(read).not.toHaveBeenCalled();
  });
  it('uses the configured gain band', async () => {
    read.mockResolvedValue(
      history().map((d) => ({ ...d, caloriesComplete: true, confirmedCalories: d.calories })),
    );
    await open();
    edit('Minimum %', '0');
    calculate();
    await screen.findByText('Days logged · IST');
    expect(screen.getByText('Maintain target')).toBeTruthy();
  });
  it('distinguishes conflicting trends from insufficient data', async () => {
    read.mockResolvedValue(
      history([60, 59.8, 60.2]).map((d) => ({
        ...d,
        caloriesComplete: true,
        confirmedCalories: d.calories,
      })),
    );
    await open();
    calculate();
    await screen.findByText('Days logged · IST');
    expect(screen.getByText(/Conflicting trends/)).toBeTruthy();
    expect(screen.getByText('No recommendation')).toBeTruthy();
  });
  it('shows flagged measurements and their reference', async () => {
    read.mockResolvedValue(history([60, 60, 63]));
    await open();
    calculate();
    expect(await screen.findByText(/Review flagged weights/)).toBeTruthy();
    expect(screen.getByText(/2027-01-10 · 63 kg vs 60.00 kg/)).toBeTruthy();
  });
  it('disables the saved goal without leaving an old recommendation visible', async () => {
    await open();
    calculate();
    await screen.findByText('Days logged · IST');
    fireEvent.click(screen.getByText('Disable'));
    await screen.findByText('Adaptive nutrition off');
    expect(saveGoal).toHaveBeenLastCalledWith(
      expect.objectContaining({ revision: 1, enabled: false }),
    );
    expect(screen.queryByText('Days logged · IST')).toBeNull();
    expect(await db.syncQueue.count()).toBe(0);
  });
  it('requires explicit online confirmation and retries the identical server revision', async () => {
    const client = new QueryClient();
    await open(client);
    calculate();
    await screen.findByText(/Insufficient data. Confirm/);
    await confirm(client);
    fireEvent.click(screen.getByText('Review change'));
    expect(decide).not.toHaveBeenCalled();
    decide.mockRejectedValue(new Error('lost response'));
    fireEvent.click(screen.getByText('Confirm target change'));
    fireEvent.click(await screen.findByText('Retry same decision'));
    await screen.findByText('Retry same decision');
    const expected = {
      revision: 'server-revision',
      proposedKcal: 2600,
      confirmed: true,
      outcome: 'accepted',
    };
    expect(decide.mock.calls).toEqual([[expected], [expected]]);
    expect(await db.syncQueue.count()).toBe(0);
  });

  it('rechecks the queue when an edit arrives during confirmation', async () => {
    const client = new QueryClient();
    await open(client);
    calculate();
    await screen.findByText(/Insufficient data. Confirm/);
    await confirm(client);
    fireEvent.click(screen.getByText('Review change'));
    const button = screen.getByText('Confirm target change');
    const pending = db.syncQueue.add({
      opId: 'late',
      entity: 'daily',
      clientId: 'daily-2027-01-01',
      action: 'upsert',
      status: 'pending',
      updatedAt: '2027-01-01T00:00Z',
      createdAt: 1,
      payload: {},
    });
    await act(async () => {
      fireEvent.click(button);
      await pending;
    });
    await screen.findByText(/Resolve pending/);
    expect(decide).not.toHaveBeenCalled();
  });
  it('shows the recorded dismissal in history and suppresses the same recommendation', async () => {
    const client = new QueryClient();
    await open(client);
    calculate();
    await screen.findByText(/Insufficient data. Confirm/);
    await confirm(client);
    const receipt = {
      version: 1,
      revision: 'server-revision',
      previousKcal: 2500,
      proposedKcal: 2600,
      outcome: 'dismissed',
      decidedAt: new Date().toISOString(),
      algorithm: 'lean-bulk-v1',
      reason: 'below_range',
    } as const;
    decide.mockResolvedValueOnce(receipt);
    getGoal.mockResolvedValue(goal);
    getReview.mockResolvedValue({ ...(await getReview()), dismissed: true });
    vi.mocked(apiClient.getNutritionDecisions).mockResolvedValue([receipt]);
    fireEvent.click(screen.getByText('Dismiss'));
    await screen.findByText(/Dismissed for this evidence/);
    expect(screen.queryByText('Review change')).toBeNull();
    fireEvent.click(screen.getByText('Decision history'));
    expect(await screen.findByText(/Dismissed proposal/)).toBeTruthy();
    expect(decide).toHaveBeenCalledWith({
      outcome: 'dismissed',
      revision: 'server-revision',
      proposedKcal: 2600,
      confirmed: true,
    });
  });
  it('never queues a failed online change', async () => {
    await open();
    saveGoal.mockRejectedValueOnce(new Error('offline'));
    calculate();
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(read).not.toHaveBeenCalled();
    expect(await db.syncQueue.count()).toBe(0);
  });
  it.each(['pending', 'failed'] as const)(
    'holds while a historical daily edit is %s',
    async (status) => {
      await db.syncQueue.add({
        opId: 'fake',
        entity: 'daily',
        clientId: 'daily-2027-01-01',
        action: 'upsert',
        status,
        updatedAt: '2027-01-01T00:00Z',
        createdAt: 1,
        payload: {},
      });
      await open();
      calculate();
      expect(await screen.findByText(/Resolve pending/)).toBeTruthy();
      expect(read).not.toHaveBeenCalled();
      expect(await db.syncQueue.count()).toBe(1);
    },
  );
});
