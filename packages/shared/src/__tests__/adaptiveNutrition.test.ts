import { describe, expect, it } from 'vitest';
import {
  computeMacroTargets,
  evaluateNutrition,
  type NutritionInput,
} from '../adaptiveNutrition.js';
import { shiftDateIST } from '../date.js';

function sample(weights = [100, 100, 100], kcal = 2500) {
  const days: NutritionInput['days'][number][] = weights.flatMap((weightKg, w) =>
    Array.from({ length: 7 }, (_, i) => ({
      date: shiftDateIST('2026-12-21', 7 * w + i),
      weightKg,
      calories: kcal,
      caloriesComplete: true,
    })),
  );
  return {
    now: new Date('2027-01-10T18:30:00Z'),
    days,
    acceptedKcal: kcal,
    bounds: { minKcal: 800, maxKcal: 3500 },
    sync: 'clear' as const,
    revision: 'v1',
  };
}

describe('percentage gain policy', () => {
  it.each([
    [-0.01, 150],
    [0, 100],
    [0.14999, 100],
    [0.15, 0],
    [0.25, 0],
    [0.4, 0],
    [0.40001, -100],
    [0.75, -100],
    [0.75001, -150],
  ])('classifies %s percent as %s kcal', (pct, delta) => {
    const factor = 1 + pct / 100;
    const result = evaluateNutrition(sample([60, 60 * factor, 60 * factor * factor]));
    expect(result).toMatchObject({
      deltaKcal: delta,
      proposedKcal: 2500 + delta,
      confidence: 'high',
      action: delta === 0 ? 'maintain' : delta > 0 ? 'increase' : 'decrease',
    });
    expect(result.evidence.rates[1]?.meanPct).toBe(pct);
  });

  it.each([
    [[100, 99, 99.1], 100],
    [[100, 101, 101.5], -100],
    [[100, 100.5, 101.5], -100],
  ] as const)('uses smaller agreeing step for %j', (weights, delta) => {
    expect(evaluateNutrition(sample([...weights])).deltaKcal).toBe(delta);
  });
  it('uses custom percentage boundaries', () => {
    expect(
      evaluateNutrition({
        ...sample([100, 100.1, 100.2]),
        strategy: { kind: 'lean_bulk', minPct: 0.05, targetPct: 0.1, maxPct: 0.15 },
      }).action,
    ).toBe('maintain');
  });
  it('holds on reversals, partial agreement or a single influential reading', () => {
    for (const weights of [
      [100, 99, 101],
      [100, 100, 100.25],
    ]) {
      expect(evaluateNutrition(sample(weights)).reason).toBe('conflicting_trends');
    }
    const input = sample();
    input.days[20]!.weightKg = 102;
    expect(evaluateNutrition(input).reason).toBe('conflicting_trends');
    input.days[20]!.weightKg = 104;
    expect(evaluateNutrition(input).reason).toBe('outlier');
  });
});

