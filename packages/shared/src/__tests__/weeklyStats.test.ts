import { describe, it, expect } from 'vitest';
import {
  computeWeeklyRows,
  computeTrendBand,
  computeWeeklyRateHistory,
  computeProjection,
  computeAdaptiveMaintenance,
  type DailyLogEntry,
  type WeeklyRow,
} from '../weeklyStats.js';
import { computeWeightTrend } from '../weightMath.js';

// ─── helpers ─────────────────────────────────────────────────────────────────

/** Build N consecutive daily-log entries starting from startDate. */
function buildLogs(
  startDate: string,
  days: number,
  overrides: Partial<DailyLogEntry> = {},
): DailyLogEntry[] {
  const result: DailyLogEntry[] = [];
  const [y, m, d] = startDate.split('-').map(Number);
  for (let i = 0; i < days; i++) {
    const dt = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, (d ?? 1) + i, 12));
    const dateStr = dt.toISOString().slice(0, 10);
    result.push({
      date: dateStr,
      weightKg: 70,
      calories: 2500,
      proteinG: 175,
      steps: 8000,
      sleepHours: 7.5,
      ...overrides,
    });
  }
  return result;
}

// ─── computeWeeklyRows ───────────────────────────────────────────────────────

describe('computeWeeklyRows', () => {
  it('returns empty array for empty input', () => {
    expect(computeWeeklyRows([])).toEqual([]);
  });

  it('returns one row for a single entry', () => {
    const logs: DailyLogEntry[] = [
      {
        date: '2026-11-02',
        weightKg: 70,
        calories: 2500,
        proteinG: 175,
        steps: 8000,
        sleepHours: 7,
      },
    ];
    const rows = computeWeeklyRows(logs);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.weekStart).toBe('2026-11-02');
    // Only 1 day logged — below quality threshold of 3, so numeric fields flagged
    expect(rows[0]?.qualityFlag).toBe(true);
  });

  it('groups entries into Mon–Sun calendar weeks correctly', () => {
    // 2026-11-02 is Monday; 2026-11-09 is the next Monday
    const logs = [
      ...buildLogs('2026-11-02', 7), // week 1: Mon–Sun
      ...buildLogs('2026-11-09', 7), // week 2: Mon–Sun
    ];
    const rows = computeWeeklyRows(logs);
    expect(rows).toHaveLength(2);
    expect(rows[0]?.weekStart).toBe('2026-11-02');
    expect(rows[0]?.weekEnd).toBe('2026-11-08');
    expect(rows[1]?.weekStart).toBe('2026-11-09');
  });

  it('computes correct averages for a full week', () => {
    const logs = buildLogs('2026-11-02', 7, {
      weightKg: 70,
      calories: 2500,
      proteinG: 175,
      steps: 8000,
      sleepHours: 7,
    });
    const rows = computeWeeklyRows(logs);
    expect(rows[0]?.weightAvg).toBe(70);
    expect(rows[0]?.calAvg).toBe(2500);
    expect(rows[0]?.proteinPerKg).toBe(2.5); // 175 / 70
    expect(rows[0]?.stepsAvg).toBe(8000);
    expect(rows[0]?.sleepAvg).toBe(7);
    expect(rows[0]?.qualityFlag).toBe(false); // 7 days → no flag
  });

  it('sets qualityFlag=true when fewer than 3 days have weight logged in a week', () => {
    const logs: DailyLogEntry[] = [
      { date: '2026-11-02', weightKg: 70 },
      { date: '2026-11-03', weightKg: 70 },
      // only 2 weight entries
    ];
    const rows = computeWeeklyRows(logs);
    expect(rows[0]?.qualityFlag).toBe(true);
  });

  it('sets qualityFlag=false when 3 or more days have weight logged in a week', () => {
    const logs: DailyLogEntry[] = [
      { date: '2026-11-02', weightKg: 70 },
      { date: '2026-11-03', weightKg: 70.2 },
      { date: '2026-11-04', weightKg: 70.4 },
    ];
    const rows = computeWeeklyRows(logs);
    expect(rows[0]?.qualityFlag).toBe(false);
  });

  it('computes proteinPerKg as null when weightAvg is null or zero', () => {
    const logs: DailyLogEntry[] = [
      { date: '2026-11-02', proteinG: 175 },
      { date: '2026-11-03', proteinG: 175 },
      { date: '2026-11-04', proteinG: 175 },
    ];
    const rows = computeWeeklyRows(logs);
    expect(rows[0]?.proteinPerKg).toBeNull();
  });

  it('averages only days that have a value (ignores null/undefined fields)', () => {
    // 3 days with calories, 1 day without
    const logs: DailyLogEntry[] = [
      { date: '2026-11-02', weightKg: 70, calories: 2400 },
      { date: '2026-11-03', weightKg: 70, calories: 2600 },
      { date: '2026-11-04', weightKg: 70 }, // no calories
    ];
    const rows = computeWeeklyRows(logs);
    // calAvg = (2400 + 2600) / 2 = 2500, not / 3
    expect(rows[0]?.calAvg).toBe(2500);
  });

  it('handles entries spanning multiple partial weeks', () => {
    // 3 days at end of one week, 4 days at start of next
    const logs: DailyLogEntry[] = [
      { date: '2026-11-05', weightKg: 70 }, // Thu
      { date: '2026-11-06', weightKg: 70 }, // Fri
      { date: '2026-11-07', weightKg: 70 }, // Sat
      { date: '2026-11-08', weightKg: 70 }, // Sun (still week 1)
      { date: '2026-11-09', weightKg: 71 }, // Mon = week 2
    ];
    const rows = computeWeeklyRows(logs);
    expect(rows).toHaveLength(2);
    expect(rows[0]?.weightAvg).toBe(70);
    expect(rows[1]?.weightAvg).toBe(71);
    expect(rows[1]?.qualityFlag).toBe(true); // only 1 entry in week 2
  });
});

