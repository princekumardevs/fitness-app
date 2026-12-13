import { calculateLiftProgress } from '../prs.js';
import { describe, it, expect } from 'vitest';
import {
  calculateReadinessScore,
  evaluateStructuredDeload,
  calculatePRTimeline,
  computeWeeklyReviewMetrics,
  generateWeeklyReviewSummary,
  type ReadinessInput,
  type StructuredDeloadInput,
  type PRTimelineSession,
} from '../readinessReviews.js';

describe('calculateReadinessScore', () => {
  it('returns null when insufficient data is provided (no sleep and no fatigue)', () => {
    const result = calculateReadinessScore({});
    expect(result).toBeNull();

    const withOnlyDays = calculateReadinessScore({ daysSinceLastSession: 2 });
    expect(withOnlyDays).toBeNull();
  });

  it('calculates optimal readiness score when sleep is high and fatigue is low', () => {
    const input: ReadinessInput = {
      sleepHours: 8,
      lastSessionFatigue: 1,
      daysSinceLastSession: 2,
    };

    const result = calculateReadinessScore(input);
    expect(result).not.toBeNull();
    expect(result!.score).toBe(100);
    expect(result!.rating).toBe('optimal');
    expect(result!.components).toHaveLength(3);

    const sleepComp = result!.components.find((c) => c.name === 'Sleep');
    expect(sleepComp?.score).toBe(100);
    expect(sleepComp?.formula).toContain('8.0h target');

    const fatigueComp = result!.components.find((c) => c.name === 'Fatigue');
    expect(fatigueComp?.score).toBe(100);

    const recoveryComp = result!.components.find((c) => c.name === 'Spacing');
    expect(recoveryComp?.score).toBe(100);
  });

  it('calculates low readiness when sleep is poor and fatigue is high', () => {
    const input: ReadinessInput = {
      sleepHours: 4.5,
      lastSessionFatigue: 5,
      daysSinceLastSession: 0,
    };

    const result = calculateReadinessScore(input);
    expect(result).not.toBeNull();
    expect(result!.score).toBeLessThan(60);
    expect(result!.rating).toBe('low');
  });

  it('normalizes weights when only sleep is present and includes missing inputs note', () => {
    const input: ReadinessInput = {
      sleepHours: 6,
    };

    const result = calculateReadinessScore(input);
    expect(result).not.toBeNull();
    // 6 / 8 = 75%
    expect(result!.score).toBe(75);
    expect(result!.rating).toBe('moderate');
    expect(result!.components).toHaveLength(1);
    expect(result!.missingInputs).toEqual(['Fatigue', 'Spacing']);
    expect(result!.note).toMatch(/missing/i);
  });

  it('normalizes weights when only fatigue is present', () => {
    const input: ReadinessInput = {
      lastSessionFatigue: 3, // (5 - 3) / 4 = 50%
    };

    const result = calculateReadinessScore(input);
    expect(result).not.toBeNull();
    expect(result!.score).toBe(50);
    expect(result!.rating).toBe('low');
    expect(result!.components).toHaveLength(1);
  });
});