describe('evidence gates', () => {
  it('flags a whole shifted week against recent evidence and retains every reading', () => {
    const input = sample([100, 100, 104]);
    const result = evaluateNutrition(input);
    expect(result).toMatchObject({ reason: 'outlier', proposedKcal: null });
    const week = result.evidence.weeks[2]!;
    expect(week).toMatchObject({ weightDays: 7, meanKg: 104 });
    expect(week.review).toEqual(
      input.days.slice(14).map(({ date }) => ({ date, weightKg: 104, referenceKg: 100 })),
    );
    expect(evaluateNutrition(sample([100, 103, 103])).reason).toBe('conflicting_trends');
    const sparse = sample();
    sparse.days.splice(0, 4);
    sparse.days[0]!.weightKg = 120;
    expect(evaluateNutrition(sparse).reason).toBe('insufficient_weights');
  });
  it('blocks invalid bounds and out-of-bounds targets without clipping', () => {
    for (const [minKcal, maxKcal] of [
      [0, 3000],
      [2200, 2200],
      [2600, 2400],
      [2000, NaN],
    ] as const)
      expect(evaluateNutrition({ ...sample(), bounds: { minKcal, maxKcal } }).reason).toBe(
        'invalid_bounds',
      );
    const bounds = { minKcal: 2351, maxKcal: 2649 };
    for (const input of [sample([100, 99, 98]), sample([100, 101, 102]), sample(undefined, 2700)])
      expect(evaluateNutrition({ ...input, bounds })).toMatchObject({
        reason: 'outside_bounds',
        proposedKcal: null,
        deltaKcal: 0,
      });
  });
  it('permits inclusive endpoints and caps both directions at 150', () => {
    const bounds = { minKcal: 2350, maxKcal: 2650 };
    expect(evaluateNutrition({ ...sample([100, 98, 96]), bounds }).deltaKcal).toBe(150);
    expect(evaluateNutrition({ ...sample([100, 102, 104]), bounds }).deltaKcal).toBe(-150);
  });
  it('requires consecutive completed IST weeks across the year boundary', () => {
    const input = sample();
    const before = new Date(input.now.getTime() - 1);
    expect(evaluateNutrition({ ...input, now: before }).reason).toBe('insufficient_weights');
    input.days.push({ date: '2027-01-11', weightKg: 200, calories: 1, caloriesComplete: true });
    const result = evaluateNutrition(input);
    expect(result.evidence.snapshot.dateIST).toBe('2027-01-11');
    expect(result.approximateMaintenanceKcal).toBe(2500);
    expect(evaluateNutrition({ ...input, days: [...input.days].reverse() })).toEqual(result);
    input.days.splice(
      7,
      7,
      ...input.days.slice(0, 7).map((d) => ({ ...d, date: shiftDateIST(d.date, -7) })),
    );
    expect(evaluateNutrition(input).reason).toBe('insufficient_weights');
  });
  it('requires four plausible weights and five explicitly complete calorie days independently', () => {
    const input = sample();
    input.days[0]!.caloriesComplete = false;
    input.days[0]!.calories = 1;
    delete input.days[1]!.caloriesComplete;
    input.days[1]!.calories = 0;
    for (const i of [2, 3, 4]) input.days[i]!.weightKg = null;
    const result = evaluateNutrition(input);
    expect(result.evidence.weeks[0]).toMatchObject({
      meanKcal: 2500,
      calorieDays: 5,
      weightDays: 4,
    });
    expect(result.approximateMaintenanceKcal).toBe(2500);
    input.days[5]!.weightKg = 301;
    expect(evaluateNutrition(input).reason).toBe('insufficient_weights');
    input.days[5]!.weightKg = 100;
    for (const missing of [null, undefined, NaN, -1, 20001]) {
      input.days[2]!.calories = missing;
      expect(evaluateNutrition(input).reason).toBe('insufficient_calories');
    }
  });
  it.each([2249, 2250, 2750, 2751])('checks weekly adherence at %s kcal', (kcal) => {
    const input = sample();
    for (const d of input.days.slice(0, 7)) d.calories = kcal;
    expect(evaluateNutrition(input).reason).toBe(
      Math.abs(kcal - 2500) > 250 ? 'off_target' : 'below_range',
    );
  });
  it('rejects duplicate dates and invalid calendar days', () => {
    const input = sample();
    input.days.push(input.days[0]!);
    expect(evaluateNutrition(input).reason).toBe('duplicate_date');
    input.days.pop();
    input.days.push({ date: '2026-12-32' });
    expect(evaluateNutrition(input).reason).toBe('invalid_date');
  });
  it('ignores context and blocks stale reviews and unsynced observations', () => {
    const input = sample();
    const original = evaluateNutrition(input);
    const reviewing = original.evidence.snapshot;
    expect(
      evaluateNutrition({
        ...input,
        days: input.days.map((d) => ({ ...d, steps: 200, sleepHours: 4, proteinG: 0 })),
      }),
    ).toEqual(original);
    for (const sync of ['pending', 'failed'] as const)
      expect(evaluateNutrition({ ...input, sync })).toMatchObject({
        action: 'hold',
        reason: 'sync_unresolved',
        proposedKcal: null,
      });
    expect(evaluateNutrition({ ...input, reviewing, revision: 'v2' }).reason).toBe('stale');
    expect(
      evaluateNutrition({ ...input, reviewing, now: new Date('2027-01-12T00:00Z') }).reason,
    ).toBe('stale');
  });
  it('excludes acceptance day and requires two fresh qualifying blocks even midweek', () => {
    const input = {
      ...sample([90, 100, 100, 100]),
      lastAdjustmentAt: new Date('2026-12-30T18:29:59Z'),
      now: new Date('2027-01-13T18:30:00Z'),
    };
    expect(evaluateNutrition({ ...input, now: new Date(input.now.getTime() - 1) }).reason).toBe(
      'cooldown',
    );
    const result = evaluateNutrition(input);
    expect(result).toMatchObject({
      confidence: 'moderate',
      deltaKcal: 100,
      approximateMaintenanceKcal: null,
    });
    expect(result.evidence.weeks.map((w) => w.start)).toEqual(['2026-12-31', '2027-01-07']);
    for (const day of input.days.slice(10, 13)) day.caloriesComplete = false;
    expect(evaluateNutrition(input).reason).toBe('insufficient_calories');
  });
});

describe('macro budget', () => {
  it('rounds protein and fat first and uses remaining energy for carbs', () => {
    expect(computeMacroTargets(2502, 60.25)).toEqual({
      proteinG: 121,
      fatG: 48,
      carbsG: 397,
      lowCarbs: false,
      infeasible: false,
    });
    expect(computeMacroTargets(1600, 80, { proteinPerKg: 1.5, fatPerKg: 1 })).toMatchObject({
      proteinG: 120,
      fatG: 80,
      carbsG: 100,
      lowCarbs: true,
    });
    expect(computeMacroTargets(1632, 60).lowCarbs).toBe(false);
    expect(computeMacroTargets(1631, 60).lowCarbs).toBe(true);
  });
  it('cannot propose an infeasible budget or use invalid settings', () => {
    expect(computeMacroTargets(500, 60)).toMatchObject({ infeasible: true, carbsG: null });
    expect(evaluateNutrition(sample(undefined, 1000)).reason).toBe('infeasible_macros');
    expect(() => computeMacroTargets(2000, 60, { fatPerKg: NaN })).toThrow(RangeError);
    expect(() => evaluateNutrition({ ...sample(), acceptedKcal: 0 })).toThrow(RangeError);
  });
});
