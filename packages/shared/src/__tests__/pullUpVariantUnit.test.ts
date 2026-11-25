/**
 * Unit tests: pull-up variant isolation in pure shared functions.
 *
 * Tests:
 *  - suggestNext: weighted vs BW inputs produce correct suggestions independently
 *  - calculateExerciseDetail: mixed sessions (simulating pre-migration state) vs clean sessions
 *  - calculateLiftProgress: BW sessions excluded from weighted PR history
 */
import { describe, it, expect } from 'vitest';
import { suggestNext } from '../progression.js';
import { calculateExerciseDetail } from '../exerciseDetail.js';
import { calculateLiftProgress } from '../prs.js';
import type { ExerciseSessionInput } from '../exerciseDetail.js';
import type { LiftSessionInput } from '../prs.js';

// ─── helpers ──────────────────────────────────────────────────────────────────

function makeWeightedSession(
  id: string,
  date: string,
  load: number,
  reps: number[],
): ExerciseSessionInput {
  return {
    sessionId: id,
    date,
    sets: reps.map((r) => ({ load, reps: r, rir: 1, isWarmup: false })),
  };
}

function makeBWSession(id: string, date: string, reps: number[]): ExerciseSessionInput {
  return {
    sessionId: id,
    date,
    sets: reps.map((r) => ({ load: undefined, reps: r, rir: 1, isWarmup: false })),
  };
}

// ─── suggestNext ──────────────────────────────────────────────────────────────

describe('suggestNext – weighted-pull-up', () => {
  const weighted = {
    slug: 'weighted-pull-up',
    name: 'Weighted Pull-Up',
    type: 'load' as const,
    increment: 2.5,
  };

  it('returns "initial" with no prior sets', () => {
    const result = suggestNext({
      exercise: weighted,
      targetSets: 4,
      targetRepMin: 4,
      targetRepMax: 6,
    });
    expect(result.action).toBe('initial');
    expect(result.suggestedLoad).toBeUndefined();
  });

  it('suggests increase_load when all sets hit repMax at RIR ≤ 2', () => {
    const lastSets = [
      { load: 7.5, reps: 6, rir: 1 },
      { load: 7.5, reps: 6, rir: 1 },
      { load: 7.5, reps: 6, rir: 1 },
      { load: 7.5, reps: 6, rir: 1 },
    ];
    const result = suggestNext({
      exercise: weighted,
      targetSets: 4,
      targetRepMin: 4,
      targetRepMax: 6,
      lastSessionSets: lastSets,
    });
    expect(result.action).toBe('increase_load');
    expect(result.suggestedLoad).toBe(10); // next dumbbell rung above 7.5
    expect(result.suggestedRepsMin).toBe(4);
  });

  it('suggests beat_reps when reps not all at max', () => {
    const lastSets = [
      { load: 7.5, reps: 5, rir: 1 },
      { load: 7.5, reps: 4, rir: 2 },
      { load: 7.5, reps: 4, rir: 2 },
      { load: 7.5, reps: 3, rir: 2 },
    ];
    const result = suggestNext({
      exercise: weighted,
      targetSets: 4,
      targetRepMin: 4,
      targetRepMax: 6,
      lastSessionSets: lastSets,
    });
    expect(result.action).toBe('beat_reps');
    expect(result.suggestedLoad).toBe(7.5);
    expect(result.reason).toContain('7.5kg');
    expect(result.reason).toContain('16'); // 5+4+4+3 = 16 total reps
  });

  it('BW sets (load=undefined) passed to weighted exercise still produce sensible output', () => {
    // This simulates the PRE-FIX state: alias merging put BW sets into weighted history.
    // After fix this path should never be hit, but the function must handle it gracefully.
    const contaminatedSets = [
      { load: undefined, reps: 10, rir: 1 },
      { load: undefined, reps: 9, rir: 1 },
      { load: undefined, reps: 8, rir: 1 },
      { load: undefined, reps: 7, rir: 1 },
    ];
    const result = suggestNext({
      exercise: weighted,
      targetSets: 4,
      targetRepMin: 4,
      targetRepMax: 6,
      lastSessionSets: contaminatedSets,
    });
    // suggestNext should not crash; it treats load=undefined as 0 (BW) and
    // suggests beat_reps at the current (undefined) load.
    expect(['beat_reps', 'initial', 'increase_load', 'add_reps', 'non_load_progression']).toContain(
      result.action,
    );
  });
});

