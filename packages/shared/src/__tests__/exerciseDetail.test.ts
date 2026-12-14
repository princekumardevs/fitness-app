import { describe, it, expect } from 'vitest';
import {
  findBestSet,
  calculateRepsAtLoadOverTime,
  calculateVolumeTrend,
  calculateWeightedPullUp1RM,
  detectExerciseStall,
  calculateFatigueProfile,
  calculateRestAdherence,
  calculateExerciseDetail,
  type ExerciseSessionInput,
} from '../exerciseDetail.js';

describe('Exercise Detail Pure Functions', () => {
  // ─── 1. findBestSet ────────────────────────────────────────────────────────
  describe('findBestSet', () => {
    it('returns null when sessions are empty', () => {
      expect(findBestSet([])).toBeNull();
    });

    it('returns null when sessions only contain warmup sets', () => {
      const sessions: ExerciseSessionInput[] = [
        {
          sessionId: 's1',
          date: '2026-11-01',
          sets: [{ load: 10, reps: 10, isWarmup: true }],
        },
      ];
      expect(findBestSet(sessions)).toBeNull();
    });

    it('finds best set based on highest estimated 1RM for loaded sets', () => {
      const sessions: ExerciseSessionInput[] = [
        {
          sessionId: 's1',
          date: '2026-11-01',
          sets: [
            { load: 10, reps: 12, isWarmup: false, rir: 2 }, // 1RM = 10 * 1.4 = 14
            { load: 12.5, reps: 10, isWarmup: false, rir: 1 }, // 1RM = 12.5 * (1 + 10/30) = 16.7
          ],
        },
        {
          sessionId: 's2',
          date: '2026-11-08',
          sets: [
            { load: 15, reps: 8, isWarmup: false, rir: 1 }, // 1RM = 15 * (1 + 8/30) = 19
          ],
        },
      ];

      const best = findBestSet(sessions);
      expect(best).not.toBeNull();
      expect(best?.load).toBe(15);
      expect(best?.reps).toBe(8);
      expect(best?.date).toBe('2026-11-08');
      expect(best?.estimated1RM).toBe(19);
    });

    it('finds best set for bodyweight sets (load = 0 or undefined) based on reps', () => {
      const sessions: ExerciseSessionInput[] = [
        {
          sessionId: 's1',
          date: '2026-11-01',
          sets: [
            { load: 0, reps: 8, isWarmup: false },
            { reps: 10, isWarmup: false },
          ],
        },
        {
          sessionId: 's2',
          date: '2026-11-05',
          sets: [{ reps: 12, isWarmup: false, rir: 1 }],
        },
      ];

      const best = findBestSet(sessions);
      expect(best?.reps).toBe(12);
      expect(best?.date).toBe('2026-11-05');
    });

    // ─── estimated1RM cap boundary tests ──────────────────────────────────────

    it('populates estimated1RM when the best set has exactly 10 reps', () => {
      const sessions: ExerciseSessionInput[] = [
        {
          sessionId: 's1',
          date: '2026-11-01',
          // 20kg × 10 → Epley: 20 * (1 + 10/30) ≈ 26.7
          sets: [{ load: 20, reps: 10, isWarmup: false }],
        },
      ];

      const best = findBestSet(sessions);
      expect(best).not.toBeNull();
      expect(best?.reps).toBe(10);
      expect(best?.estimated1RM).toBeDefined();
      expect(best?.estimated1RM).toBeCloseTo(26.7, 1);
    });

    it('leaves estimated1RM undefined when the best set has 11 reps', () => {
      const sessions: ExerciseSessionInput[] = [
        {
          sessionId: 's1',
          date: '2026-11-01',
          sets: [{ load: 20, reps: 11, isWarmup: false }],
        },
      ];

      const best = findBestSet(sessions);
      expect(best).not.toBeNull();
      expect(best?.reps).toBe(11);
      expect(best?.estimated1RM).toBeUndefined();
    });

    it('chooses the set with the highest Epley score even if >10 reps, but hides estimated1RM', () => {
      // 20kg × 15 Epley = 30.0; 20kg × 10 Epley ≈ 26.7 → 15-rep set wins scoring
      const sessions: ExerciseSessionInput[] = [
        {
          sessionId: 's1',
          date: '2026-11-01',
          sets: [
            { load: 20, reps: 10, isWarmup: false },
            { load: 20, reps: 15, isWarmup: false },
          ],
        },
      ];

      const best = findBestSet(sessions);
      expect(best?.reps).toBe(15);
      expect(best?.estimated1RM).toBeUndefined();
    });
  });

  // ─── 2. calculateRepsAtLoadOverTime ─────────────────────────────────────────
  describe('calculateRepsAtLoadOverTime', () => {
    it('returns empty array when no sessions provided', () => {
      expect(calculateRepsAtLoadOverTime([])).toEqual([]);
    });

    it('groups working sets by load and tracks reps over chronological sessions', () => {
      const sessions: ExerciseSessionInput[] = [
        {
          sessionId: 's1',
          date: '2026-11-01',
          sets: [
            { load: 12.5, reps: 10, isWarmup: false },
            { load: 12.5, reps: 9, isWarmup: false },
            { load: 15, reps: 6, isWarmup: false },
          ],
        },
        {
          sessionId: 's2',
          date: '2026-11-08',
          sets: [
            { load: 12.5, reps: 12, isWarmup: false },
            { load: 12.5, reps: 11, isWarmup: false },
          ],
        },
      ];

      const result = calculateRepsAtLoadOverTime(sessions);
      expect(result).toHaveLength(2); // load 12.5 and load 15

      const load12_5 = result.find((g) => g.load === 12.5);
      expect(load12_5).toBeDefined();
      expect(load12_5?.history).toHaveLength(2);
      expect(load12_5?.history[0]?.reps).toEqual([10, 9]);
      expect(load12_5?.history[0]?.maxReps).toBe(10);
      expect(load12_5?.history[0]?.totalReps).toBe(19);
      expect(load12_5?.history[1]?.reps).toEqual([12, 11]);
      expect(load12_5?.history[1]?.maxReps).toBe(12);
    });
  });

  // ─── 3. calculateVolumeTrend ───────────────────────────────────────────────
  describe('calculateVolumeTrend', () => {
    it('returns empty array for empty input', () => {
      expect(calculateVolumeTrend([])).toEqual([]);
    });

    it('calculates total volume (load * reps) per session, ignoring warmups', () => {
      const sessions: ExerciseSessionInput[] = [
        {
          sessionId: 's1',
          date: '2026-11-01',
          sets: [
            { load: 10, reps: 10, isWarmup: true }, // ignored
            { load: 12.5, reps: 10, isWarmup: false }, // 125
            { load: 12.5, reps: 8, isWarmup: false }, // 100
          ],
        },
        {
          sessionId: 's2',
          date: '2026-11-08',
          sets: [
            { load: 15, reps: 8, isWarmup: false }, // 120
            { load: 15, reps: 8, isWarmup: false }, // 120
          ],
        },
      ];

      const trend = calculateVolumeTrend(sessions);
      expect(trend).toHaveLength(2);
      expect(trend[0]?.totalVolume).toBe(225);
      expect(trend[0]?.totalReps).toBe(18);
      expect(trend[0]?.totalSets).toBe(2);
      expect(trend[1]?.totalVolume).toBe(240);
      expect(trend[1]?.totalReps).toBe(16);
    });

    it('handles bodyweight exercises by using reps as volume when load is 0 or null', () => {
      const sessions: ExerciseSessionInput[] = [
        {
          sessionId: 's1',
          date: '2026-11-01',
          sets: [
            { load: 0, reps: 8, isWarmup: false },
            { reps: 7, isWarmup: false },
          ],
        },
      ];

      const trend = calculateVolumeTrend(sessions, 'bodyweight');
      expect(trend[0]?.totalVolume).toBe(15);
      expect(trend[0]?.totalReps).toBe(15);
    });
  });

  // ─── 4. calculateWeightedPullUp1RM ─────────────────────────────────────────
  describe('calculateWeightedPullUp1RM', () => {
    it('returns null when bodyweight is missing, 0, or negative', () => {
      expect(calculateWeightedPullUp1RM(0, 10, 8)).toBeNull();
      expect(calculateWeightedPullUp1RM(-70, 10, 8)).toBeNull();
    });

    it('calculates 1RM for bodyweight pull-up (0 added load)', () => {
      // 70kg bodyweight, 0 added, 10 reps
      // 1RM = 70 * (1 + 10/30) = 70 * 1.3333 = 93.3 kg
      const res = calculateWeightedPullUp1RM(70, 0, 10);
      expect(res).not.toBeNull();
      expect(res?.effectiveLoad).toBe(70);
      expect(res?.total1RM).toBe(93.3);
      expect(res?.added1RM).toBe(23.3); // 93.3 - 70
    });

    it('calculates 1RM for weighted pull-up (added load)', () => {
      // 70kg bodyweight, 15kg added load = 85kg total
      // 8 reps: 85 * (1 + 8/30) = 85 * 1.2667 = 107.7 kg total
      const res = calculateWeightedPullUp1RM(70, 15, 8);
      expect(res?.effectiveLoad).toBe(85);
      expect(res?.total1RM).toBe(107.7);
      expect(res?.added1RM).toBe(37.7);
    });

    it('returns exact effective load for 1 rep', () => {
      const res = calculateWeightedPullUp1RM(75, 20, 1);
      expect(res?.total1RM).toBe(95);
      expect(res?.added1RM).toBe(20);
    });
  });

  // ─── 5. detectExerciseStall ─────────────────────────────────────────────────
  describe('detectExerciseStall', () => {
    it('returns isStalled: false with insufficient data reason when fewer than 3 sessions', () => {
      const sessions: ExerciseSessionInput[] = [
        { sessionId: 's1', date: '2026-11-01', sets: [{ load: 12.5, reps: 10 }] },
        { sessionId: 's2', date: '2026-11-08', sets: [{ load: 12.5, reps: 10 }] },
      ];

      const res = detectExerciseStall(sessions, { type: 'load', currentLoad: 12.5 });
      expect(res.isStalled).toBe(false);
      expect(res.sessionsChecked).toBe(2);
      expect(res.reason).toMatch(/at least 3/i);
    });

    it('detects stall when load and top reps remain identical or decrease over 3 sessions', () => {
      const sessions: ExerciseSessionInput[] = [
        { sessionId: 's1', date: '2026-11-01', sets: [{ load: 12.5, reps: 10, isWarmup: false }] },
        { sessionId: 's2', date: '2026-11-08', sets: [{ load: 12.5, reps: 10, isWarmup: false }] },
        { sessionId: 's3', date: '2026-11-15', sets: [{ load: 12.5, reps: 10, isWarmup: false }] },
      ];

      const res = detectExerciseStall(sessions, { type: 'load', currentLoad: 12.5 });
      expect(res.isStalled).toBe(true);
      expect(res.sessionsChecked).toBe(3);
      expect(res.suggestions.length).toBeGreaterThan(0);
      expect(
        res.suggestions.some((s) => s.includes('micro-load') || s.includes('working set')),
      ).toBe(true);
    });

    it('gives dumbbell cap specific suggestion when load >= 15kg', () => {
      const sessions: ExerciseSessionInput[] = [
        { sessionId: 's1', date: '2026-11-01', sets: [{ load: 15, reps: 12, isWarmup: false }] },
        { sessionId: 's2', date: '2026-11-08', sets: [{ load: 15, reps: 12, isWarmup: false }] },
        { sessionId: 's3', date: '2026-11-15', sets: [{ load: 15, reps: 12, isWarmup: false }] },
      ];

      const res = detectExerciseStall(sessions, { type: 'load', currentLoad: 15 });
      expect(res.isStalled).toBe(true);
      expect(
        res.suggestions.some(
          (s) => s.includes('15kg cap') || s.includes('pause') || s.includes('eccentric'),
        ),
      ).toBe(true);
    });

    it('gives bodyweight specific suggestions for bodyweight exercises', () => {
      const sessions: ExerciseSessionInput[] = [
        { sessionId: 's1', date: '2026-11-01', sets: [{ reps: 8, isWarmup: false }] },
        { sessionId: 's2', date: '2026-11-08', sets: [{ reps: 8, isWarmup: false }] },
        { sessionId: 's3', date: '2026-11-15', sets: [{ reps: 8, isWarmup: false }] },
      ];

      const res = detectExerciseStall(sessions, { type: 'bodyweight' });
      expect(res.isStalled).toBe(true);
      expect(
        res.suggestions.some(
          (s) => s.includes('load') || s.includes('backpack') || s.includes('belt'),
        ),
      ).toBe(true);
    });

    it('returns isStalled: false when reps are actively progressing', () => {
      const sessions: ExerciseSessionInput[] = [
        { sessionId: 's1', date: '2026-11-01', sets: [{ load: 12.5, reps: 9, isWarmup: false }] },
        { sessionId: 's2', date: '2026-11-08', sets: [{ load: 12.5, reps: 10, isWarmup: false }] },
        { sessionId: 's3', date: '2026-11-15', sets: [{ load: 12.5, reps: 11, isWarmup: false }] },
      ];

      const res = detectExerciseStall(sessions, { type: 'load', currentLoad: 12.5 });
      expect(res.isStalled).toBe(false);
      expect(res.reason).toMatch(/progressing/i);
    });
  });

  // ─── 6. calculateFatigueProfile ────────────────────────────────────────────
  describe('calculateFatigueProfile', () => {
    it('returns empty array when no sessions provided', () => {
      expect(calculateFatigueProfile([])).toEqual([]);
    });

    it('flags resilient rating when rep drop is <= 15%', () => {
      // 10 reps -> 9 reps = 1 rep drop (10% drop)
      const sessions: ExerciseSessionInput[] = [
        {
          sessionId: 's1',
          date: '2026-11-01',
          sets: [
            { load: 12.5, reps: 10, isWarmup: false },
            { load: 12.5, reps: 10, isWarmup: false },
            { load: 12.5, reps: 9, isWarmup: false },
          ],
        },
      ];

      const profile = calculateFatigueProfile(sessions);
      expect(profile).toHaveLength(1);
      expect(profile[0]?.firstSetReps).toBe(10);
      expect(profile[0]?.lastSetReps).toBe(9);
      expect(profile[0]?.repDrop).toBe(1);
      expect(profile[0]?.dropPercentage).toBe(10);
      expect(profile[0]?.rating).toBe('resilient');
    });

    it('flags moderate rating when rep drop is between 15% and 35%', () => {
      // 10 reps -> 7 reps = 3 drop (30% drop)
      const sessions: ExerciseSessionInput[] = [
        {
          sessionId: 's1',
          date: '2026-11-01',
          sets: [
            { load: 12.5, reps: 10, isWarmup: false },
            { load: 12.5, reps: 7, isWarmup: false },
          ],
        },
      ];

      const profile = calculateFatigueProfile(sessions);
      expect(profile[0]?.dropPercentage).toBe(30);
      expect(profile[0]?.rating).toBe('moderate');
    });

    it('flags high_fatigue rating when rep drop exceeds 35%', () => {
      // 12 reps -> 6 reps = 50% drop
      const sessions: ExerciseSessionInput[] = [
        {
          sessionId: 's1',
          date: '2026-11-01',
          sets: [
            { load: 12.5, reps: 12, isWarmup: false },
            { load: 12.5, reps: 6, isWarmup: false },
          ],
        },
      ];

      const profile = calculateFatigueProfile(sessions);
      expect(profile[0]?.dropPercentage).toBe(50);
      expect(profile[0]?.rating).toBe('high_fatigue');
    });

    it('skips sessions with fewer than 2 working sets', () => {
      const sessions: ExerciseSessionInput[] = [
        {
          sessionId: 's1',
          date: '2026-11-01',
          sets: [{ load: 12.5, reps: 10, isWarmup: false }],
        },
      ];

      const profile = calculateFatigueProfile(sessions);
      expect(profile).toHaveLength(0);
    });
  });

  // ─── 7. calculateRestAdherence ─────────────────────────────────────────────
  describe('calculateRestAdherence', () => {
    it('returns no_data when no set interval data is available', () => {
      const res = calculateRestAdherence([], 90);
      expect(res.status).toBe('no_data');
      expect(res.adherencePercentage).toBeNull();
      expect(res.averageActualRestSec).toBeNull();
      expect(res.prescribedRestSec).toBe(90);
    });

    it('calculates on_target when average rest is close to prescribed rest (within 20s or >=80%)', () => {
      // Prescribed: 90s. Actual intervals: [85, 95] -> avg 90s
      const intervals = [85, 95];
      const res = calculateRestAdherence(intervals, 90);
      expect(res.status).toBe('on_target');
      expect(res.averageActualRestSec).toBe(90);
      expect(res.adherencePercentage).toBe(100);
    });

    it('calculates rushing when average rest is significantly below prescribed (>30s under)', () => {
      // Prescribed 90s, actual intervals: [40, 50] -> avg 45s
      const intervals = [40, 50];
      const res = calculateRestAdherence(intervals, 90);
      expect(res.status).toBe('rushing');
      expect(res.averageActualRestSec).toBe(45);
      expect(res.adherencePercentage).toBe(50);
    });

    it('calculates resting_too_long when average rest exceeds prescribed by >60s', () => {
      // Prescribed 90s, actual intervals: [160, 180] -> avg 170s
      const intervals = [160, 180];
      const res = calculateRestAdherence(intervals, 90);
      expect(res.status).toBe('resting_too_long');
      expect(res.averageActualRestSec).toBe(170);
    });
  });

  // ─── 8. calculateExerciseDetail (Composite) ─────────────────────────────────
  describe('calculateExerciseDetail', () => {
    it('bundles all exercise detail calculations into a coherent report', () => {
      const sessions: ExerciseSessionInput[] = [
        {
          sessionId: 's1',
          date: '2026-11-01',
          sets: [
            { load: 12.5, reps: 10, isWarmup: false, updatedAt: '2026-11-01T10:00:00.000Z' },
            { load: 12.5, reps: 9, isWarmup: false, updatedAt: '2026-11-01T10:01:30.000Z' }, // 90s
          ],
        },
      ];

      const detail = calculateExerciseDetail({
        exerciseSlug: 'incline-db-press',
        exerciseType: 'load',
        prescribedRestSec: 90,
        sessions,
        userBodyweightKg: 70,
      });

      expect(detail.bestSet).not.toBeNull();
      expect(detail.volumeTrend).toHaveLength(1);
      expect(detail.repsAtLoad).toHaveLength(1);
      expect(detail.fatigueProfile).toHaveLength(1);
      expect(detail.restAdherence.averageActualRestSec).toBe(90);
      expect(detail.stallInfo.isStalled).toBe(false);
      expect(detail.pullUp1RM).toBeNull(); // not a pull-up
    });

    it('calculates pullUp1RM when exerciseSlug is pull-up and bodyweight is provided', () => {
      const sessions: ExerciseSessionInput[] = [
        {
          sessionId: 's1',
          date: '2026-11-01',
          sets: [{ load: 10, reps: 8, isWarmup: false }],
        },
      ];

      const detail = calculateExerciseDetail({
        exerciseSlug: 'pull-up',
        exerciseType: 'bodyweight',
        prescribedRestSec: 120,
        sessions,
        userBodyweightKg: 70,
      });

      expect(detail.pullUp1RM).not.toBeNull();
      expect(detail.pullUp1RM?.effectiveLoad).toBe(80);
    });
  });
});

it('does not estimate weighted pull-up 1RM beyond ten reps', () => {
  expect(calculateWeightedPullUp1RM(70, 5, 11)).toBeNull();
});