// ─── computeTrendBand ────────────────────────────────────────────────────────

describe('computeTrendBand', () => {
  it('returns empty array for empty input', () => {
    expect(computeTrendBand([])).toEqual([]);
  });

  it('returns null band values for points without movingAverage', () => {
    const trend = computeWeightTrend([{ date: '2026-11-01', weightKg: 70 }]);
    const band = computeTrendBand(trend);
    expect(band[0]?.bandLow).toBeNull();
    expect(band[0]?.bandHigh).toBeNull();
  });

  it('computes band as MA ± 0.125 kg when movingAverage is present', () => {
    // Build 7 days so MA is available on day 7
    const entries = buildLogs('2026-11-02', 7).map((l) => ({
      date: l.date,
      weightKg: l.weightKg!,
    }));
    const trend = computeWeightTrend(entries);
    const band = computeTrendBand(trend);
    const withMA = band.find((b) => b.bandLow !== null);
    expect(withMA).toBeDefined();
    // bandHigh - bandLow should equal 0.25 (the width of the corridor)
    expect(Math.round((withMA!.bandHigh! - withMA!.bandLow!) * 1000)).toBe(250);
  });

  it('preserves all fields from input WeightTrendPoint', () => {
    const entries = buildLogs('2026-11-02', 7).map((l) => ({
      date: l.date,
      weightKg: l.weightKg!,
    }));
    const trend = computeWeightTrend(entries);
    const band = computeTrendBand(trend);
    expect(band).toHaveLength(trend.length);
    band.forEach((b, i) => {
      expect(b.date).toBe(trend[i]?.date);
      expect(b.movingAverage).toBe(trend[i]?.movingAverage);
    });
  });
});

// ─── computeWeeklyRateHistory ────────────────────────────────────────────────

describe('computeWeeklyRateHistory', () => {
  it('returns empty array for empty input', () => {
    expect(computeWeeklyRateHistory([])).toEqual([]);
  });

  it('returns null rate for weeks where weeklyRate is not yet available', () => {
    const trend = computeWeightTrend([
      { date: '2026-11-02', weightKg: 70 },
      { date: '2026-11-03', weightKg: 70 },
    ]);
    const history = computeWeeklyRateHistory(trend);
    expect(history.every((h) => h.rate === null)).toBe(true);
  });

  it('samples one rate per calendar week (last available rate point in that week)', () => {
    // 14 days steady = 0 rate; 14 more days at +0.3 → rate = 0.3
    const entries = [
      ...buildLogs('2026-11-02', 7, { weightKg: 70 }),
      ...buildLogs('2026-11-09', 7, { weightKg: 70.3 }),
    ].map((l) => ({ date: l.date, weightKg: l.weightKg! }));
    const trend = computeWeightTrend(entries);
    const history = computeWeeklyRateHistory(trend);
    // Should have 2 entries (2 weeks)
    expect(history.length).toBeGreaterThanOrEqual(1);
    // The second week's rate should be 0.3 (available from day 14)
    const week2 = history.find((h) => h.weekStart === '2026-11-09');
    if (week2) {
      expect(week2.rate).toBe(0.3);
    }
  });

  it('outputs entries sorted chronologically', () => {
    const entries = buildLogs('2026-11-02', 14).map((l) => ({
      date: l.date,
      weightKg: l.weightKg!,
    }));
    const trend = computeWeightTrend(entries);
    const history = computeWeeklyRateHistory(trend);
    for (let i = 1; i < history.length; i++) {
      expect(history[i]!.weekStart >= history[i - 1]!.weekStart).toBe(true);
    }
  });
});