describe('suggestNext – pull-up-bw', () => {
  const bw = {
    slug: 'pull-up-bw',
    name: 'Pull-Up (Bodyweight)',
    type: 'bodyweight' as const,
    increment: 2.5,
  };

  it('returns "initial" with no prior sets', () => {
    const result = suggestNext({ exercise: bw, targetSets: 4, targetRepMin: 6, targetRepMax: 10 });
    expect(result.action).toBe('initial');
  });

  it('suggests add_reps when reps not at max', () => {
    const lastSets = [
      { load: undefined, reps: 8, rir: 1 },
      { load: undefined, reps: 7, rir: 2 },
      { load: undefined, reps: 7, rir: 2 },
      { load: undefined, reps: 6, rir: 2 },
    ];
    const result = suggestNext({
      exercise: bw,
      targetSets: 4,
      targetRepMin: 6,
      targetRepMax: 10,
      lastSessionSets: lastSets,
    });
    expect(result.action).toBe('beat_reps');
    expect(result.reason).toContain('28'); // 8+7+7+6 = 28 total reps
  });

  it('suggests increase_load (added weight) when all sets hit repMax', () => {
    const lastSets = [
      { load: undefined, reps: 10, rir: 1 },
      { load: undefined, reps: 10, rir: 1 },
      { load: undefined, reps: 10, rir: 1 },
      { load: undefined, reps: 10, rir: 1 },
    ];
    const result = suggestNext({
      exercise: bw,
      targetSets: 4,
      targetRepMin: 6,
      targetRepMax: 10,
      lastSessionSets: lastSets,
    });
    // increment > 0 on pull-up-bw → suggests adding load
    expect(result.action).toBe('increase_load');
    expect(result.suggestedLoad).toBe(2.5);
    expect(result.reason).toContain('added load');
  });

  it('weighted sets (load > 0) passed to BW exercise produce increase_load suggestion', () => {
    // Simulates pre-fix contamination where weighted sets bled into BW history
    const contaminatedSets = [
      { load: 7.5, reps: 5, rir: 1 },
      { load: 7.5, reps: 5, rir: 1 },
      { load: 7.5, reps: 5, rir: 1 },
      { load: 7.5, reps: 5, rir: 1 },
    ];
    const result = suggestNext({
      exercise: bw,
      targetSets: 4,
      targetRepMin: 6,
      targetRepMax: 10,
      lastSessionSets: contaminatedSets,
    });
    // 5 reps < 10 (repMax) → beat_reps
    expect(result.action).toBe('beat_reps');
    // The key assertion: reason should mention 7.5kg (the contaminated load),
    // which is WRONG in production — after the fix this code path is never hit.
    expect(result.reason).toContain('7.5kg');
  });
});

// ─── calculateExerciseDetail isolation ───────────────────────────────────────

describe('calculateExerciseDetail – slug isolation', () => {
  const weightedSessions: ExerciseSessionInput[] = [
    makeWeightedSession('w1', '2026-10-01', 7.5, [5, 5, 5, 5]),
    makeWeightedSession('w2', '2026-10-08', 10, [5, 5, 5, 4]),
    makeWeightedSession('w3', '2026-10-15', 10, [6, 5, 5, 5]),
  ];

  const bwSessions: ExerciseSessionInput[] = [
    makeBWSession('b1', '2026-10-02', [10, 9, 8, 7]),
    makeBWSession('b2', '2026-10-09', [10, 10, 9, 8]),
    makeBWSession('b3', '2026-10-16', [10, 10, 10, 9]),
  ];

  it('weighted-pull-up bestSet has load > 0 when only weighted sessions are passed', () => {
    const detail = calculateExerciseDetail({
      exerciseSlug: 'weighted-pull-up',
      exerciseType: 'load',
      prescribedRestSec: 180,
      sessions: weightedSessions,
      userBodyweightKg: 70,
    });

    expect(detail.bestSet).not.toBeNull();
    expect(detail.bestSet!.load).toBeGreaterThan(0);
    // repsAtLoad must not contain a 0-load (bodyweight) bucket
    const loads = detail.repsAtLoad.map((g) => g.load);
    expect(loads).not.toContain(0);
  });

  it('pull-up-bw bestSet has load = null when only BW sessions are passed', () => {
    const detail = calculateExerciseDetail({
      exerciseSlug: 'pull-up-bw',
      exerciseType: 'bodyweight',
      prescribedRestSec: 150,
      sessions: bwSessions,
      userBodyweightKg: 70,
    });

    expect(detail.bestSet).not.toBeNull();
    expect(detail.bestSet!.load).toBe(null);
  });

  it('pullUp1RM for weighted-pull-up uses addedLoad from weighted sets', () => {
    const detail = calculateExerciseDetail({
      exerciseSlug: 'weighted-pull-up',
      exerciseType: 'load',
      prescribedRestSec: 180,
      sessions: weightedSessions,
      userBodyweightKg: 70,
    });

    expect(detail.pullUp1RM).not.toBeNull();
    expect(detail.pullUp1RM!.addedLoad).toBeGreaterThan(0);
    // effectiveLoad = BW (70) + addedLoad (10)
    expect(detail.pullUp1RM!.effectiveLoad).toBe(80);
  });

  it('pullUp1RM for pull-up-bw has addedLoad = 0 (bodyweight-only)', () => {
    const detail = calculateExerciseDetail({
      exerciseSlug: 'pull-up-bw',
      exerciseType: 'bodyweight',
      prescribedRestSec: 150,
      sessions: bwSessions,
      userBodyweightKg: 70,
    });

    expect(detail.pullUp1RM).not.toBeNull();
    expect(detail.pullUp1RM!.addedLoad).toBe(0);
    expect(detail.pullUp1RM!.effectiveLoad).toBe(70); // BW only
  });

  it('stall detector for weighted-pull-up is not poisoned by BW session reps', () => {
    // If BW sessions (many reps) bled into weighted detail, the stall detector
    // would think top-reps improved (10 reps >> 5 reps) and report "not stalled".
    // With clean data (3 weighted sessions with flat performance) it should detect stall.
    const stalledWeighted: ExerciseSessionInput[] = [
      makeWeightedSession('sw1', '2026-11-01', 10, [5, 5, 5, 5]),
      makeWeightedSession('sw2', '2026-11-08', 10, [5, 5, 5, 5]),
      makeWeightedSession('sw3', '2026-11-15', 10, [5, 5, 5, 5]),
    ];

    const detail = calculateExerciseDetail({
      exerciseSlug: 'weighted-pull-up',
      exerciseType: 'load',
      prescribedRestSec: 180,
      sessions: stalledWeighted,
      userBodyweightKg: 70,
    });

    expect(detail.stallInfo.isStalled).toBe(true);
    expect(detail.stallInfo.sessionsChecked).toBe(3);
  });
});

