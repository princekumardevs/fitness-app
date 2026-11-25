import { describe, it, expect } from 'vitest';
import { calculateWeeklyVolume } from '../volume.js';
import { suggestNext, type ProgressionInput } from '../progression.js';
import { evaluateDeload, type DeloadSession } from '../deload.js';
import {
  calculateAdherence,
  checkPainSkipWarnings,
  suggestExerciseAlternative,
  type AdherenceSessionInput,
  type PainLogItem,
} from '../adherence.js';
import type { IExercise } from '../types.js';

describe('Rules: Volume with Skips', () => {
  const muscleMap = {
    'bench-press': 'chest',
    'incline-dumbbell-press': 'chest',
    'pull-up': 'lats',
  };

  it('skipped sets, exercises and days never count as hard sets or toward weekly volume', () => {
    const sets = [
      // Completed hard set -> should count
      { exercise: 'bench-press', reps: 10, rir: 1, isWarmup: false, status: 'done' as const },
      // Skipped set with RIR <= 2 -> should NOT count
      { exercise: 'bench-press', reps: 10, rir: 1, isWarmup: false, status: 'skipped' as const },
      // Skipped exercise sets -> should NOT count
      {
        exercise: 'incline-dumbbell-press',
        reps: 10,
        rir: 2,
        isWarmup: false,
        status: 'skipped' as const,
      },
      // Warmup -> should NOT count
      { exercise: 'bench-press', reps: 10, rir: 0, isWarmup: true, status: 'done' as const },
      // Another completed hard set
      { exercise: 'pull-up', reps: 10, rir: 2, isWarmup: false, status: 'done' as const },
    ];

    const volume = calculateWeeklyVolume(sets, muscleMap);
    const chest = volume.muscles.find((m) => m.muscle === 'chest');
    const lats = volume.muscles.find((m) => m.muscle === 'lats');

    expect(chest?.hardSets).toBe(1);
    expect(lats?.hardSets).toBe(1);
    expect(volume.totalHardSets).toBe(2);
  });
});

describe('Rules: Progression Engine with Skips', () => {
  const exercise = {
    slug: 'bench-press',
    name: 'Bench Press',
    type: 'load' as const,
    increment: 2.5,
  };

  it('ignores skipped work and does not suggest a change based on a session that has skips', () => {
    // Target sets: 3 x 8-12
    // Even if 2 sets hit max reps (12), but the 3rd set was skipped:
    const inputWithSkippedSet: ProgressionInput = {
      exercise,
      targetSets: 3,
      targetRepMin: 8,
      targetRepMax: 12,
      lastSessionSets: [
        { load: 15, reps: 12, rir: 1, isWarmup: false, status: 'done' },
        { load: 15, reps: 12, rir: 2, isWarmup: false, status: 'done' },
        { load: 15, reps: 0, rir: undefined, isWarmup: false, status: 'skipped' },
      ],
      sessionHadSkips: true,
    };

    const suggestion = suggestNext(inputWithSkippedSet);
    expect(suggestion.action).not.toBe('increase_load');
    expect(suggestion.action).not.toBe('add_reps');
    expect(suggestion.reason).toContain('skip');
  });
});

describe('Rules: Deload Detector with Skips', () => {
  it('excludes skipped sessions from consecutive performance comparisons', () => {
    const sessions: DeloadSession[] = [
      // Current session with performance drop
      {
        date: '2026-11-10',
        fatigue: 4,
        exerciseReps: { 'bench-press': 20, 'pull-up': 15, squat: 18 },
        status: 'completed',
      },
      // Intermediate skipped day -> should be excluded from consecutive session comparison
      {
        date: '2026-11-08',
        fatigue: 3,
        exerciseReps: {},
        status: 'skipped',
        skipReason: 'sick',
      },
      // Previous completed session
      {
        date: '2026-11-06',
        fatigue: 2,
        exerciseReps: { 'bench-press': 28, 'pull-up': 22, squat: 25 },
        status: 'completed',
      },
    ];

    const recommendation = evaluateDeload({
      recentSessions: sessions,
      recentAvgSleep: 7,
    });

    // Should compare 2026-11-10 with 2026-11-06, detecting drops on bench, pull-up, squat
    expect(recommendation.suggestDeload).toBe(true);
    expect(recommendation.dropCount).toBe(3);
  });

  it('suggests an easier return week when two or more days in a week are skipped for sick or injury reasons', () => {
    const sessions: DeloadSession[] = [
      {
        date: '2026-11-10',
        fatigue: 3,
        exerciseReps: { 'bench-press': 25 },
        status: 'completed',
      },
      {
        date: '2026-11-08',
        exerciseReps: {},
        status: 'skipped',
        skipReason: 'sick',
      },
      {
        date: '2026-11-06',
        exerciseReps: {},
        status: 'skipped',
        skipReason: 'injury_pain',
      },
    ];

    const recommendation = evaluateDeload({
      recentSessions: sessions,
      skippedDaysInWeek: [
        { date: '2026-11-08', skipReason: 'sick' },
        { date: '2026-11-06', skipReason: 'injury_pain' },
      ],
    });

    expect(recommendation.suggestDeload).toBe(false);
    expect(recommendation.suggestEasyReturn).toBe(true);
    expect(recommendation.reason).toMatch(/easier return week/i);
  });
});