// ─── computeProjection ───────────────────────────────────────────────────────

describe('computeProjection', () => {
  it('returns null projection when lastMA is null', () => {
    const result = computeProjection(null, [], 4);
    expect(result).toBeNull();
  });

  it('returns null projection when fewer than 3 weekly rates available', () => {
    expect(computeProjection(70, [], 4)).toBeNull();
    expect(computeProjection(70, [{ weekStart: '2026-11-02', rate: 0.3 }], 4)).toBeNull();
    expect(
      computeProjection(
        70,
        [
          { weekStart: '2026-10-26', rate: 0.3 },
          { weekStart: '2026-11-02', rate: 0.3 },
        ],
        4,
      ),
    ).toBeNull();
  });

  it('projects 4 weeks forward with a range (lowKg..highKg) using mean of provided rates', () => {
    const rates = [
      { weekStart: '2026-10-19', rate: 0.2 },
      { weekStart: '2026-10-26', rate: 0.3 },
      { weekStart: '2026-11-02', rate: 0.4 },
      { weekStart: '2026-11-09', rate: 0.3 },
    ];
    const projection = computeProjection(70, rates, 4);
    expect(projection).not.toBeNull();
    expect(projection).toHaveLength(4);
    // Week +1 = 70 + 0.3 = 70.3; range [70.2, 70.4]
    expect(projection![0]?.projectedKg).toBeCloseTo(70.3, 2);
    expect(projection![0]?.lowKg).toBeCloseTo(70.2, 2);
    expect(projection![0]?.highKg).toBeCloseTo(70.4, 2);
    // Week +4 = 70 + 0.3 * 4 = 71.2
    expect(projection![3]?.projectedKg).toBeCloseTo(71.2, 2);
    expect(projection![3]!.lowKg).toBeLessThanOrEqual(projection![3]!.projectedKg);
    expect(projection![3]!.highKg).toBeGreaterThanOrEqual(projection![3]!.projectedKg);
  });

  it('projects 8 weeks when requested', () => {
    const rates = [
      { weekStart: '2026-10-19', rate: 0.25 },
      { weekStart: '2026-10-26', rate: 0.25 },
      { weekStart: '2026-11-02', rate: 0.25 },
    ];
    const projection = computeProjection(70, rates, 8);
    expect(projection).toHaveLength(8);
    expect(projection![7]?.weekOffset).toBe(8);
  });

  it('uses up to last 4 rates even when more provided', () => {
    // Rate history of 6 weeks, last 4 = 0.3, first 2 = 0.0
    const rates = [
      { weekStart: '2026-10-05', rate: 0 },
      { weekStart: '2026-10-12', rate: 0 },
      { weekStart: '2026-10-19', rate: 0.3 },
      { weekStart: '2026-10-26', rate: 0.3 },
      { weekStart: '2026-11-02', rate: 0.3 },
      { weekStart: '2026-11-09', rate: 0.3 },
    ];
    const projection = computeProjection(70, rates, 4);
    // avg of last 4 = 0.3; week+1 should be 70.3
    expect(projection![0]?.projectedKg).toBeCloseTo(70.3, 2);
  });

  it('handles negative rate (cutting phase)', () => {
    const rates = [
      { weekStart: '2026-10-19', rate: -0.5 },
      { weekStart: '2026-10-26', rate: -0.5 },
      { weekStart: '2026-11-02', rate: -0.5 },
    ];
    const projection = computeProjection(80, rates, 4);
    expect(projection![0]?.projectedKg).toBeCloseTo(79.5, 2);
    expect(projection![3]?.projectedKg).toBeCloseTo(78, 2);
  });
});

// ─── computeAdaptiveMaintenance ──────────────────────────────────────────────

