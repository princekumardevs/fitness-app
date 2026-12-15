import { getTodayDateIST, getWeekRange, shiftDateIST } from './date.js';
import { computeWeightTrend } from './weightMath.js';
import {
  computeAdaptiveMaintenance,
  computeWeeklyRows,
  type DailyLogEntry,
} from './weeklyStats.js';

export interface MacroSettings {
  proteinPerKg?: number;
  fatPerKg?: number;
}

export function computeMacroTargets(kcal: number, kg: number, settings: MacroSettings = {}) {
  const { proteinPerKg = 2, fatPerKg = 0.8 } = settings;
  if (![kcal, kg, proteinPerKg, fatPerKg].every((n) => Number.isFinite(n) && n > 0)) {
    throw new RangeError('Macro inputs must be positive and finite');
  }
  const proteinG = Math.round(kg * proteinPerKg);
  const fatG = Math.round(kg * fatPerKg);
  const remaining = kcal - 4 * proteinG - 9 * fatG;
  return {
    proteinG,
    fatG,
    carbsG: remaining < 0 ? null : Math.round(remaining / 4),
    infeasible: remaining < 0,
    lowCarbs: remaining < 12 * kg,
  };
}

export interface LeanBulkStrategy {
  kind: 'lean_bulk';
  targetPct: number;
  minPct: number;
  maxPct: number;
}

export const defaultLeanBulk: Readonly<LeanBulkStrategy> = Object.freeze({
  kind: 'lean_bulk',
  targetPct: 0.25,
  minPct: 0.15,
  maxPct: 0.4,
});

export interface NutritionInput {
  now: Date;
  days: readonly (DailyLogEntry & { caloriesComplete?: boolean })[];
  acceptedKcal: number;
  bounds: { minKcal: number; maxKcal: number };
  lastAdjustmentAt?: Date;
  sync: 'clear' | 'pending' | 'failed';
  /** Caller-owned revision of all decision inputs, including accepted target and settings. */
  revision: string;
  reviewing?: { dateIST: string; revision: string };
  strategy?: LeanBulkStrategy;
  macros?: MacroSettings;
}

function bulkStep(rate: number, strategy: LeanBulkStrategy) {
  if (rate < 0) return 150;
  if (rate < strategy.minPct) return 100;
  if (rate <= strategy.maxPct) return 0;
  return rate <= 0.75 ? -100 : -150;
}

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  return (
    (sorted[Math.floor((sorted.length - 1) / 2)]! + sorted[Math.floor(sorted.length / 2)]!) / 2
  );
}

function mean(values: number[]) {
  return values.reduce((sum, x) => sum + x, 0) / values.length;
}

function normalize(days: Array<NutritionInput['days'][number]>) {
  const trend = computeWeightTrend(days);
  return days.map((d, i) => ({
    date: d.date,
    weightKg: trend[i]!.weightKg,
    calories:
      d.caloriesComplete === true &&
      typeof d.calories === 'number' &&
      d.calories >= 0 &&
      d.calories <= 20000
        ? d.calories
        : null,
  }));
}

function summarize(
  start: string,
  days: ReturnType<typeof normalize>,
  previousMedian?: number | null,
) {
  const end = shiftDateIST(start, 6);
  const entries = days.filter((d) => d.date >= start && d.date <= end);
  // Keep the v2 plausibility filter, but avoid rounding means before classification.
  const weights = entries.map((p) => p.weightKg).filter((w): w is number => w !== null);
  const calories = entries.map((p) => p.calories).filter((c): c is number => c !== null);
  const medianKg = weights.length >= 4 ? median(weights) : null;
  const referenceKg = previousMedian ?? medianKg;
  const review = entries.flatMap(({ date, weightKg }) =>
    referenceKg !== null && weightKg !== null && Math.abs(percent(referenceKg, weightKg)) > 3
      ? [{ date, weightKg, referenceKg }]
      : [],
  );
  return {
    start,
    end,
    weightDays: weights.length,
    calorieDays: calories.length,
    meanKg: weights.length ? mean(weights) : null,
    medianKg,
    meanKcal: calories.length ? mean(calories) : null,
    review,
  };
}

type BlockReason =
  | 'invalid_bounds'
  | 'outside_bounds'
  | 'stale'
  | 'sync_unresolved'
  | 'cooldown'
  | 'invalid_date'
  | 'duplicate_date'
  | 'insufficient_weights'
  | 'insufficient_calories'
  | 'off_target'
  | 'outlier'
  | 'conflicting_trends'
  | 'infeasible_macros';

function percent(previous: number, current: number) {
  // Remove floating point noise at inclusive boundaries.
  return Number((((current - previous) * 100) / previous).toFixed(9));
}

