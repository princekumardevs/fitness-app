import { describe, it, expect } from 'vitest';
import { getTodayDateIST, getDayKeyFromDate, formatDisplayDate } from '../date.js';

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

    it('returns a valid YYYY-MM-DD string when called without arguments', () => {
      const today = getTodayDateIST();
      expect(today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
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
