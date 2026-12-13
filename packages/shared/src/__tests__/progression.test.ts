import { calculateExerciseDetail } from '../exerciseDetail.js';
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { suggestNext, type ProgressionInput } from '../progression.js';

describe('Progression Engine (suggestNext)', () => {
  const baseDumbbellExercise = {
    slug: 'incline-db-press',
    name: 'Incline DB press',
    type: 'load' as const,
    increment: 2.5,
  };

  it.each(['weighted-pull-up', 'db-hip-thrust', 'weighted-crunch'])(
    'does not apply a dumbbell stall cap to %s',
    (exerciseSlug) => {
      const sessions = [1, 2, 3].map((i) => ({
        sessionId: String(i),
        date: '2026-11-0' + i,
        sets: [{ load: 15, reps: 8 }],
      }));
      const detail = calculateExerciseDetail({
        exerciseSlug,
        exerciseType: 'load',
        prescribedRestSec: 90,
        sessions,
      });
      expect(detail.stallInfo.isStalled).toBe(true);
      expect(detail.stallInfo.suggestions.join(' ')).not.toContain('15kg cap');
    },
  );
  it('keeps a zero increment at bodyweight and respects documented added-load progression', () => {
    const input: ProgressionInput = {
      exercise: { slug: 'push-up', name: 'Push-up', type: 'bodyweight', increment: 0 },
      targetSets: 1,
      targetRepMin: 8,
      targetRepMax: 12,
    };
    expect(suggestNext({ ...input, lastSessionSets: [{ reps: 12, rir: 1 }] }).action).toBe(
      'add_reps',
    );
    expect(
      suggestNext({ ...input, lastSessionSets: [{ load: 5, reps: 12, rir: 1 }] }).suggestedLoad,
    ).toBe(7.5);
    expect(
      suggestNext({
        ...input,
        exercise: { ...baseDumbbellExercise, increment: 0 },
        lastSessionSets: [{ load: 5, reps: 12, rir: 1 }],
      }).action,
    ).toBe('beat_reps');
  });
  it.each([14.9999, 14.999])('never steps past the last rung from %s', (load) => {
    expect(
      suggestNext({
        exercise: baseDumbbellExercise,
        targetSets: 1,
        targetRepMin: 8,
        targetRepMax: 12,
        lastSessionSets: [{ load, reps: 12, rir: 1 }],
      }).suggestedLoad,
    ).toBe(15);
  });
  it('does not infer a load from missing working weights', () => {
    expect(
      suggestNext({
        exercise: baseDumbbellExercise,
        targetSets: 1,
        targetRepMin: 8,
        targetRepMax: 12,
        lastSessionSets: [{ reps: 12, rir: 1 }],
      }).action,
    ).toBe('beat_reps');
  });
  it('suggests initial target when there is no prior session', () => {
    const input: ProgressionInput = {
      exercise: baseDumbbellExercise,
      targetSets: 4,
      targetRepMin: 12,
      targetRepMax: 20,
      lastSessionSets: [],
    };

    const result = suggestNext(input);
    expect(result.action).toBe('initial');
    expect(result.suggestedRepsMin).toBe(12);
    expect(result.suggestedRepsMax).toBe(20);
    expect(result.suggestedLoad).toBeUndefined();
    expect(result.reason).toContain('First session');
  });

  it('advances load by increment and resets reps to targetRepMin when all working sets hit targetRepMax at RIR <= 2', () => {
    const input: ProgressionInput = {
      exercise: baseDumbbellExercise,
      targetSets: 4,
      targetRepMin: 12,
      targetRepMax: 20,
      lastSessionSets: [
        { load: 10, reps: 20, rir: 1, isWarmup: false },
        { load: 10, reps: 20, rir: 2, isWarmup: false },
        { load: 10, reps: 20, rir: 1, isWarmup: false },
        { load: 10, reps: 20, rir: 0, isWarmup: false },
      ],
    };

    const result = suggestNext(input);
    expect(result.action).toBe('increase_load');
    expect(result.suggestedLoad).toBe(12.5);
    expect(result.suggestedRepsMin).toBe(12);
    expect(result.suggestedRepsMax).toBe(12);
    expect(result.reason).toContain('12.5kg');
    expect(result.reason).toContain('12');
  });

  it('suggests non-load progression when top of rep range is reached at the 15kg dumbbell cap', () => {
    const input: ProgressionInput = {
      exercise: baseDumbbellExercise,
      targetSets: 4,
      targetRepMin: 12,
      targetRepMax: 20,
      lastSessionSets: [
        { load: 15, reps: 20, rir: 1, isWarmup: false },
        { load: 15, reps: 20, rir: 1, isWarmup: false },
        { load: 15, reps: 20, rir: 2, isWarmup: false },
        { load: 15, reps: 20, rir: 1, isWarmup: false },
      ],
    };

    const result = suggestNext(input);
    expect(result.action).toBe('non_load_progression');
    expect(result.suggestedLoad).toBe(15);
    expect(result.reason).toContain('15kg cap');
  });

  it('keeps same load and targets beating last session total reps when sets fall short of targetRepMax', () => {
    const input: ProgressionInput = {
      exercise: baseDumbbellExercise,
      targetSets: 4,
      targetRepMin: 12,
      targetRepMax: 20,
      lastSessionSets: [
        { load: 12.5, reps: 18, rir: 1, isWarmup: false },
        { load: 12.5, reps: 16, rir: 2, isWarmup: false },
        { load: 12.5, reps: 14, rir: 1, isWarmup: false },
        { load: 12.5, reps: 13, rir: 0, isWarmup: false },
      ],
    };

    const result = suggestNext(input);
    expect(result.action).toBe('beat_reps');
    expect(result.suggestedLoad).toBe(12.5);
    expect(result.suggestedRepsMin).toBe(12);
    expect(result.suggestedRepsMax).toBe(20);
    // Total reps = 18 + 16 + 14 + 13 = 61
    expect(result.reason).toContain('61 total reps');
    expect(result.reason).toContain('12.5kg');
  });

  it('ignores warm-up sets when evaluating working set progression', () => {
    const input: ProgressionInput = {
      exercise: baseDumbbellExercise,
      targetSets: 2,
      targetRepMin: 8,
      targetRepMax: 12,
      lastSessionSets: [
        { load: 5, reps: 8, rir: 3, isWarmup: true }, // warm-up
        { load: 10, reps: 12, rir: 1, isWarmup: false },
        { load: 10, reps: 12, rir: 2, isWarmup: false },
      ],
    };

    const result = suggestNext(input);
    expect(result.action).toBe('increase_load');
    expect(result.suggestedLoad).toBe(12.5);
    expect(result.suggestedRepsMin).toBe(8);
  });

  it('advances load when top of rep range is reached at RIR 3+ (too light)', () => {
    const input: ProgressionInput = {
      exercise: baseDumbbellExercise,
      targetSets: 2,
      targetRepMin: 12,
      targetRepMax: 15,
      lastSessionSets: [
        { load: 10, reps: 15, rir: 1, isWarmup: false },
        { load: 10, reps: 15, rir: 3, isWarmup: false },
      ],
    };

    const result = suggestNext(input);
    expect(result.action).toBe('increase_load');
    expect(result.suggestedLoad).toBe(12.5);
    expect(result.suggestedRepsMin).toBe(12);
    expect(result.reason).toMatch(/RIR 3\+|too light|top of rep range/i);
  });

  it('follows the dumbbell load ladder including the 5.6kg pair (5 -> 5.6 -> 7.5)', () => {
    const at5 = suggestNext({
      exercise: baseDumbbellExercise,
      targetSets: 2,
      targetRepMin: 12,
      targetRepMax: 15,
      lastSessionSets: [
        { load: 5, reps: 15, rir: 1, isWarmup: false },
        { load: 5, reps: 15, rir: 2, isWarmup: false },
      ],
    });
    expect(at5.action).toBe('increase_load');
    expect(at5.suggestedLoad).toBe(5.6);

    const at56 = suggestNext({
      exercise: baseDumbbellExercise,
      targetSets: 2,
      targetRepMin: 12,
      targetRepMax: 15,
      lastSessionSets: [
        { load: 5.6, reps: 15, rir: 1, isWarmup: false },
        { load: 5.6, reps: 15, rir: 2, isWarmup: false },
      ],
    });
    expect(at56.action).toBe('increase_load');
    expect(at56.suggestedLoad).toBe(7.5);
  });

  it('steps weighted pull-up by 2.5kg without applying the 15kg dumbbell cap', () => {
    const weightedPullUp = {
      slug: 'weighted-pull-up',
      name: 'Weighted Pull-Up',
      type: 'load' as const,
      increment: 2.5,
    };

    const result = suggestNext({
      exercise: weightedPullUp,
      targetSets: 4,
      targetRepMin: 4,
      targetRepMax: 6,
      lastSessionSets: [
        { load: 15, reps: 6, rir: 1, isWarmup: false },
        { load: 15, reps: 6, rir: 2, isWarmup: false },
        { load: 15, reps: 6, rir: 1, isWarmup: false },
        { load: 15, reps: 6, rir: 2, isWarmup: false },
      ],
    });

    expect(result.action).toBe('increase_load');
    expect(result.suggestedLoad).toBe(17.5);
  });

  it('never suggests load increase when completed working sets < targetSets', () => {
    const result = suggestNext({
      exercise: baseDumbbellExercise,
      targetSets: 4,
      targetRepMin: 12,
      targetRepMax: 20,
      lastSessionSets: [
        { load: 10, reps: 20, rir: 1, isWarmup: false },
        { load: 10, reps: 20, rir: 1, isWarmup: false },
      ],
    });

    expect(result.action).toBe('beat_reps');
    expect(result.suggestedLoad).toBe(10);
    expect(result.reason).toMatch(/incomplete|2\/4/i);
  });

  it('ignores soft-deleted and skipped sets', () => {
    const result = suggestNext({
      exercise: baseDumbbellExercise,
      targetSets: 2,
      targetRepMin: 12,
      targetRepMax: 15,
      lastSessionSets: [
        { load: 10, reps: 15, rir: 1, isWarmup: false, deletedAt: '2026-11-01T00:00:00Z' },
        { load: 10, reps: 15, rir: 1, isWarmup: false, status: 'skipped' as const },
      ],
    });

    expect(result.action).toBe('initial');
  });

  it('always returns a non-empty reason and valid rep bounds (fast-check)', () => {
    const setArb = fc.record({
      load: fc.option(fc.float({ min: 0, max: 100, noNaN: true }), { nil: undefined }),
      reps: fc.option(fc.integer({ min: 0, max: 30 }), { nil: undefined }),
      rir: fc.option(fc.integer({ min: 0, max: 5 }), { nil: undefined }),
      isWarmup: fc.boolean(),
      status: fc.constantFrom('done' as const, 'skipped' as const),
    });

    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 6 }),
        fc.integer({ min: 4, max: 12 }),
        fc.integer({ min: 12, max: 25 }),
        fc.array(setArb, { maxLength: 8 }),
        (targetSets, repMin, repMax, lastSessionSets) => {
          const res = suggestNext({
            exercise: baseDumbbellExercise,
            targetSets,
            targetRepMin: repMin,
            targetRepMax: repMax,
            lastSessionSets,
          });
          expect(res.reason.length).toBeGreaterThan(0);
          expect(res.suggestedRepsMin).toBeLessThanOrEqual(res.suggestedRepsMax);
        },
      ),
    );
  });

  it('handles bodyweight exercise progression (Pull-ups) by advancing reps or added load', () => {
    const pullUpExercise = {
      slug: 'pull-up',
      name: 'Pull-up',
      type: 'bodyweight' as const,
      increment: 2.5,
    };

    const input: ProgressionInput = {
      exercise: pullUpExercise,
      targetSets: 4,
      targetRepMin: 6,
      targetRepMax: 10,
      lastSessionSets: [
        { reps: 10, rir: 1, isWarmup: false },
        { reps: 10, rir: 2, isWarmup: false },
        { reps: 10, rir: 1, isWarmup: false },
        { reps: 10, rir: 1, isWarmup: false },
      ],
    };

    const result = suggestNext(input);
    expect(['increase_load', 'add_reps']).toContain(result.action);
    expect(result.reason).toMatch(/top of rep range|added load|backpack/i);
  });
});
