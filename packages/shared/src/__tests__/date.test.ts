import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  getTodayDateIST,
  getDayKeyFromDate,
  formatDisplayDate,
  shiftDateIST,
  isFutureDateIST,
  getWeekRange,
} from '../date.js';

describe('Date helpers (Asia/Kolkata)', () => {
  describe('getTodayDateIST', () => {
    it('formats a given UTC timestamp accurately to Asia/Kolkata YYYY-MM-DD', () => {
      // 2026-11-01 20:00:00 UTC is 2026-11-02 01:30:00 IST (+5:30)
      const dateLateUtc = new Date('2026-11-01T20:00:00Z');
      expect(getTodayDateIST(dateLateUtc)).toBe('2026-11-02');

      // 2026-11-01 02:00:00 UTC is 2026-11-01 07:30:00 IST
      const dateMorningUtc = new Date('2026-11-01T02:00:00Z');
      expect(getTodayDateIST(dateMorningUtc)).toBe('2026-11-01');
    });

    it('handles exact midnight IST boundary (18:29:59Z vs 18:30:00Z) and UTC midnight', () => {
      expect(getTodayDateIST(new Date('2026-11-01T18:29:59.999Z'))).toBe('2026-11-01');
      expect(getTodayDateIST(new Date('2026-11-01T18:30:00.000Z'))).toBe('2026-11-02');
      expect(getTodayDateIST(new Date('2026-11-01T00:00:00.000Z'))).toBe('2026-11-01');
    });

    it('returns a valid YYYY-MM-DD string when called without arguments', () => {
      const today = getTodayDateIST();
      expect(today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });
  });

  describe('shiftDateIST & isFutureDateIST', () => {
    it('shifts dates across month, year, and leap-year boundaries', () => {
      expect(shiftDateIST('2024-02-28', 1)).toBe('2024-02-29');
      expect(shiftDateIST('2024-02-29', 1)).toBe('2024-03-01');
      expect(shiftDateIST('2026-12-31', 1)).toBe('2027-01-01');
      expect(shiftDateIST('2027-01-01', -1)).toBe('2026-12-31');
    });

    it('is invertible via fast-check property test', () => {
      const dateArb = fc
        .date({ min: new Date('2020-01-01T00:00:00Z'), max: new Date('2030-12-31T00:00:00Z') })
        .filter((d) => !isNaN(d.getTime()))
        .map((d) => getTodayDateIST(d));

      fc.assert(
        fc.property(dateArb, fc.integer({ min: -365, max: 365 }), (dateStr, delta) => {
          expect(shiftDateIST(shiftDateIST(dateStr, delta), -delta)).toBe(dateStr);
        }),
      );
    });

    it('detects future dates relative to IST midnight', () => {
      const justBeforeMidnightIST = new Date('2026-11-01T18:29:59.000Z'); // Nov 1 23:59:59 IST
      const atMidnightIST = new Date('2026-11-01T18:30:00.000Z'); // Nov 2 00:00:00 IST

      expect(isFutureDateIST('2026-11-02', justBeforeMidnightIST)).toBe(true);
      expect(isFutureDateIST('2026-11-02', atMidnightIST)).toBe(false);
      expect(isFutureDateIST('2026-11-01', atMidnightIST)).toBe(false);
    });
  });

  describe('getWeekRange (IST)', () => {
    it('uses IST date when dateStr is omitted at UTC/IST week boundary', () => {
      // 2026-11-01T18:30:00Z is Sunday in UTC, but Monday 2026-11-02 00:00 IST
      const mondayMidnightIST = new Date('2026-11-01T18:30:00.000Z');
      const range = getWeekRange(undefined, mondayMidnightIST);
      expect(range.weekStart).toBe('2026-11-02');
      expect(range.weekEnd).toBe('2026-11-08');
    });

    it('always returns a Monday-to-Sunday 7-day span (fast-check)', () => {
      const dateArb = fc
        .date({ min: new Date('2020-01-01T00:00:00Z'), max: new Date('2030-12-31T00:00:00Z') })
        .filter((d) => !isNaN(d.getTime()))
        .map((d) => getTodayDateIST(d));

      fc.assert(
        fc.property(dateArb, (dateStr) => {
          const { weekStart, weekEnd } = getWeekRange(dateStr);
          expect(getDayKeyFromDate(weekStart)).toBe('D1');
          expect(getDayKeyFromDate(weekEnd)).toBe('D7');
          expect(shiftDateIST(weekStart, 6)).toBe(weekEnd);
          expect(dateStr >= weekStart && dateStr <= weekEnd).toBe(true);
        }),
      );
    });
  });

  describe('getDayKeyFromDate', () => {
    it('maps Monday to D1 through Saturday to D6', () => {
      // 2026-11-02 is Monday
      expect(getDayKeyFromDate('2026-11-02')).toBe('D1');
      // 2026-11-03 is Tuesday
      expect(getDayKeyFromDate('2026-11-03')).toBe('D2');
      // 2026-11-04 is Wednesday
      expect(getDayKeyFromDate('2026-11-04')).toBe('D3');
      // 2026-11-05 is Thursday
      expect(getDayKeyFromDate('2026-11-05')).toBe('D4');
      // 2026-11-06 is Friday
      expect(getDayKeyFromDate('2026-11-06')).toBe('D5');
      // 2026-11-07 is Saturday
      expect(getDayKeyFromDate('2026-11-07')).toBe('D6');
    });

    it('maps Sunday to D7 (Rest)', () => {
      // 2026-11-01 is Sunday
      expect(getDayKeyFromDate('2026-11-01')).toBe('D7');
      // 2026-11-08 is Sunday
      expect(getDayKeyFromDate('2026-11-08')).toBe('D7');
    });
  });

  describe('formatDisplayDate', () => {
    it('formats YYYY-MM-DD into readable date', () => {
      expect(formatDisplayDate('2026-11-02')).toContain('Nov');
      expect(formatDisplayDate('2026-11-02')).toContain('Mon');
    });
  });
});