describe('evaluateStructuredDeload', () => {
  it('returns false recommendation when fewer than 2 sessions are provided', () => {
    const result = evaluateStructuredDeload({ recentSessions: [] });
    expect(result.suggestDeload).toBe(false);
    expect(result.overallSeverity).toBe('none');
    expect(result.reasons).toHaveLength(0);
  });

  it('returns normal recovery when reps are maintained and fatigue is moderate', () => {
    const input: StructuredDeloadInput = {
      recentSessions: [
        {
          date: '2026-11-10',
          fatigue: 2,
          exerciseReps: { bench: 30, pullups: 24, squats: 20 },
        },
        {
          date: '2026-11-07',
          fatigue: 2,
          exerciseReps: { bench: 30, pullups: 24, squats: 20 },
        },
      ],
      recentAvgSleep: 7.5,
    };

    const result = evaluateStructuredDeload(input);
    expect(result.suggestDeload).toBe(false);
    expect(result.overallSeverity).toBe('none');
    expect(result.reasons).toHaveLength(0);
  });

  it('recommends deload with structured reasons when rep drops on >=3 exercises and fatigue >= 4', () => {
    const input: StructuredDeloadInput = {
      recentSessions: [
        {
          date: '2026-11-10',
          fatigue: 4,
          exerciseReps: { bench: 25, pullups: 20, squats: 15 },
        },
        {
          date: '2026-11-07',
          fatigue: 3,
          exerciseReps: { bench: 30, pullups: 24, squats: 20 },
        },
      ],
      recentAvgSleep: 6.5,
    };

    const result = evaluateStructuredDeload(input);
    expect(result.suggestDeload).toBe(true);
    expect(result.overallSeverity).toBe('recommended');
    expect(result.reasons.length).toBeGreaterThanOrEqual(2);

    const perfReason = result.reasons.find((r) => r.id === 'performance_drop');
    expect(perfReason).toBeDefined();
    expect(perfReason?.description).toContain('3 exercises');

    const fatigueReason = result.reasons.find((r) => r.id === 'high_fatigue');
    expect(fatigueReason).toBeDefined();
    expect(fatigueReason?.metric).toBe('4 / 5');

    expect(result.actions).toHaveLength(3);
  });

  it('flags sleep deficit when reps drop and sleep is under 6 hours', () => {
    const input: StructuredDeloadInput = {
      recentSessions: [
        {
          date: '2026-11-10',
          fatigue: 2,
          exerciseReps: { bench: 25, pullups: 20, squats: 15 },
        },
        {
          date: '2026-11-07',
          fatigue: 2,
          exerciseReps: { bench: 30, pullups: 24, squats: 20 },
        },
      ],
      recentAvgSleep: 5.2,
    };

    const result = evaluateStructuredDeload(input);
    expect(result.suggestDeload).toBe(true);

    const sleepReason = result.reasons.find((r) => r.id === 'sleep_deficit');
    expect(sleepReason).toBeDefined();
    expect(sleepReason?.metric).toBe('5.2 hrs');
  });
});

describe('calculatePRTimeline', () => {
  const exerciseMap: Record<string, string> = {
    bench: 'Bench Press',
    squat: 'Back Squat',
  };

  it('returns empty array when no sessions are provided', () => {
    const result = calculatePRTimeline([], exerciseMap);
    expect(result).toEqual([]);
  });

  it('ignores warmup sets and sessions without valid loads/reps', () => {
    const sessions: PRTimelineSession[] = [
      {
        sessionId: 's1',
        date: '2026-11-01',
        sets: [
          { exercise: 'bench', load: 20, reps: 10, isWarmup: true },
          { exercise: 'bench', load: 0, reps: 10, isWarmup: false },
        ],
      },
    ];

    const result = calculatePRTimeline(sessions, exerciseMap);
    expect(result).toEqual([]);
  });

  it('tracks first entry, weight PR, and 1RM PR in chronological sequence', () => {
    const sessions: PRTimelineSession[] = [
      {
        sessionId: 's1',
        date: '2026-11-01',
        sets: [{ exercise: 'bench', load: 80, reps: 5, isWarmup: false }],
      },
      {
        sessionId: 's2',
        date: '2026-11-04',
        sets: [{ exercise: 'bench', load: 80, reps: 4, isWarmup: false }], // no PR
      },
      {
        sessionId: 's3',
        date: '2026-11-08',
        sets: [{ exercise: 'bench', load: 85, reps: 5, isWarmup: false }], // Weight & 1RM PR
      },
      {
        sessionId: 's4',
        date: '2026-11-12',
        sets: [{ exercise: 'squat', load: 100, reps: 5, isWarmup: false }], // First squat entry
      },
    ];

    const result = calculatePRTimeline(sessions, exerciseMap);
    // Should return newest first
    expect(result).toHaveLength(3);

    expect(result[0]!.exerciseSlug).toBe('squat');
    expect(result[0]!.type).toBe('first_recorded');
    expect(result[0]!.load).toBe(100);

    expect(result[1]!.exerciseSlug).toBe('bench');
    expect(result[1]!.type).toBe('weight_pr');
    expect(result[1]!.load).toBe(85);
    expect(result[1]!.previousRecord).toBe(80);
    expect(result[1]!.improvement).toBe(5);

    expect(result[2]!.exerciseSlug).toBe('bench');
    expect(result[2]!.type).toBe('first_recorded');
    expect(result[2]!.load).toBe(80);
  });
});

