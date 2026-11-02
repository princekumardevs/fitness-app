import { describe, it, expect } from 'vitest';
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

  it('filters out warmup sets and non-hard sets (RIR > 2)', () => {
    const sets = [
      // Hard set (RIR 1, not warmup)
      { exercise: 'incline-db-press', rir: 1, isWarmup: false },
      // Warmup set (ignored)
      { exercise: 'incline-db-press', rir: 1, isWarmup: true },
      // RIR 3 set (ignored, not a hard set)
      { exercise: 'incline-db-press', rir: 3, isWarmup: false },
      // Missing RIR (ignored)
      { exercise: 'incline-db-press', isWarmup: false },
    ];

    const summary = calculateWeeklyVolume(sets, muscleMap);
    const chest = summary.muscles.find((m) => m.muscle === 'chest') as MuscleVolume;

    expect(chest.hardSets).toBe(1);
    expect(summary.totalHardSets).toBe(1);
  });

  it('aggregates multiple exercises mapping to the same primary muscle', () => {
    const sets = [
      { exercise: 'incline-db-press', rir: 2, isWarmup: false },
      { exercise: 'incline-db-press', rir: 1, isWarmup: false },
      { exercise: 'deficit-push-up', rir: 0, isWarmup: false },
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