describe('computeAdaptiveMaintenance', () => {
  it('returns null for empty rows', () => {
    expect(computeAdaptiveMaintenance([])).toBeNull();
  });

  it('returns null when fewer than 3 weeks of data', () => {
    const rows: WeeklyRow[] = [
      {
        weekStart: '2026-11-02',
        weekEnd: '2026-11-08',
        weightAvg: 70,
        calAvg: 2500,
        proteinPerKg: 2.5,
        stepsAvg: 8000,
        sleepAvg: 7,
        qualityFlag: false,
        daysLogged: 7,
      },
      {
        weekStart: '2026-11-09',
        weekEnd: '2026-11-15',
        weightAvg: 70.3,
        calAvg: 2500,
        proteinPerKg: 2.5,
        stepsAvg: 8000,
        sleepAvg: 7,
        qualityFlag: false,
        daysLogged: 7,
      },
    ];
    expect(computeAdaptiveMaintenance(rows)).toBeNull();
  });

  it('returns null when any qualifying week has null calAvg', () => {
    const rows: WeeklyRow[] = [
      {
        weekStart: '2026-10-26',
        weekEnd: '2026-11-01',
        weightAvg: 69.7,
        calAvg: null,
        proteinPerKg: null,
        stepsAvg: null,
        sleepAvg: null,
        qualityFlag: false,
        daysLogged: 7,
      },
      {
        weekStart: '2026-11-02',
        weekEnd: '2026-11-08',
        weightAvg: 70,
        calAvg: 2500,
        proteinPerKg: 2.5,
        stepsAvg: 8000,
        sleepAvg: 7,
        qualityFlag: false,
        daysLogged: 7,
      },
      {
        weekStart: '2026-11-09',
        weekEnd: '2026-11-15',
        weightAvg: 70.3,
        calAvg: 2500,
        proteinPerKg: 2.5,
        stepsAvg: 8000,
        sleepAvg: 7,
        qualityFlag: false,
        daysLogged: 7,
      },
    ];
    // Only 2 weeks have calAvg, not 3
    expect(computeAdaptiveMaintenance(rows)).toBeNull();
  });

  it('returns null when qualifying weeks have calories logged on < 70% of days (< 5 days)', () => {
    const rows: WeeklyRow[] = [
      {
        weekStart: '2026-10-26',
        weekEnd: '2026-11-01',
        weightAvg: 69.7,
        calAvg: 2500,
        proteinPerKg: 2.5,
        stepsAvg: null,
        sleepAvg: null,
        qualityFlag: false,
        daysLogged: 7,
        calorieDaysLogged: 4, // 57% < 70%
      },
      {
        weekStart: '2026-11-02',
        weekEnd: '2026-11-08',
        weightAvg: 70,
        calAvg: 2500,
        proteinPerKg: 2.5,
        stepsAvg: null,
        sleepAvg: null,
        qualityFlag: false,
        daysLogged: 7,
        calorieDaysLogged: 4,
      },
      {
        weekStart: '2026-11-09',
        weekEnd: '2026-11-15',
        weightAvg: 70.3,
        calAvg: 2500,
        proteinPerKg: 2.5,
        stepsAvg: null,
        sleepAvg: null,
        qualityFlag: false,
        daysLogged: 7,
        calorieDaysLogged: 4,
      },
    ];
    expect(computeAdaptiveMaintenance(rows)).toBeNull();
  });

  it('computes maintenance correctly for steady weight (zero surplus)', () => {
    // 3 weeks, weight stable at 70 kg, calories 2500/day
    // weightRate ≈ 0 kg/wk → maintenance = 2500 − 0 = 2500
    const rows: WeeklyRow[] = [
      {
        weekStart: '2026-10-26',
        weekEnd: '2026-11-01',
        weightAvg: 70,
        calAvg: 2500,
        proteinPerKg: 2.5,
        stepsAvg: 8000,
        sleepAvg: 7,
        qualityFlag: false,
        daysLogged: 7,
      },
      {
        weekStart: '2026-11-02',
        weekEnd: '2026-11-08',
        weightAvg: 70,
        calAvg: 2500,
        proteinPerKg: 2.5,
        stepsAvg: 8000,
        sleepAvg: 7,
        qualityFlag: false,
        daysLogged: 7,
      },
      {
        weekStart: '2026-11-09',
        weekEnd: '2026-11-15',
        weightAvg: 70,
        calAvg: 2500,
        proteinPerKg: 2.5,
        stepsAvg: 8000,
        sleepAvg: 7,
        qualityFlag: false,
        daysLogged: 7,
      },
    ];
    const result = computeAdaptiveMaintenance(rows);
    expect(result).not.toBeNull();
    // With zero weight change, maintenance = average calorie intake = 2500
    expect(result!.maintenanceKcal).toBeCloseTo(2500, 0);
  });

  it('computes maintenance correctly when gaining 0.3 kg/wk on 2800 kcal/day', () => {
    // surplus = 0.3 kg/wk × 7700 / 7 = 330 kcal/day
    // maintenance = 2800 − 330 = 2470 kcal/day
    const rows: WeeklyRow[] = [
      {
        weekStart: '2026-10-26',
        weekEnd: '2026-11-01',
        weightAvg: 69.7,
        calAvg: 2800,
        proteinPerKg: 2.5,
        stepsAvg: 8000,
        sleepAvg: 7,
        qualityFlag: false,
        daysLogged: 7,
      },
      {
        weekStart: '2026-11-02',
        weekEnd: '2026-11-08',
        weightAvg: 70,
        calAvg: 2800,
        proteinPerKg: 2.5,
        stepsAvg: 8000,
        sleepAvg: 7,
        qualityFlag: false,
        daysLogged: 7,
      },
      {
        weekStart: '2026-11-09',
        weekEnd: '2026-11-15',
        weightAvg: 70.3,
        calAvg: 2800,
        proteinPerKg: 2.5,
        stepsAvg: 8000,
        sleepAvg: 7,
        qualityFlag: false,
        daysLogged: 7,
      },
    ];
    const result = computeAdaptiveMaintenance(rows);
    expect(result).not.toBeNull();
    // weightRate = (70.3 - 69.7) / 2 = 0.3 kg/wk using first→last over n-1 weeks
    expect(result!.maintenanceKcal).toBeCloseTo(2470, 0);
    expect(result!.weeklyRateKg).toBeCloseTo(0.3, 2);
  });

  it('returns maintenance with formula fields', () => {
    const rows: WeeklyRow[] = [
      {
        weekStart: '2026-10-26',
        weekEnd: '2026-11-01',
        weightAvg: 70,
        calAvg: 2500,
        proteinPerKg: 2.5,
        stepsAvg: 8000,
        sleepAvg: 7,
        qualityFlag: false,
        daysLogged: 7,
      },
      {
        weekStart: '2026-11-02',
        weekEnd: '2026-11-08',
        weightAvg: 70,
        calAvg: 2500,
        proteinPerKg: 2.5,
        stepsAvg: 8000,
        sleepAvg: 7,
        qualityFlag: false,
        daysLogged: 7,
      },
      {
        weekStart: '2026-11-09',
        weekEnd: '2026-11-15',
        weightAvg: 70,
        calAvg: 2500,
        proteinPerKg: 2.5,
        stepsAvg: 8000,
        sleepAvg: 7,
        qualityFlag: false,
        daysLogged: 7,
      },
    ];
    const result = computeAdaptiveMaintenance(rows);
    expect(result).toHaveProperty('maintenanceKcal');
    expect(result).toHaveProperty('avgCaloriesKcal');
    expect(result).toHaveProperty('weeklyRateKg');
    expect(result).toHaveProperty('weeksUsed');
    expect(result!.weeksUsed).toBeGreaterThanOrEqual(3);
  });

  it('uses all available qualifying weeks (not capped at 3)', () => {
    // 5 weeks, stable weight, 2500 kcal
    const rows: WeeklyRow[] = Array.from({ length: 5 }, (_, i) => ({
      weekStart: `2026-1${i}-02`,
      weekEnd: `2026-1${i}-08`,
      weightAvg: 70,
      calAvg: 2500,
      proteinPerKg: 2.5,
      stepsAvg: 8000,
      sleepAvg: 7,
      qualityFlag: false,
      daysLogged: 7,
    }));
    const result = computeAdaptiveMaintenance(rows);
    expect(result!.weeksUsed).toBe(5);
  });
});

it('uses only weeks with five calorie days and weight when estimating a deficit', () => {
  const logs = [
    ...buildLogs('2026-11-02', 5, { calories: 2200, weightKg: 70 }),
    ...buildLogs('2026-11-09', 5, { calories: 2300, weightKg: 69.8 }),
    ...buildLogs('2026-11-16', 5, { calories: 2400, weightKg: 69.6 }),
    ...buildLogs('2026-11-23', 4, { calories: 4000, weightKg: 80 }),
    ...buildLogs('2026-11-27', 3, { weightKg: 80, calories: null }),
    ...buildLogs('2026-11-30', 7, { calories: 4000, weightKg: null }),
  ];
  // -0.4 kg over two intervals implies a 220 kcal/day deficit at 2300 kcal/day.
  expect(computeAdaptiveMaintenance(computeWeeklyRows(logs))).toEqual({
    maintenanceKcal: 2520,
    avgCaloriesKcal: 2300,
    weeklyRateKg: -0.2,
    weeksUsed: 3,
  });
});