describe('Weekly Review: computeWeeklyReviewMetrics & generateWeeklyReviewSummary', () => {
  it('computes accurate deterministic metrics from daily logs and workout sessions', () => {
    const metrics = computeWeeklyReviewMetrics({
      weekStart: '2026-11-02',
      weekEnd: '2026-11-08',
      dailyLogs: [
        { date: '2026-11-02', weightKg: 75.0, calories: 2500, proteinG: 150, sleepHours: 8 },
        { date: '2026-11-04', weightKg: 75.2, calories: 2600, proteinG: 160, sleepHours: 7 },
        { date: '2026-11-08', weightKg: 75.4, calories: 2550, proteinG: 155, sleepHours: 7.5 },
      ],
      sessions: [
        {
          sessionId: 's1',
          date: '2026-11-03',
          fatigue: 2,
          sets: [
            { exercise: 'bench', load: 80, reps: 8, rir: 1, isWarmup: false },
            { exercise: 'bench', load: 80, reps: 8, rir: 2, isWarmup: false },
          ],
        },
        {
          sessionId: 's2',
          date: '2026-11-05',
          fatigue: 3,
          sets: [{ exercise: 'squat', load: 100, reps: 6, rir: 1, isWarmup: false }],
        },
      ],
      prsHit: [{ exerciseName: 'Bench Press', load: 80, reps: 8, estimated1RM: 101.3 }],
      exerciseMuscleMap: {
        bench: 'chest',
        squat: 'quads',
      },
    });

    expect(metrics.totalWorkouts).toBe(2);
    expect(metrics.totalHardSets).toBe(3);
    expect(metrics.avgCalories).toBe(2550);
    expect(metrics.avgSleep).toBe(7.5);
    expect(metrics.weightChangeKg).toBe(0.4);
    expect(metrics.prsHit).toHaveLength(1);
    expect(metrics.topMusclesByVolume[0]!.muscle).toBe('chest');
    expect(metrics.topMusclesByVolume[0]!.hardSets).toBe(2);
  });

  it('does not count sets with undefined RIR or RIR >= 3 as hard sets in weekly review', () => {
    const metrics = computeWeeklyReviewMetrics({
      weekStart: '2026-11-02',
      weekEnd: '2026-11-08',
      dailyLogs: [],
      sessions: [
        {
          sessionId: 's1',
          date: '2026-11-03',
          sets: [
            { exercise: 'bench', load: 80, reps: 8, rir: 1, isWarmup: false }, // hard
            { exercise: 'bench', load: 80, reps: 8, isWarmup: false }, // missing RIR -> not hard
            { exercise: 'bench', load: 80, reps: 8, rir: 3, isWarmup: false }, // RIR 3 -> not hard
          ],
        },
      ],
      prsHit: [],
      exerciseMuscleMap: { bench: 'chest' },
    });
    expect(metrics.totalHardSets).toBe(1);
  });

  it('generates a clean markdown deterministic fallback summary using the metrics', () => {
    const metrics = computeWeeklyReviewMetrics({
      weekStart: '2026-11-02',
      weekEnd: '2026-11-08',
      dailyLogs: [
        { date: '2026-11-02', weightKg: 75.0, calories: 2500, proteinG: 150, sleepHours: 8 },
      ],
      sessions: [],
      prsHit: [],
      exerciseMuscleMap: {},
    });

    const summary = generateWeeklyReviewSummary(metrics);
    expect(summary).toContain('2026-11-02 – 2026-11-08');
    expect(summary).toContain('**Workouts Completed**: 0');
    expect(summary).toContain('**Avg Calories**: 2500 kcal');
  });
});

it('keeps high-rep weight records without estimates or false 1RM records', () => {
  const events = calculatePRTimeline(
    [
      [10, 6],
      [10, 12],
      [12.5, 11],
      [10, 9],
    ].map(([load, reps], i) => ({
      sessionId: String(i),
      date: '2026-11-0' + (i + 1),
      sets: [{ exercise: 'curl', load, reps }],
    })),
    { curl: 'Curl' },
  );
  expect(events.map((e) => [e.type, e.estimated1RM])).toEqual([
    ['1rm_pr', 13],
    ['weight_pr', undefined],
    ['first_recorded', 12],
  ]);
});

it('establishes a first eligible estimate after a high-rep baseline without a fictitious improvement', () => {
  const sessions = [12, 6, 9].map((reps, i) => ({
    sessionId: String(i),
    date: '2026-11-0' + (i + 1),
    sets: [{ exercise: 'curl', load: 10, reps }],
  }));
  expect
    .soft(calculateLiftProgress(sessions, 'curl').history.map((p) => p.isPR))
    .toEqual([false, false, true]);
  expect(calculatePRTimeline(sessions, {}).map((e) => e.type)).toEqual([
    '1rm_pr',
    'first_recorded',
  ]);
});
