import { calculateFourWeekVolume } from '../effortBalance.js';
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  DEFAULT_VOLUME_BANDS,
  getWeekRange,
  calculateWeeklyVolume,
  type MuscleVolume,
} from '../volume.js';

describe('Weekly Volume – getWeekRange', () => {
  it('computes correct Monday to Sunday week range for a mid-week date', () => {
    // 2026-11-04 is a Wednesday
    const range = getWeekRange('2026-11-04');
    expect(range.weekStart).toBe('2026-11-02');
    expect(range.weekEnd).toBe('2026-11-08');
  });

  it('computes correct Monday to Sunday week range for Monday itself', () => {
    const range = getWeekRange('2026-11-02');
    expect(range.weekStart).toBe('2026-11-02');
    expect(range.weekEnd).toBe('2026-11-08');
  });

  it('computes correct Monday to Sunday week range for Sunday', () => {
    // 2026-11-08 is Sunday
    const range = getWeekRange('2026-11-08');
    expect(range.weekStart).toBe('2026-11-02');
    expect(range.weekEnd).toBe('2026-11-08');
  });
});

describe('Weekly Volume – calculateWeeklyVolume', () => {
  const muscleMap: Record<string, string> = {
    'incline-db-press': 'chest',
    'deficit-push-up': 'chest',
    'pull-up': 'lats',
    'two-arm-row': 'lats',
    'lateral-raise': 'side delts',
    'rear-delt-fly': 'rear delts',
    'db-skullcrusher': 'triceps',
    'standing-db-curl': 'biceps',
    'bulgarian-split-squat': 'quads',
    'single-leg-rdl': 'hamstrings',
    'db-hip-thrust': 'glutes',
    'single-leg-calf-raise': 'calves',
    'lying-leg-raise': 'abs',
  };

  it('returns all 11 default muscle groups with 0 hard sets and "below" status when no sets logged', () => {
    const summary = calculateWeeklyVolume([], muscleMap);

    expect(summary.totalHardSets).toBe(0);
    expect(summary.muscles).toHaveLength(11);

    const chest = summary.muscles.find((m) => m.muscle === 'chest');
    expect(chest).toBeDefined();
    expect(chest?.hardSets).toBe(0);
    expect(chest?.targetMin).toBe(12);
    expect(chest?.targetMax).toBe(20);
    expect(chest?.status).toBe('below');
  });

  it('filters out warmup sets and non-hard sets (RIR > 2, skipped, planned, soft-deleted, reps < 1)', () => {
    const sets = [
      // Hard set (RIR 1, not warmup, reps >= 1)
      { exercise: 'incline-db-press', reps: 10, rir: 1, isWarmup: false },
      // Warmup set (ignored)
      { exercise: 'incline-db-press', reps: 10, rir: 1, isWarmup: true },
      // RIR 3 set (ignored, not a hard set)
      { exercise: 'incline-db-press', reps: 10, rir: 3, isWarmup: false },
      // Missing RIR (ignored)
      { exercise: 'incline-db-press', reps: 10, isWarmup: false },
      // Skipped set (ignored)
      {
        exercise: 'incline-db-press',
        reps: 10,
        rir: 1,
        isWarmup: false,
        status: 'skipped' as const,
      },
      // Planned set (ignored)
      {
        exercise: 'incline-db-press',
        reps: 10,
        rir: 1,
        isWarmup: false,
        status: 'planned' as const,
      },
      // Soft-deleted set (ignored)
      {
        exercise: 'incline-db-press',
        reps: 10,
        rir: 1,
        isWarmup: false,
        deletedAt: '2026-11-01T10:00:00Z',
      },
      // Zero reps (ignored)
      { exercise: 'incline-db-press', reps: 0, rir: 1, isWarmup: false },
      // Missing reps (ignored)
      { exercise: 'incline-db-press', rir: 1, isWarmup: false },
    ];

    const summary = calculateWeeklyVolume(sets, muscleMap);
    const chest = summary.muscles.find((m) => m.muscle === 'chest') as MuscleVolume;

    expect(chest.hardSets).toBe(1);
    expect(summary.totalHardSets).toBe(1);
  });

  it('hardSets never exceeds total input sets and equals sum of muscle hardSets (fast-check)', () => {
    const setArb = fc.record({
      exercise: fc.constantFrom('incline-db-press', 'pull-up', 'bulgarian-split-squat'),
      reps: fc.option(fc.integer({ min: 0, max: 30 }), { nil: undefined }),
      rir: fc.option(fc.integer({ min: 0, max: 5 }), { nil: undefined }),
      isWarmup: fc.boolean(),
      status: fc.constantFrom('done' as const, 'skipped' as const, 'planned' as const),
      deletedAt: fc.option(fc.constant('2026-11-01T00:00:00Z'), { nil: undefined }),
    });

    fc.assert(
      fc.property(fc.array(setArb, { maxLength: 50 }), (sets) => {
        const summary = calculateWeeklyVolume(sets, muscleMap);
        const sumMuscles = summary.muscles.reduce((acc, m) => acc + m.hardSets, 0);
        expect(summary.totalHardSets).toBe(sumMuscles);
        expect(summary.totalHardSets).toBeLessThanOrEqual(sets.length);
        expect(summary.totalHardSets).toBeGreaterThanOrEqual(0);
      }),
    );
  });

  it('aggregates multiple exercises mapping to the same primary muscle', () => {
    const sets = [
      { exercise: 'incline-db-press', reps: 12, rir: 2, isWarmup: false },
      { exercise: 'incline-db-press', reps: 10, rir: 1, isWarmup: false },
      { exercise: 'deficit-push-up', reps: 15, rir: 0, isWarmup: false },
    ];

    const summary = calculateWeeklyVolume(sets, muscleMap);
    const chest = summary.muscles.find((m) => m.muscle === 'chest') as MuscleVolume;

    expect(chest.hardSets).toBe(3);
    expect(summary.totalHardSets).toBe(3);
  });

  it('classifies status as "optimal" when hard sets fall within target range', () => {
    // Chest target is 12-20
    const sets = Array.from({ length: 14 }, () => ({
      exercise: 'incline-db-press',
      reps: 12,
      rir: 1,
      isWarmup: false,
    }));

    const summary = calculateWeeklyVolume(sets, muscleMap);
    const chest = summary.muscles.find((m) => m.muscle === 'chest') as MuscleVolume;

    expect(chest.hardSets).toBe(14);
    expect(chest.status).toBe('optimal');
  });

  it('classifies status as "above" when hard sets exceed target maximum', () => {
    // Chest max is 20
    const sets = Array.from({ length: 22 }, () => ({
      exercise: 'incline-db-press',
      reps: 12,
      rir: 1,
      isWarmup: false,
    }));

    const summary = calculateWeeklyVolume(sets, muscleMap);
    const chest = summary.muscles.find((m) => m.muscle === 'chest') as MuscleVolume;

    expect(chest.hardSets).toBe(22);
    expect(chest.status).toBe('above');
  });

  it('respects custom target bands when provided', () => {
    const customBands = {
      ...DEFAULT_VOLUME_BANDS,
      chest: { min: 4, max: 8 },
    };

    const sets = Array.from({ length: 6 }, () => ({
      exercise: 'incline-db-press',
      reps: 12,
      rir: 1,
      isWarmup: false,
    }));

    const summary = calculateWeeklyVolume(sets, muscleMap, customBands);
    const chest = summary.muscles.find((m) => m.muscle === 'chest') as MuscleVolume;

    expect(chest.hardSets).toBe(6);
    expect(chest.targetMin).toBe(4);
    expect(chest.targetMax).toBe(8);
    expect(chest.status).toBe('optimal');
  });
});

it('counts untargeted primary muscles without inventing a target', () => {
  const sets = [{ date: '2026-11-08', exercise: 'shrug', reps: 10, rir: 2 }];
  const map = { shrug: 'traps' };
  const week = calculateWeeklyVolume(sets, map, undefined, '2026-11-02');
  const month = calculateFourWeekVolume(sets, map, '2026-11-02');
  expect(week.totalHardSets).toBe(1);
  expect(week.muscles).toContainEqual({
    muscle: 'traps',
    hardSets: 1,
    status: 'unrated',
    targetMin: null,
    targetMax: null,
  });
  expect(month.muscles).toContainEqual({
    muscle: 'traps',
    fourWeekTotal: 1,
    weeklyAverage: 0.3,
    status: 'unrated',
    targetWeeklyMin: null,
    targetWeeklyMax: null,
  });
});