describe('Rules: Adherence and Streak Pause', () => {
  it('calculates adherence rate and separates excused vs unexcused reasons', () => {
    const sessions: AdherenceSessionInput[] = [
      { date: '2026-11-02', status: 'completed' },
      { date: '2026-11-03', status: 'completed' },
      { date: '2026-11-04', status: 'skipped', skipReason: 'sick' }, // excused
      { date: '2026-11-05', status: 'skipped', skipReason: 'no_time' }, // unexcused
      { date: '2026-11-06', status: 'planned' },
    ];

    const result = calculateAdherence(sessions, 5);
    // completed = 2, planned = 5 -> adherence = 2 / 5 = 0.40 (40%)
    // excluding 1 excused skip -> 2 / (5 - 1) = 0.50 (50%)
    expect(result.completedSessions).toBe(2);
    expect(result.plannedSessions).toBe(5);
    expect(result.adherenceRate).toBe(0.4);
    expect(result.adherenceExcludingExcused).toBe(0.5);
    expect(result.excusedSkips).toBe(1);
    expect(result.unexcusedSkips).toBe(1);
    expect(result.excusedBreakdown.sick).toBe(1);
    expect(result.unexcusedBreakdown.no_time).toBe(1);
  });

  it('returns null adherenceRate when plannedSessions is 0', () => {
    const result = calculateAdherence([], 0);
    expect(result.adherenceRate).toBeNull();
    expect(result.adherencePercent).toBeNull();
    expect(result.adherenceExcludingExcused).toBeNull();
  });

  it('pauses streak on excused skips (sick, injury, travel) instead of breaking', () => {
    const sessions: AdherenceSessionInput[] = [
      { date: '2026-11-01', status: 'completed' },
      { date: '2026-11-02', status: 'completed' },
      { date: '2026-11-03', status: 'skipped', skipReason: 'travel' }, // excused: pauses streak
      { date: '2026-11-04', status: 'completed' },
    ];

    const result = calculateAdherence(sessions, 4);
    // Streak is 3 completed sessions without being broken by travel
    expect(result.currentStreak).toBe(3);
  });

  it('resets streak on unexcused skips (motivation, no_time)', () => {
    const sessions: AdherenceSessionInput[] = [
      { date: '2026-11-01', status: 'completed' },
      { date: '2026-11-02', status: 'completed' },
      { date: '2026-11-03', status: 'skipped', skipReason: 'motivation' }, // unexcused: breaks streak
      { date: '2026-11-04', status: 'completed' },
    ];

    const result = calculateAdherence(sessions, 4);
    // Streak resets after unexcused skip, so current streak is 1
    expect(result.currentStreak).toBe(1);
  });
});

describe('Rules: Pain Skips Repeated 3 Times in 14 Days', () => {
  it('generates a warning when pain for the same body area is repeated 3 times within 14 days', () => {
    const logs: PainLogItem[] = [
      { date: '2026-11-01', skipReason: 'injury_pain', bodyArea: 'Right Shoulder', severity: 3 },
      { date: '2026-11-05', skipReason: 'injury_pain', bodyArea: 'right shoulder', severity: 4 },
      { date: '2026-11-12', skipReason: 'injury_pain', bodyArea: 'right shoulder ', severity: 3 },
      { date: '2026-11-13', skipReason: 'injury_pain', bodyArea: 'lower back', severity: 2 },
    ];

    const warnings = checkPainSkipWarnings(logs, '2026-11-14');
    expect(warnings).toHaveLength(1);
    expect(warnings[0]?.bodyArea).toBe('right shoulder');
    expect(warnings[0]?.count).toBe(3);
    expect(warnings[0]?.warning).toMatch(/warning/i);
  });

  it('does not warn if fewer than 3 occurrences in 14 days', () => {
    const logs: PainLogItem[] = [
      { date: '2026-10-15', skipReason: 'injury_pain', bodyArea: 'right shoulder', severity: 3 }, // > 14 days ago
      { date: '2026-11-05', skipReason: 'injury_pain', bodyArea: 'right shoulder', severity: 4 },
      { date: '2026-11-12', skipReason: 'injury_pain', bodyArea: 'right shoulder', severity: 3 },
    ];

    const warnings = checkPainSkipWarnings(logs, '2026-11-14');
    expect(warnings).toHaveLength(0);
  });
});

describe('Rules: Exercise Alternative Suggestion', () => {
  const exercises: IExercise[] = [
    {
      slug: 'barbell-bench-press',
      name: 'Barbell Bench Press',
      primaryMuscle: 'chest',
      secondaryMuscles: ['triceps', 'front delts'],
      type: 'load',
      increment: 2.5,
    },
    {
      slug: 'push-up',
      name: 'Push Up',
      primaryMuscle: 'chest',
      secondaryMuscles: ['triceps'],
      type: 'bodyweight',
      increment: 0,
    },
    {
      slug: 'dumbbell-fly',
      name: 'Dumbbell Fly',
      primaryMuscle: 'chest',
      secondaryMuscles: ['front delts'],
      type: 'load',
      increment: 2.5,
    },
    {
      slug: 'pull-up',
      name: 'Pull Up',
      primaryMuscle: 'lats',
      secondaryMuscles: ['biceps'],
      type: 'bodyweight',
      increment: 2.5,
    },
  ];

  it('suggests an alternative targeting the same primary muscle for equipment or pain skips', () => {
    const alternative = suggestExerciseAlternative('barbell-bench-press', 'equipment', exercises);
    expect(alternative).not.toBeNull();
    expect(alternative?.primaryMuscle).toBe('chest');
    expect(alternative?.suggestedExercises.some((e) => e.slug === 'push-up')).toBe(true);
    expect(alternative?.suggestedExercises.some((e) => e.slug === 'barbell-bench-press')).toBe(
      false,
    );
  });

  it('does not suggest alternatives for reasons not related to pain or equipment', () => {
    const alternative = suggestExerciseAlternative('barbell-bench-press', 'no_time', exercises);
    expect(alternative).toBeNull();
  });
});
