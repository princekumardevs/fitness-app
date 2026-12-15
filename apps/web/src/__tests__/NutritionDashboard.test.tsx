import 'fake-indexeddb/auto';
import { it, expect, vi, afterEach } from 'vitest';
import { fireEvent, render, screen, cleanup } from '@testing-library/react';
import { QueryClientProvider, QueryClient } from '@tanstack/react-query';
import {
  defaultLeanBulk,
  shiftDateIST,
  type NutritionGoal,
  type NutritionDecision,
} from '@fitness-app/shared';
import { dashboardData, NutritionDashboard } from '../components/NutritionDashboard.tsx';
import { db } from '../db/index.ts';

vi.mock('../components/WeightChart.tsx', () => ({ WeightChart: () => <div>Weight timeline</div> }));
const today = '2026-12-14';
const goal: NutritionGoal = {
  enabled: true,
  effectiveDate: '2026-12-07',
  revision: 2,
  version: 1,
  config: {
    acceptedKcal: 2600,
    macros: { proteinPerKg: 2, fatPerKg: 0.8 },
    strategy: defaultLeanBulk,
    bounds: { minKcal: 2000, maxKcal: 3000 },
  },
};
const logs = Array.from({ length: 15 }, (_, i) => ({
  date: shiftDateIST(today, i - 14),
  weightKg: i < 7 ? 60 : 61,
  calories: i < 7 ? 2500 : 2600,
  confirmedCalories: i < 7 ? 2500 : 2600,
  caloriesComplete: true,
  proteinG: i < 7 ? 120 : 122,
}));
const decision: NutritionDecision = {
  outcome: 'accepted',
  previousSince: '2026-11-01',
  previousProteinPerKg: 2,
  decidedAt: '2026-12-06T19:00:00Z',
  previousKcal: 2500,
  proposedKcal: 2600,
  version: 1,
  revision: 'test',
  algorithm: 'lean-bulk-v1',
  reason: 'below_range',
};
afterEach(async () => {
  cleanup();
  await db.cachedDailyLogs.clear();
});
it('places accepted changes on IST dates and compounds the configured range from the first trend', () => {
  const data = dashboardData(goal, today, logs, [
    decision,
    { ...decision, outcome: 'dismissed', revision: 'other' },
  ]);
  expect(data.adjustments).toEqual([{ date: '2026-12-07', kcal: 2600 }]);
  expect(data.band).toHaveLength(43);
  expect(data.band[30]?.bandLow).toBeNull();
  expect(data.band[31]?.bandLow).toBe(60);
  expect(data.band[38]).toMatchObject({ bandLow: 60.09, bandHigh: 60.24 });
  expect(data.macros).toMatchObject({ proteinG: 122, fatG: 49 });
  expect(data.weeks[1]).toMatchObject({
    change: '+1.00 kg · +1.67%',
    compared: 6,
    calorieRatio: 100,
    proteinRatio: 100,
    cooling: true,
  });
  expect(data.weeks[2]).toMatchObject({ calorieRatio: 100, cooling: false });
});
it('never extrapolates a current goal backwards and separates manual edits from cooldown', () => {
  const legacy = dashboardData({ ...goal, effectiveDate: undefined }, today, logs, []);
  expect(legacy.weeks[1]).toMatchObject({ calorieRatio: null, proteinRatio: null });
  const partial = dashboardData({ ...goal, effectiveDate: '2026-12-10' }, today, logs, []);
  expect(partial.weeks[1]).toMatchObject({ calorieRatio: null, proteinRatio: null });
  const manual = dashboardData(goal, today, logs, [
    { ...decision, outcome: 'manual', reason: 'manual', previousSince: undefined },
  ]);
  expect(manual.weeks[2]?.calorieRatio).toBeNull();
  expect(manual.weeks[1]).toMatchObject({ calorieRatio: 100, compared: 6, cooling: false });
});
it('compares each side of a midweek manual adjustment against its own saved target', () => {
  const manual = {
    ...decision,
    outcome: 'manual',
    reason: 'manual',
    decidedAt: '2026-12-09T19:00:00Z',
  } as const;
  const days = logs.map((d) => {
    const calories = d.date < '2026-12-10' ? 2500 : d.date === '2026-12-10' ? 0 : 2600;
    return { ...d, calories, confirmedCalories: calories };
  });
  const current = { ...goal, effectiveDate: '2026-12-10', resetDate: '2026-12-10' };
  const { weeks } = dashboardData(current, today, days, [manual]);
  expect(weeks[1]).toMatchObject({ complete: 7, compared: 6, calorieRatio: 100, cooling: false });
  const unknown = dashboardData(current, today, days, [{ ...manual, previousSince: undefined }]);
  expect(unknown.weeks[1]).toMatchObject({ calorieRatio: null, proteinRatio: null });
});
it('preserves gaps and excludes partial, mismatched and absent data', () => {
  expect(dashboardData(goal, today, logs.slice(7, 12), []).trend).toBe(61);
  const rows = logs.slice(7, 11).map((d, i) => ({
    ...d,
    caloriesComplete: i !== 0,
    confirmedCalories: i === 1 ? 2300 : 2600,
    proteinG: undefined,
  }));
  const data = dashboardData(goal, today, rows, []);
  expect(data.weeks[1]).toMatchObject({
    state: 'Insufficient data',
    weights: 4,
    complete: 2,
    protein: 0,
    proteinRatio: null,
    change: null,
  });
  expect(data.weeks[2]?.calorieRatio).toBeNull();
  expect(data.trend).toBeNull();
  expect(data.macros).toBeNull();
  expect(dashboardData(goal, today, logs.slice(7, 12), undefined).weeks[1]).toMatchObject({
    state: 'Incomplete',
    calorieRatio: null,
  });
});
it('shows a read-only partial local snapshot when offline', async () => {
  await db.cachedDailyLogs.put({ ...logs[10]!, updatedAt: '2026-12-12T00:00:00Z' });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NutritionDashboard goal={goal} today={today} stale />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByText(/Trajectory/));
  expect(await screen.findByText(/Stale snapshot/)).toBeTruthy();
  expect(screen.getByText(/Weights 1\/7/)).toBeTruthy();
  expect(screen.getByText(/Macro targets unavailable/)).toBeTruthy();
  expect(screen.queryByText(/Confirm target/)).toBeNull();
});
