import { describe, it, expect } from 'vitest';
import { suggestNext, type ProgressionInput } from '../progression.js';

describe('Progression Engine (suggestNext)', () => {
  const baseDumbbellExercise = {
    slug: 'incline-db-press',
    name: 'Incline DB press',
    type: 'load' as const,
    increment: 2.5,
  };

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

  it('does not advance load if RIR was 3+ (not a hard set)', () => {
    const input: ProgressionInput = {
      exercise: baseDumbbellExercise,
      targetSets: 2,
      targetRepMin: 12,
      targetRepMax: 15,
      lastSessionSets: [
        { load: 10, reps: 15, rir: 1, isWarmup: false },
        { load: 10, reps: 15, rir: 3, isWarmup: false }, // RIR 3 is not <= 2
      ],
    };

    const result = suggestNext(input);
    expect(result.action).toBe('beat_reps');
    expect(result.suggestedLoad).toBe(10);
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
