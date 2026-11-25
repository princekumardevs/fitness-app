import { getTodayDateIST, getWeekRange } from './date.js';
import type { WeightTrendPoint } from './weightMath.js';

// ─── Types ───────────────────────────────────────────────────────────────────

export interface DailyLogEntry {
  date: string; // YYYY-MM-DD
  weightKg?: number | null;
  calories?: number | null;
  proteinG?: number | null;
  steps?: number | null;
  sleepHours?: number | null;
}

/** One row in the weekly summary table. */
export interface WeeklyRow {
  weekStart: string;
  weekEnd: string;
  /** Average body-weight over days that had a weight reading (null if none). */
  weightAvg: number | null;
  /** Average daily calorie intake over days that had a calorie reading (null if none). */
  calAvg: number | null;
  /** Protein (g) ÷ weightAvg (kg); null if either is unavailable. */
  proteinPerKg: number | null;
  /** Average daily steps (null if none logged). */
  stepsAvg: number | null;
  /** Average sleep hours (null if none logged). */
  sleepAvg: number | null;
  /**
   * Quality flag: true when fewer than 3 days in the week have a weight entry.
   * Signals sparse data — displayed as a ⚠️ in the UI.
   */
  qualityFlag: boolean;
  /** Number of days in this week that have at least one entry. */
  daysLogged: number;
  /** Number of days in this week with calorie data logged. */
  calorieDaysLogged?: number;
  /** True when the week includes today (IST) and is still in progress. */
  isPartialWeek?: boolean;
}

/** A WeightTrendPoint extended with lean-bulk corridor bounds. */
export interface TrendBandPoint extends WeightTrendPoint {
  /** Lower edge of the ±0.125 kg lean-bulk corridor (null when MA unavailable). */
  bandLow: number | null;
  /** Upper edge of the ±0.125 kg lean-bulk corridor (null when MA unavailable). */
  bandHigh: number | null;
}

/** One point in the weekly rate history (one per calendar week). */
export interface WeeklyRatePoint {
  weekStart: string;
  /** kg/week rate for that week; null when insufficient data. */
  rate: number | null;
}

/** One point in the linear weight projection. */
export interface ProjectionPoint {
  /** 1-based offset: 1 = next week, 2 = two weeks from now, etc. */
  weekOffset: number;
  projectedKg: number;
  lowKg: number;
  highKg: number;
}

/** Result of the adaptive maintenance-calorie estimate. */
export interface MaintenanceEstimate {
  /**
   * Estimated maintenance calories (kcal/day).
   * Formula: avgCalories − (weeklyRate × 7700 / 7)
   * where 7700 kcal ≈ 1 kg of body-fat.
   */
  maintenanceKcal: number;
  /** Average daily calorie intake used in the calculation. */
  avgCaloriesKcal: number;
  /** Average weekly weight change (kg/wk) used in the calculation. */
  weeklyRateKg: number;
  /** Number of qualifying weeks used. */
  weeksUsed: number;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function avg(values: number[]): number | null {
  if (values.length === 0) return null;
  return Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 100) / 100;
}

// ─── computeWeeklyRows ───────────────────────────────────────────────────────

/**
 * Groups daily-log entries by Mon–Sun calendar week and computes per-week
 * averages for weight, calories, protein/kg, steps, and sleep.
 *
 * Data-quality flag: `qualityFlag = true` when fewer than 3 days in the week
 * have a weight entry — a signal to show a ⚠️ in the UI.
 *
 * Fields are averaged only over days that actually have a value, so a day
 * without calories does not drag the calorie average down.
 */
