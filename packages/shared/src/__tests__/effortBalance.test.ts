import { describe, it, expect } from 'vitest';
import {
  calculateEffortShare,
  calculateFourWeekVolume,
  calculateBalanceRatios,
  calculateEffortAndBalance,
  type TimedSetInput,
} from '../effortBalance.js';

describe('Effort & Balance Pure Functions (Batch C)', () => {
  // ─── 1. calculateEffortShare ───────────────────────────────────────────────
  describe('calculateEffortShare', () => {
    it('returns 0 working sets and null percentage when sets array is empty', () => {
      const res = calculateEffortShare([]);
      expect(res.totalWorkingSets).toBe(0);
      expect(res.hardSets).toBe(0);
      expect(res.hardSetPercentage).toBeNull();
      expect(res.breakdown).toEqual({ rir0: 0, rir1: 0, rir2: 0, rir3Plus: 0 });
    });

    it('filters out warmup sets from working sets and hard sets count', () => {
      const sets = [
        { isWarmup: true, rir: 1, reps: 10 },
        { isWarmup: true, rir: 2, reps: 8 },
        { isWarmup: false, rir: 1, reps: 10 },
      ];

      const res = calculateEffortShare(sets);
      expect(res.totalWorkingSets).toBe(1);
      expect(res.hardSets).toBe(1);
      expect(res.hardSetPercentage).toBe(100);
      expect(res.breakdown.rir1).toBe(1);
    });

    it('computes exact share of hard sets (RIR 0-2) and accurate RIR breakdown', () => {
      const sets = [
        { isWarmup: false, rir: 0, reps: 10 }, // failure
        { isWarmup: false, rir: 0, reps: 8 }, // failure
        { isWarmup: false, rir: 1, reps: 10 },
        { isWarmup: false, rir: 1, reps: 9 },
        { isWarmup: false, rir: 2, reps: 12 },
        { isWarmup: false, rir: 2, reps: 11 },
        { isWarmup: false, rir: 3, reps: 15 }, // not hard set (RIR 3+)
        { isWarmup: false, rir: 3, reps: 14 }, // not hard set (RIR 3+)
      ];

      const res = calculateEffortShare(sets);
      expect(res.totalWorkingSets).toBe(8);
      expect(res.hardSets).toBe(6); // 2 + 2 + 2 = 6
      expect(res.hardSetPercentage).toBe(75); // 6 / 8 = 75%
      expect(res.breakdown.rir0).toBe(2);
      expect(res.breakdown.rir1).toBe(2);
      expect(res.breakdown.rir2).toBe(2);
      expect(res.breakdown.rir3Plus).toBe(2);
      expect(res.status).toBe('moderate_effort'); // < 80%
    });

    it('rates high_effort when hardSetPercentage >= 80%', () => {
      const sets = [
        { isWarmup: false, rir: 1, reps: 10 },
        { isWarmup: false, rir: 1, reps: 10 },
        { isWarmup: false, rir: 2, reps: 10 },
        { isWarmup: false, rir: 2, reps: 10 },
        { isWarmup: false, rir: 3, reps: 10 }, // 4 out of 5 = 80%
      ];

      const res = calculateEffortShare(sets);
      expect(res.hardSetPercentage).toBe(80);
      expect(res.status).toBe('high_effort');
    });

    it('ignores sets with undefined RIR for hard sets count', () => {
      const sets = [
        { isWarmup: false, reps: 10 }, // no RIR
        { isWarmup: false, rir: 1, reps: 10 },
      ];

      const res = calculateEffortShare(sets);
      expect(res.totalWorkingSets).toBe(2);
      expect(res.hardSets).toBe(1);
      expect(res.hardSetPercentage).toBe(50);
    });
  });

  // ─── 2. calculateFourWeekVolume ─────────────────────────────────────────────
  describe('calculateFourWeekVolume', () => {
    const muscleMap: Record<string, string> = {
      'incline-db-press': 'chest',
      'pull-up': 'lats',
      'lateral-raise': 'side delts',
      'db-skullcrusher': 'triceps',
      'standing-db-curl': 'biceps',
      'bulgarian-split-squat': 'quads',
      'single-leg-rdl': 'hamstrings',
    };

    it('returns all 11 default muscles with 0 volume and "below" status when no sets given', () => {
      const res = calculateFourWeekVolume([], muscleMap, '2026-11-22');
      expect(res.muscles).toHaveLength(11);
      expect(res.totalHardSets).toBe(0);
      const chest = res.muscles.find((m) => m.muscle === 'chest');
      expect(chest?.fourWeekTotal).toBe(0);
      expect(chest?.weeklyAverage).toBe(0);
      expect(chest?.status).toBe('below');
    });

    it('accumulates hard sets across 4 consecutive Mon-Sun weeks ending on reference week', () => {
      // Reference date: 2026-11-25 (Wed in week 2026-11-23 to 2026-11-29)
      // 4-week window spans:
      // Week 1: 2026-11-02 to 2026-11-08
      // Week 2: 2026-11-09 to 2026-11-15
      // Week 3: 2026-11-16 to 2026-11-22
      // Week 4: 2026-11-23 to 2026-11-29
      const sets: TimedSetInput[] = [
        // Week 1: 12 sets of chest
        ...Array.from({ length: 12 }, () => ({
          date: '2026-11-03',
          exercise: 'incline-db-press',
          rir: 1,
          isWarmup: false,
        })),
        // Week 2: 14 sets of chest
        ...Array.from({ length: 14 }, () => ({
          date: '2026-11-10',
          exercise: 'incline-db-press',
          rir: 2,
          isWarmup: false,
        })),
        // Week 3: 16 sets of chest
        ...Array.from({ length: 16 }, () => ({
          date: '2026-11-17',
          exercise: 'incline-db-press',
          rir: 1,
          isWarmup: false,
        })),
        // Week 4: 18 sets of chest
        ...Array.from({ length: 18 }, () => ({
          date: '2026-11-24',
          exercise: 'incline-db-press',
          rir: 0,
          isWarmup: false,
        })),
        // Outside window (Week prior): 10 sets of chest (should be ignored)
        ...Array.from({ length: 10 }, () => ({
          date: '2026-10-25',
          exercise: 'incline-db-press',
          rir: 1,
          isWarmup: false,
        })),
      ];

      const res = calculateFourWeekVolume(sets, muscleMap, '2026-11-25');
      const chest = res.muscles.find((m) => m.muscle === 'chest');
      expect(chest).toBeDefined();
      // Total = 12 + 14 + 16 + 18 = 60
      expect(chest?.fourWeekTotal).toBe(60);
      // Weekly average = 60 / 4 = 15
      expect(chest?.weeklyAverage).toBe(15);
      // Chest band is 12-20, so 15 is optimal
      expect(chest?.status).toBe('optimal');
      expect(chest?.targetWeeklyMin).toBe(12);
      expect(chest?.targetWeeklyMax).toBe(20);
    });

    it('marks muscle status as "above" when weekly average exceeds targetWeeklyMax', () => {
      // Chest max is 20 sets/week (80 in 4 weeks)
      const sets: TimedSetInput[] = Array.from({ length: 90 }, () => ({
        date: '2026-11-10',
        exercise: 'incline-db-press',
        rir: 1,
        isWarmup: false,
      }));

      const res = calculateFourWeekVolume(sets, muscleMap, '2026-11-25');
      const chest = res.muscles.find((m) => m.muscle === 'chest');
      expect(chest?.fourWeekTotal).toBe(90);
      expect(chest?.weeklyAverage).toBe(22.5);
      expect(chest?.status).toBe('above');
    });
  });

  // ─── 3. calculateBalanceRatios ─────────────────────────────────────────────
  describe('calculateBalanceRatios', () => {
    it('returns insufficient_data when set counts are below minimum threshold', () => {
      const counts = { chest: 1, lats: 1 };
      const res = calculateBalanceRatios(counts);
      expect(res.pushPull.status).toBe('insufficient_data');
      expect(res.pushPull.ratio).toBeNull();
      expect(res.quadHamstring.status).toBe('insufficient_data');
      expect(res.quadHamstring.ratio).toBeNull();
    });

    describe('Push / Pull ratio', () => {
      it('calculates balanced status when push / pull ratio is between 0.80 and 1.25', () => {
        // Push: chest (6) + side delts (4) + triceps (4) = 14
        // Pull: lats (6) + rear delts (4) + biceps (4) = 14
        // Ratio = 14 / 14 = 1.00
        const counts = {
          chest: 6,
          'side delts': 4,
          triceps: 4,
          lats: 6,
          'rear delts': 4,
          biceps: 4,
        };

        const res = calculateBalanceRatios(counts);
        expect(res.pushPull.pushSets).toBe(14);
        expect(res.pushPull.pullSets).toBe(14);
        expect(res.pushPull.ratio).toBe(1.0);
        expect(res.pushPull.status).toBe('balanced');
      });

      it('detects push_dominant when ratio exceeds 1.25', () => {
        // Push: 16, Pull: 10 -> ratio = 1.6
        const counts = {
          chest: 10,
          'side delts': 3,
          triceps: 3,
          lats: 6,
          'rear delts': 2,
          biceps: 2,
        };

        const res = calculateBalanceRatios(counts);
        expect(res.pushPull.ratio).toBe(1.6);
        expect(res.pushPull.status).toBe('push_dominant');
        expect(res.pushPull.suggestion).toMatch(/add pull volume/i);
      });

      it('detects pull_dominant when ratio is below 0.80', () => {
        // Push: 6, Pull: 10 -> ratio = 0.6
        const counts = {
          chest: 4,
          'side delts': 1,
          triceps: 1,
          lats: 6,
          'rear delts': 2,
          biceps: 2,
        };

        const res = calculateBalanceRatios(counts);
        expect(res.pushPull.ratio).toBe(0.6);
        expect(res.pushPull.status).toBe('pull_dominant');
      });
    });

    describe('Quad / Hamstring ratio', () => {
      it('calculates balanced status when quad / hamstring ratio is between 1.00 and 1.50', () => {
        // Quads: 8, Hamstrings: 6 -> 8 / 6 = 1.33
        const counts = {
          quads: 8,
          hamstrings: 6,
        };

        const res = calculateBalanceRatios(counts);
        expect(res.quadHamstring.quadSets).toBe(8);
        expect(res.quadHamstring.hamstringSets).toBe(6);
        expect(res.quadHamstring.ratio).toBe(1.33);
        expect(res.quadHamstring.status).toBe('balanced');
      });

      it('detects quad_dominant when ratio > 1.50', () => {
        // Quads: 12, Hamstrings: 6 -> ratio = 2.0
        const counts = {
          quads: 12,
          hamstrings: 6,
        };

        const res = calculateBalanceRatios(counts);
        expect(res.quadHamstring.ratio).toBe(2.0);
        expect(res.quadHamstring.status).toBe('quad_dominant');
        expect(res.quadHamstring.suggestion).toMatch(/hamstring volume/i);
      });

      it('detects hamstring_dominant when ratio < 1.00', () => {
        // Quads: 4, Hamstrings: 6 -> ratio = 0.67
        const counts = {
          quads: 4,
          hamstrings: 6,
        };

        const res = calculateBalanceRatios(counts);
        expect(res.quadHamstring.ratio).toBe(0.67);
        expect(res.quadHamstring.status).toBe('hamstring_dominant');
      });
    });
  });

  // ─── 4. calculateEffortAndBalance (Composite) ──────────────────────────────
  describe('calculateEffortAndBalance', () => {
    it('integrates effort share, 4-week volume, and balance ratios into a single report', () => {
      const muscleMap: Record<string, string> = {
        'incline-db-press': 'chest',
        'pull-up': 'lats',
        'bulgarian-split-squat': 'quads',
        'single-leg-rdl': 'hamstrings',
      };

      const sets: TimedSetInput[] = [
        { date: '2026-11-10', exercise: 'incline-db-press', rir: 1, isWarmup: false, reps: 10 },
        { date: '2026-11-10', exercise: 'pull-up', rir: 2, isWarmup: false, reps: 8 },
        {
          date: '2026-11-10',
          exercise: 'bulgarian-split-squat',
          rir: 1,
          isWarmup: false,
          reps: 12,
        },
        { date: '2026-11-10', exercise: 'single-leg-rdl', rir: 2, isWarmup: false, reps: 10 },
      ];

      const res = calculateEffortAndBalance({
        sets,
        exerciseMuscleMap: muscleMap,
        referenceDate: '2026-11-15',
      });

      expect(res.effortShare.totalWorkingSets).toBe(4);
      expect(res.effortShare.hardSets).toBe(4);
      expect(res.effortShare.hardSetPercentage).toBe(100);
      expect(res.fourWeekVolume.muscles).toHaveLength(11);
      expect(res.balanceRatios).toBeDefined();
    });
  });
});