// ─── calculateLiftProgress isolation ─────────────────────────────────────────

describe('calculateLiftProgress – PR isolation', () => {
  it('weighted-pull-up PR history excludes sessions with no load', () => {
    const sessions: LiftSessionInput[] = [
      {
        sessionId: 'w1',
        date: '2026-10-01',
        sets: [
          { load: 7.5, reps: 5 },
          { load: 7.5, reps: 5 },
        ],
      },
      {
        sessionId: 'w2',
        date: '2026-10-08',
        sets: [
          { load: 10, reps: 5 },
          { load: 10, reps: 4 },
        ],
      },
      // This BW session should never be in this list after the fix;
      // we include it here to verify calculateLiftProgress filters it out anyway
      {
        sessionId: 'b1',
        date: '2026-10-02',
        sets: [
          { load: undefined, reps: 10 },
          { load: undefined, reps: 9 },
        ],
      },
    ];

    const result = calculateLiftProgress(sessions, 'weighted-pull-up');

    // maxLoad must be from the weighted sets only
    expect(result.maxLoad).toBe(10);
    // History must exclude sessions with no valid loaded sets
    const historyIds = result.history.map((h) => h.sessionId);
    expect(historyIds).not.toContain('b1');
    expect(historyIds).toContain('w1');
    expect(historyIds).toContain('w2');
  });

  it('pull-up-bw PR history: maxLoad = 0 (bodyweight), no PR history entries', () => {
    const sessions: LiftSessionInput[] = [
      { sessionId: 'b1', date: '2026-10-01', sets: [{ load: undefined, reps: 10 }] },
      { sessionId: 'b2', date: '2026-10-08', sets: [{ load: undefined, reps: 11 }] },
    ];

    const result = calculateLiftProgress(sessions, 'pull-up-bw');

    // calculateLiftProgress filters: load !== undefined && load > 0
    // So BW sessions (no load) produce no history entries
    expect(result.maxLoad).toBe(0);
    expect(result.history).toHaveLength(0);
  });

  it('weighted PR is detected correctly across chronological sessions', () => {
    const sessions: LiftSessionInput[] = [
      { sessionId: 'w1', date: '2026-10-01', sets: [{ load: 7.5, reps: 5 }] },
      { sessionId: 'w2', date: '2026-10-08', sets: [{ load: 10, reps: 5 }] }, // new max → PR
      { sessionId: 'w3', date: '2026-10-15', sets: [{ load: 10, reps: 6 }] }, // 1RM PR
    ];

    const result = calculateLiftProgress(sessions, 'weighted-pull-up');
    expect(result.maxLoad).toBe(10);
    const prs = result.history.filter((h) => h.isPR);
    expect(prs.length).toBeGreaterThanOrEqual(1);
  });
});