export function computeWeeklyRows(
  entries: DailyLogEntry[],
  todayStr: string = getTodayDateIST(),
): WeeklyRow[] {
  if (entries.length === 0) return [];

  // Group entries by week (key = weekStart date string)
  const weekMap = new Map<string, { entries: DailyLogEntry[]; weekEnd: string }>();

  for (const entry of entries) {
    const { weekStart, weekEnd } = getWeekRange(entry.date);
    const existing = weekMap.get(weekStart);
    if (existing) {
      existing.entries.push(entry);
    } else {
      weekMap.set(weekStart, { entries: [entry], weekEnd });
    }
  }

  // Build sorted rows
  const sortedKeys = [...weekMap.keys()].sort();

  return sortedKeys.map((weekStart) => {
    const { entries: weekEntries, weekEnd } = weekMap.get(weekStart)!;

    const weights = weekEntries
      .map((e) => e.weightKg)
      .filter((v): v is number => typeof v === 'number' && !isNaN(v));
    const cals = weekEntries
      .map((e) => e.calories)
      .filter((v): v is number => typeof v === 'number' && !isNaN(v));
    const proteins = weekEntries
      .map((e) => e.proteinG)
      .filter((v): v is number => typeof v === 'number' && !isNaN(v));
    const steps = weekEntries
      .map((e) => e.steps)
      .filter((v): v is number => typeof v === 'number' && !isNaN(v));
    const sleeps = weekEntries
      .map((e) => e.sleepHours)
      .filter((v): v is number => typeof v === 'number' && !isNaN(v));

    const weightAvg = avg(weights);
    const calAvg = avg(cals);
    const proteinAvg = avg(proteins);

    const proteinPerKg: number | null =
      proteinAvg !== null && weightAvg !== null && weightAvg > 0
        ? Math.round((proteinAvg / weightAvg) * 100) / 100
        : null;

    const qualityFlag = weights.length < 3;
    const daysLogged = weekEntries.length;
    const calorieDaysLogged = cals.length;
    const isPartialWeek = weekStart <= todayStr && todayStr <= weekEnd;

    return {
      weekStart,
      weekEnd,
      weightAvg,
      calAvg,
      proteinPerKg,
      stepsAvg: avg(steps),
      sleepAvg: avg(sleeps),
      qualityFlag,
      daysLogged,
      calorieDaysLogged,
      isPartialWeek,
    };
  });
}

// ─── computeTrendBand ────────────────────────────────────────────────────────

/**
 * Extends each WeightTrendPoint with a ±0.125 kg lean-bulk corridor around the
 * 7-day moving average.
 *
 * Formula: bandLow = MA − 0.125, bandHigh = MA + 0.125
 *
 * The corridor represents a target rate of 0.25 kg/week ± half a week's worth
 * of gain — wide enough to absorb normal daily fluctuation while keeping the
 * trend on track for a lean bulk.
 *
 * Both values are null when movingAverage is null (insufficient data).
 */
export function computeTrendBand(points: WeightTrendPoint[]): TrendBandPoint[] {
  const HALF_CORRIDOR = 0.125; // ± half of 0.25 kg/wk target

  return points.map((p) => {
    if (p.movingAverage === null) {
      return { ...p, bandLow: null, bandHigh: null };
    }
    return {
      ...p,
      bandLow: Math.round((p.movingAverage - HALF_CORRIDOR) * 1000) / 1000,
      bandHigh: Math.round((p.movingAverage + HALF_CORRIDOR) * 1000) / 1000,
    };
  });
}

// ─── computeWeeklyRateHistory ────────────────────────────────────────────────

/**
 * Samples the weekly-rate from the trend history, returning one point per
 * calendar week (the last available `weeklyRate` value within that week).
 *
 * Useful for a sparkline or mini-table of "how fast am I gaining each week?"
 *
 * Rate is null for weeks where data was insufficient to compute a rate.
 */
export function computeWeeklyRateHistory(points: WeightTrendPoint[]): WeeklyRatePoint[] {
  if (points.length === 0) return [];

  // Map each point to its weekStart, then keep the last rate seen per week
  const weekMap = new Map<string, number | null>();

  for (const p of points) {
    const { weekStart } = getWeekRange(p.date);
    // weeklyRate may be null — that is intentional (insufficient data)
    weekMap.set(weekStart, p.weeklyRate);
  }

  return [...weekMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([weekStart, rate]) => ({ weekStart, rate }));
}

// ─── computeProjection ───────────────────────────────────────────────────────

