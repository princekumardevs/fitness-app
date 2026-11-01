import { describe, it, expect } from 'vitest';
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

  describe('bulking status flags', () => {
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

    it('flags "stalled" when weekly rate < 0.10 kg/week for 2 consecutive weeks', () => {
      // 21 days where weight does not gain sufficiently (< 0.1 kg/wk across 14 consecutive rate evaluations)
      const entries: DailyWeightEntry[] = [];
      for (let i = 1; i <= 21; i++) {
        const dayStr = i < 10 ? `0${i}` : `${i}`;
        entries.push({ date: `2026-11-${dayStr}`, weightKg: 60.0 });
      }

      const result = computeWeightTrend(entries);
      const day21 = result.find((r) => r.date === '2026-11-21');
      expect(day21?.status).toBe('stalled');
    });

    it('flags "insufficient_data" when not enough data exists', () => {
      const entries: DailyWeightEntry[] = [
        { date: '2026-11-01', weightKg: 60.0 },
      ];

      const result = computeWeightTrend(entries);
      expect(result[0]?.status).toBe('insufficient_data');
    });
  });
});