export function evaluateNutrition(input: NutritionInput) {
  const {
    now,
    days,
    acceptedKcal,
    lastAdjustmentAt,
    revision,
    reviewing,
    strategy = defaultLeanBulk,
  } = input;
  if (
    !Number.isSafeInteger(acceptedKcal) ||
    acceptedKcal <= 0 ||
    !revision ||
    strategy.kind !== 'lean_bulk' ||
    !(
      0 <= strategy.minPct &&
      strategy.minPct <= strategy.targetPct &&
      strategy.targetPct <= strategy.maxPct &&
      strategy.maxPct <= 0.75
    )
  ) {
    throw new RangeError('Invalid nutrition target, strategy or revision');
  }
  const dateIST = getTodayDateIST(now);
  const snapshot = { dateIST, revision };
  const weeks: ReturnType<typeof summarize>[] = [];
  const rates: { meanPct: number; medianPct: number }[] = [];
  const { bounds } = input;
  const evidence = { weeks, rates, strategy, acceptedKcal, bounds, snapshot };
  function hold(reason: BlockReason) {
    return {
      action: 'hold',
      reason,
      confidence: 'insufficient',
      evidence,
      deltaKcal: 0,
      proposedKcal: null,
      macros: null,
      approximateMaintenanceKcal: null,
    } as const;
  }
  if (reviewing && (reviewing.dateIST !== dateIST || reviewing.revision !== revision))
    return hold('stale');
  if (input.sync !== 'clear') return hold('sync_unresolved');
  if (
    !bounds ||
    !Number.isSafeInteger(bounds.minKcal) ||
    !Number.isSafeInteger(bounds.maxKcal) ||
    bounds.minKcal <= 0 ||
    bounds.minKcal >= bounds.maxKcal
  )
    return hold('invalid_bounds');
  const outside = (value: number) => value < bounds.minKcal || value > bounds.maxKcal;
  if (outside(acceptedKcal)) return hold('outside_bounds');

  const count = lastAdjustmentAt ? 2 : 3;
  const exclusiveEnd = lastAdjustmentAt ? dateIST : getWeekRange(dateIST, now).weekStart;
  const start = shiftDateIST(exclusiveEnd, -7 * count);
  if (lastAdjustmentAt && start <= getTodayDateIST(lastAdjustmentAt)) return hold('cooldown');

  const window = days
    .filter((d) => d.date >= start && d.date < exclusiveEnd)
    .sort((a, b) => a.date.localeCompare(b.date));
  if (window.some((d) => !/^\d{4}-\d{2}-\d{2}$/.test(d.date) || shiftDateIST(d.date, 0) !== d.date))
    return hold('invalid_date');
  if (new Set(window.map((d) => d.date)).size !== window.length) return hold('duplicate_date');
  const observations = normalize(window);
  for (let i = 0; i < count; i++)
    weeks.push(summarize(shiftDateIST(start, i * 7), observations, weeks.at(-1)?.medianKg));
  if (weeks.some((w) => w.review.length)) return hold('outlier');
  if (weeks.some((w) => w.weightDays < 4)) return hold('insufficient_weights');
  if (weeks.some((w) => w.calorieDays < 5)) return hold('insufficient_calories');
  if (weeks.some((w) => Math.abs(w.meanKcal! - acceptedKcal) > acceptedKcal * 0.1))
    return hold('off_target');

  for (let i = 1; i < count; i++) {
    const prev = weeks[i - 1]!,
      curr = weeks[i]!;
    rates.push({
      meanPct: percent(prev.meanKg!, curr.meanKg!),
      medianPct: percent(prev.medianKg!, curr.medianKg!),
    });
  }
  const steps = rates.flatMap((r) => [
    bulkStep(r.meanPct, strategy),
    bulkStep(r.medianPct, strategy),
  ]);
  if (steps.some((step) => Math.sign(step) !== Math.sign(steps[0]!)))
    return hold('conflicting_trends');
  const deltaKcal = steps.reduce((a, b) => (Math.abs(a) <= Math.abs(b) ? a : b));
  const proposedKcal = acceptedKcal + deltaKcal;
  if (outside(proposedKcal)) return hold('outside_bounds');
  const macros = computeMacroTargets(proposedKcal, weeks[count - 1]!.meanKg!, input.macros);
  if (macros.infeasible) return hold('infeasible_macros');

  // v2 maintenance requires three aligned calendar weeks. Never size a step from it.
  const maintenance = lastAdjustmentAt
    ? null
    : computeAdaptiveMaintenance(computeWeeklyRows(observations, dateIST));
  return {
    action: deltaKcal > 0 ? 'increase' : deltaKcal < 0 ? 'decrease' : 'maintain',
    reason: deltaKcal > 0 ? 'below_range' : deltaKcal < 0 ? 'above_range' : 'within_range',
    confidence: lastAdjustmentAt ? 'moderate' : 'high',
    evidence,
    deltaKcal,
    proposedKcal,
    macros,
    approximateMaintenanceKcal: maintenance?.maintenanceKcal ?? null,
  } as const;
}

export interface LeanBulkConfig {
  acceptedKcal: number;
  bounds: { minKcal: number; maxKcal: number };
  strategy: LeanBulkStrategy;
  macros: Required<MacroSettings>;
}

export interface NutritionGoal {
  version: 1;
  revision: number;
  enabled: boolean;
  config: LeanBulkConfig | null;
  // After reconfiguration only full calibration weeks following this IST day qualify.
  resetDate?: string;
  effectiveDate?: string;
  lastAdjustmentAt?: string;
}

export type NutritionResult = ReturnType<typeof evaluateNutrition>;
export interface NutritionReview {
  goalRevision: number;
  result: NutritionResult;
  days: NutritionInput['days'];
  dismissed: boolean;
  from: string;
  to: string;
}
export interface NutritionChoice {
  revision: string;
  proposedKcal: number;
  outcome: 'accepted' | 'dismissed';
  confirmed: true;
}
export interface NutritionDecision extends Pick<NutritionChoice, 'revision' | 'proposedKcal'> {
  version: 1;
  algorithm: string;
  previousKcal: number;
  decidedAt: string;
  outcome: NutritionChoice['outcome'] | 'manual';
  reason: NutritionResult['reason'] | 'manual';
  previousSince?: string;
  previousProteinPerKg?: number;
}

export interface WeeklyContext {
  start: string;
  end: string;
  training: { completed: number; planned: number; excused: number } | null;
  sleep: { days: number; mean: number | null };
  steps: { days: number; mean: number | null };
  measurements: { site: string; cm: number; days: number }[];
  strength: {
    exercise: string;
    unit: string;
    load: number;
    before: number;
    after: number;
    priorSessions: number;
    sessions: number;
  }[];
}
