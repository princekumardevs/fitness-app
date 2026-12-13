import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { computeWeightTrend, type DailyWeightEntry } from '../weightMath.js';

describe('Weight Math & Bulking Trend Engine', () => {
  describe('7-day moving average', () => {
    it('returns null moving average when 7-day window has fewer than 4 entries', () => {
      const entries: DailyWeightEntry[] = [
        { date: '2026-11-01', weightKg: 60.0 },
        { date: '2026-11-03', weightKg: 60.2 },
        { date: '2026-11-05', weightKg: 60.4 },
        // only 3 entries in 7 days
      ];

      const result = computeWeightTrend(entries);
      expect(result).toHaveLength(3);
      expect(result[0]?.movingAverage).toBeNull();
      expect(result[1]?.movingAverage).toBeNull();
      expect(result[2]?.movingAverage).toBeNull();
    });

    it('computes exact arithmetic mean when window has 4 or more entries', () => {
      const entries: DailyWeightEntry[] = [
        { date: '2026-11-01', weightKg: 60.0 },
        { date: '2026-11-02', weightKg: 60.2 },
        { date: '2026-11-03', weightKg: 60.4 },
        { date: '2026-11-04', weightKg: 60.2 }, // 4 entries: (60.0+60.2+60.4+60.2)/4 = 60.20
      ];

      const result = computeWeightTrend(entries);
      expect(result[0]?.movingAverage).toBeNull();
      expect(result[1]?.movingAverage).toBeNull();
      expect(result[2]?.movingAverage).toBeNull();
      expect(result[3]?.movingAverage).toBe(60.2);
    });

    it('sliding 7-day window only considers entries within [D-6, D]', () => {
      const entries: DailyWeightEntry[] = [
        { date: '2026-10-25', weightKg: 58.0 }, // outside 7-day window of 2026-11-02
        { date: '2026-10-31', weightKg: 60.0 },
        { date: '2026-11-01', weightKg: 60.2 },
        { date: '2026-11-02', weightKg: 60.4 },
        // On 2026-11-02, entries in window (Oct 27 - Nov 02) are only 3, so null
      ];

      const result = computeWeightTrend(entries);
      const nov2 = result.find((r) => r.date === '2026-11-02');
      expect(nov2?.movingAverage).toBeNull();
    });
  });

  describe('weekly rate of change', () => {
    it('computes weekly rate as 7-day average at D minus 7-day average at D-7', () => {
      // 14 consecutive days of daily weights
      // Days 1-7: steady 60.0 kg (avg = 60.0)
      // Days 8-14: steady 60.3 kg (avg = 60.3)
      const entries: DailyWeightEntry[] = [];
      for (let i = 1; i <= 7; i++) {
        const dayStr = i < 10 ? `0${i}` : `${i}`;
        entries.push({ date: `2026-11-${dayStr}`, weightKg: 60.0 });
      }
      for (let i = 8; i <= 14; i++) {
        const dayStr = i < 10 ? `0${i}` : `${i}`;
        entries.push({ date: `2026-11-${dayStr}`, weightKg: 60.3 });
      }

      const result = computeWeightTrend(entries);
      const day14 = result.find((r) => r.date === '2026-11-14');

      expect(day14?.movingAverage).toBe(60.3);
      // Rate = 60.3 - 60.0 = +0.30 kg/week
      expect(day14?.weeklyRate).toBe(0.3);
    });
  });

  describe('bulking status flags and stall detection', () => {
    it('flags "gaining_fast" when weekly rate > 0.35 kg/week', () => {
      const entries: DailyWeightEntry[] = [];
      for (let i = 1; i <= 7; i++) {
        const dayStr = i < 10 ? `0${i}` : `${i}`;
        entries.push({ date: `2026-11-${dayStr}`, weightKg: 60.0 });
      }
      for (let i = 8; i <= 14; i++) {
        const dayStr = i < 10 ? `0${i}` : `${i}`;
        entries.push({ date: `2026-11-${dayStr}`, weightKg: 60.5 }); // +0.50 kg/wk
      }

      const result = computeWeightTrend(entries);
      const day14 = result.find((r) => r.date === '2026-11-14');
      expect(day14?.status).toBe('gaining_fast');
    });

    it('flags "on_track" when weekly rate is between 0.10 and 0.35 kg/week', () => {
      const entries: DailyWeightEntry[] = [];
      for (let i = 1; i <= 7; i++) {
        const dayStr = i < 10 ? `0${i}` : `${i}`;
        entries.push({ date: `2026-11-${dayStr}`, weightKg: 60.0 });
      }
      for (let i = 8; i <= 14; i++) {
        const dayStr = i < 10 ? `0${i}` : `${i}`;
        entries.push({ date: `2026-11-${dayStr}`, weightKg: 60.25 }); // +0.25 kg/wk
      }

      const result = computeWeightTrend(entries);
      const day14 = result.find((r) => r.date === '2026-11-14');
      expect(day14?.status).toBe('on_track');
    });

    it('flags "stalled" when weekly rate is < 0.10 kg/week for 2 consecutive weeks (consecutive days)', () => {
      const entries: DailyWeightEntry[] = [];
      for (let i = 1; i <= 28; i++) {
        const dayStr = i < 10 ? `0${i}` : `${i}`;
        entries.push({ date: `2026-11-${dayStr}`, weightKg: 60.0 });
      }

      const result = computeWeightTrend(entries);
      const day28 = result.find((r) => r.date === '2026-11-28');
      expect(day28?.status).toBe('stalled');
    });

    it('flags "stalled" with realistic sparse data (missing days) when at least 5 rate points exist in 14 days spanning >= 10 days and all < 0.10', () => {
      // 3 weeks of sparse logging (only 5 days per week: skips day 3 and day 7 each week)
      // Flat weight 60.0 kg throughout
      const entries: DailyWeightEntry[] = [];
      for (let day = 1; day <= 22; day++) {
        // Skip days 3, 7, 10, 14, 17, 21
        if ([3, 7, 10, 14, 17, 21].includes(day)) continue;
        const dayStr = day < 10 ? `0${day}` : `${day}`;
        entries.push({ date: `2026-11-${dayStr}`, weightKg: 60.0 });
      }

      const result = computeWeightTrend(entries);
      const day22 = result.find((r) => r.date === '2026-11-22');

      expect(day22).toBeDefined();
      expect(day22?.weeklyRate).not.toBeNull();
      expect(day22?.weeklyRate).toBe(0);
      expect(day22?.status).toBe('stalled');
    });

    it('does not flag "stalled" if fewer than 5 rate points exist in the last 14 days', () => {
      // Very sparse logging: only 4 entries in the last 14 days
      const entries: DailyWeightEntry[] = [
        // baseline week 1 so day 8 has a rate
        { date: '2026-11-01', weightKg: 60.0 },
        { date: '2026-11-02', weightKg: 60.0 },
        { date: '2026-11-03', weightKg: 60.0 },
        { date: '2026-11-04', weightKg: 60.0 },
        // only 3 days in week 2 and 3: Day 8, 15, 20
        { date: '2026-11-08', weightKg: 60.0 },
        { date: '2026-11-15', weightKg: 60.0 },
        { date: '2026-11-20', weightKg: 60.0 },
      ];

      const result = computeWeightTrend(entries);
      const last = result[result.length - 1];
      expect(last?.status).not.toBe('stalled');
    });

    it('does not flag "stalled" if 5 rate points exist but span less than 10 days', () => {
      // Baseline entries so rate can be computed
      const entries: DailyWeightEntry[] = [];
      for (let i = 1; i <= 7; i++) {
        const dayStr = i < 10 ? `0${i}` : `${i}`;
        entries.push({ date: `2026-11-${dayStr}`, weightKg: 60.0 });
      }
      // Rate points only across days 8 to 12 (5 consecutive rate points, but only 5 days span: 12-8 = 4 days)
      for (let i = 8; i <= 12; i++) {
        const dayStr = i < 10 ? `0${i}` : `${i}`;
        entries.push({ date: `2026-11-${dayStr}`, weightKg: 60.0 });
      }

      const result = computeWeightTrend(entries);
      const day12 = result.find((r) => r.date === '2026-11-12');
      expect(day12?.weeklyRate).toBe(0);
      // rate = 0 (< 0.1) but not negative, and window too small to flag stalled → on_track
      expect(day12?.status).not.toBe('stalled');
    });

    it('flags "losing" when weekly rate is negative', () => {
      const entries: DailyWeightEntry[] = [];
      for (let i = 1; i <= 7; i++) {
        const dayStr = i < 10 ? `0${i}` : `${i}`;
        entries.push({ date: `2026-11-${dayStr}`, weightKg: 60.0 });
      }
      for (let i = 8; i <= 14; i++) {
        const dayStr = i < 10 ? `0${i}` : `${i}`;
        entries.push({ date: `2026-11-${dayStr}`, weightKg: 59.2 }); // -0.8 kg/wk
      }

      const result = computeWeightTrend(entries);
      const day14 = result.find((r) => r.date === '2026-11-14');
      expect(day14?.weeklyRate).toBeLessThan(0);
      expect(day14?.status).toBe('losing');
    });

    it('does not flag "stalled" if any rate point in the 14-day window is >= 0.10 kg/week', () => {
      // 22 days of logging, but on day 15 weight spiked giving rate >= 0.10
      const entries: DailyWeightEntry[] = [];
      for (let day = 1; day <= 22; day++) {
        if ([3, 7, 10, 14, 17, 21].includes(day)) continue;
        const dayStr = day < 10 ? `0${day}` : `${day}`;
        // Weight jumps on day 15 onwards to 60.5 kg
        const weight = day >= 15 ? 60.5 : 60.0;
        entries.push({ date: `2026-11-${dayStr}`, weightKg: weight });
      }

      const result = computeWeightTrend(entries);
      const day22 = result.find((r) => r.date === '2026-11-22');
      expect(day22?.status).not.toBe('stalled');
    });

    it('flags "insufficient_data" when not enough data exists', () => {
      const entries: DailyWeightEntry[] = [{ date: '2026-11-01', weightKg: 60.0 }];

      const result = computeWeightTrend(entries);
      expect(result[0]?.status).toBe('insufficient_data');
    });

    it('requires rate points spanning at least 10 days (not 9) to flag stalled', () => {
      const entries: DailyWeightEntry[] = [];
      // Nov 1..4 -> first MA on Nov 4, so first rate on Nov 11
      // Nov 11..20 -> 10 rate points spanning 9 days -> NOT stalled
      for (let i = 1; i <= 20; i++) {
        const d = i < 10 ? `0${i}` : `${i}`;
        entries.push({ date: `2026-11-${d}`, weightKg: 60.0 });
      }
      const res9 = computeWeightTrend(entries);
      expect(res9.find((r) => r.date === '2026-11-20')?.status).toBe('on_track');

      // Add Nov 21: Nov 11..21 = 10 days span -> stalled
      entries.push({ date: '2026-11-21', weightKg: 60.0 });
      const res10 = computeWeightTrend(entries);
      expect(res10.find((r) => r.date === '2026-11-21')?.status).toBe('stalled');
    });

    it('ignores weights outside plausible 30-300 kg range', () => {
      const entries: DailyWeightEntry[] = [
        { date: '2026-11-01', weightKg: 10 }, // invalid
        { date: '2026-11-02', weightKg: 350 }, // invalid
        { date: '2026-11-03', weightKg: 60.0 },
        { date: '2026-11-04', weightKg: 60.2 },
        { date: '2026-11-05', weightKg: 60.4 },
      ];
      const result = computeWeightTrend(entries);
      // Only 3 valid entries -> movingAverage must be null
      expect(result.every((r) => r.movingAverage === null)).toBe(true);
    });

    it('satisfies moving average bounds and insufficient_data invariant (fast-check)', () => {
      const entryArb = fc.record({
        date: fc.integer({ min: 1, max: 28 }).map((d) => `2026-11-${String(d).padStart(2, '0')}`),
        weightKg: fc.float({ min: 30, max: 300, noNaN: true }),
      });

      fc.assert(
        fc.property(fc.array(entryArb, { maxLength: 30 }), (entries) => {
          const res = computeWeightTrend(entries);
          for (const p of res) {
            if (p.weeklyRate === null) {
              expect(p.status).toBe('insufficient_data');
            }
            if (p.movingAverage !== null) {
              expect(p.movingAverage).toBeGreaterThanOrEqual(30);
              expect(p.movingAverage).toBeLessThanOrEqual(300);
            }
          }
        }),
      );
    });
  });
});

it('uses the prior seven-day window even without a log on its closing date', () => {
  const points = computeWeightTrend([
    ...['28', '29', '30', '31'].map((d) => ({ date: '2025-12-' + d, weightKg: 70 })),
    ...['04', '06', '08', '10'].map((d) => ({ date: '2026-01-' + d, weightKg: 70.25 })),
  ]);
  expect(points).toHaveLength(8);
  expect(points.at(-1)).toMatchObject({
    movingAverage: 70.25,
    weeklyRate: 0.25,
    status: 'on_track',
  });
});