/**
 * Projects body-weight N weeks forward using the mean of the last 4 weekly
 * rates (or all available rates if fewer than 4).
 *
 * Formula: projectedKg[n] = lastMA + avgRate × n
 *
 * Returns null when:
 *   - lastMA is null (no moving average yet)
 *   - fewer than 2 weekly rate values are available (need at least 2 for a
 *     meaningful average — prevents single-week noise from driving projection)
 *
 * @param lastMA      Most recent 7-day moving average in kg.
 * @param rateHistory Weekly rate history from computeWeeklyRateHistory().
 * @param weeks       How many weeks to project (typically 4 or 8).
 */
export function computeProjection(
  lastMA: number | null,
  rateHistory: WeeklyRatePoint[],
  weeks: number,
): ProjectionPoint[] | null {
  if (lastMA === null) return null;

  // Filter to weeks with an actual rate value (need at least 3 weeks of data)
  const validRates = rateHistory.map((r) => r.rate).filter((r): r is number => r !== null);

  if (validRates.length < 3) return null;

  // Use up to the last 4 rates
  const recentRates = validRates.slice(-4);
  const avgRate = recentRates.reduce((a, b) => a + b, 0) / recentRates.length;
  const minRate = Math.min(...recentRates);
  const maxRate = Math.max(...recentRates);

  return Array.from({ length: weeks }, (_, i) => {
    const n = i + 1;
    return {
      weekOffset: n,
      projectedKg: Math.round((lastMA + avgRate * n) * 100) / 100,
      lowKg: Math.round((lastMA + minRate * n) * 100) / 100,
      highKg: Math.round((lastMA + maxRate * n) * 100) / 100,
    };
  });
}

// ─── computeAdaptiveMaintenance ──────────────────────────────────────────────

/**
 * Estimates maintenance calorie intake from at least 3 qualifying weeks of data.
 *
 * Formula:
 *   weeklyRate = (lastWeightAvg − firstWeightAvg) / (n − 1)   [kg/wk]
 *   dailySurplus = weeklyRate × 7700 / 7                       [kcal/day]
 *   maintenance = avgDailyCalories − dailySurplus              [kcal/day]
 *
 * Where 7700 kcal ≈ energy stored in 1 kg of body mass (mixed tissue).
 *
 * A qualifying week must have:
 *   - non-null calAvg
 *   - non-null weightAvg
 *   - daysLogged ≥ 4 (enough days to trust the averages)
 *
 * Returns null when fewer than 3 qualifying weeks exist.
 */
export function computeAdaptiveMaintenance(rows: WeeklyRow[]): MaintenanceEstimate | null {
  // Filter to weeks with enough data quality (calories logged on >= 70% of days, i.e. >= 5/7)
  const qualifying = rows.filter(
    (r) => r.calAvg !== null && r.weightAvg !== null && (r.calorieDaysLogged ?? r.daysLogged) >= 5,
  );

  if (qualifying.length < 3) return null;

  // Sort chronologically (they should already be, but be safe)
  const sorted = [...qualifying].sort((a, b) => a.weekStart.localeCompare(b.weekStart));

  const n = sorted.length;
  const firstWeight = sorted[0]!.weightAvg!;
  const lastWeight = sorted[n - 1]!.weightAvg!;

  // Average weekly rate over n-1 intervals
  const weeklyRateKg = (lastWeight - firstWeight) / (n - 1);

  // Average daily calorie intake across qualifying weeks
  const avgCaloriesKcal = Math.round((sorted.reduce((sum, r) => sum + r.calAvg!, 0) / n) * 10) / 10;

  // Daily surplus/deficit: 7700 kcal per kg of mass change per week, spread over 7 days
  const dailySurplus = (weeklyRateKg * 7700) / 7;

  const maintenanceKcal = Math.round(avgCaloriesKcal - dailySurplus);

  return {
    maintenanceKcal,
    avgCaloriesKcal,
    weeklyRateKg: Math.round(weeklyRateKg * 1000) / 1000,
    weeksUsed: n,
  };
}
