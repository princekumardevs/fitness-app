import { describe, it, expect } from 'vitest';
import {
  calculate1RM,
  calculateLiftProgress,
  MAX_REPS_FOR_1RM_ESTIMATE,
  type LiftSessionInput,
} from '../prs.js';

describe('PR and 1RM Calculations (calculate1RM)', () => {
  it('returns exact load when reps = 1', () => {
    expect(calculate1RM(20, 1)).toBe(20);
  });

  it('computes accurate estimated 1RM using Epley formula rounded to 1 decimal place', () => {
    // 15kg for 12 reps: 15 * (1 + 12/30) = 15 * 1.4 = 21.0
    expect(calculate1RM(15, 12)).toBe(21);

    // 10kg for 15 reps: 10 * (1 + 15/30) = 10 * 1.5 = 15.0
    expect(calculate1RM(10, 15)).toBe(15);
  });

  it('handles 0 reps or 0 load gracefully', () => {
    expect(calculate1RM(0, 10)).toBe(0);
    expect(calculate1RM(15, 0)).toBe(0);
  });

  it('MAX_REPS_FOR_1RM_ESTIMATE constant equals 10', () => {
    expect(MAX_REPS_FOR_1RM_ESTIMATE).toBe(10);
  });
});

describe('Lift Progress & PR History (calculateLiftProgress)', () => {
  it('returns empty progress when no sessions provided', () => {
    const progress = calculateLiftProgress([], 'incline-db-press');
    expect(progress.exerciseSlug).toBe('incline-db-press');
    expect(progress.maxLoad).toBe(0);
    expect(progress.best1RM).toBe(0);
    expect(progress.history).toHaveLength(0);
  });

  it('tracks progression history and flags new PR sessions sequentially', () => {
    const sessions: LiftSessionInput[] = [
      // Session 1: 10kg x 8 -> 1RM 12.7 (first session -> isPR false)
      {
        sessionId: 's1',
        date: '2026-10-15',
        sets: [
          { load: 10, reps: 8, isWarmup: false },
          { load: 10, reps: 7, isWarmup: false },
        ],
      },
      // Session 2: 10kg x 10 -> 1RM 13.3 (improved 1RM = PR)
      {
        sessionId: 's2',
        date: '2026-10-18',
        sets: [{ load: 10, reps: 10, isWarmup: false }],
      },
      // Session 3: 10kg x 9 -> 1RM 13.0 (not a PR)
      {
        sessionId: 's3',
        date: '2026-10-22',
        sets: [{ load: 10, reps: 9, isWarmup: false }],
      },
      // Session 4: 12.5kg x 8 -> 1RM 15.8 (improved load & 1RM = PR)
      {
        sessionId: 's4',
        date: '2026-10-26',
        sets: [{ load: 12.5, reps: 8, isWarmup: false }],
      },
    ];

    const progress = calculateLiftProgress(sessions, 'incline-db-press');

    expect(progress.maxLoad).toBe(12.5);
    expect(progress.best1RM).toBe(15.8);
    expect(progress.history).toHaveLength(4);

    // First session has no earlier set to beat -> isPR is false
    expect(progress.history[0]?.isPR).toBe(false);
    expect(progress.history[1]?.isPR).toBe(true);
    expect(progress.history[2]?.isPR).toBe(false);
    expect(progress.history[3]?.isPR).toBe(true);
  });

  it('does not mark ties as PRs and ignores >10 rep sets for 1RM PRs', () => {
    const sessions: LiftSessionInput[] = [
      {
        sessionId: 's1',
        date: '2026-10-15',
        sets: [{ load: 15, reps: 8, isWarmup: false }], // 1RM = 19.0
      },
      {
        sessionId: 's2',
        date: '2026-10-18',
        sets: [{ load: 15, reps: 8, isWarmup: false }], // exact tie -> NOT PR
      },
      {
        sessionId: 's3',
        date: '2026-10-20',
        sets: [{ load: 15, reps: 15, isWarmup: false }], // >10 reps, same load -> no 1RM PR
      },
    ];

    const progress = calculateLiftProgress(sessions, 'incline-db-press');
    expect(progress.history[0]?.isPR).toBe(false);
    expect(progress.history[1]?.isPR).toBe(false);
    expect(progress.history[2]?.isPR).toBe(false);
  });

  it('ignores skipped and soft-deleted sets', () => {
    const sessions: LiftSessionInput[] = [
      {
        sessionId: 's1',
        date: '2026-10-15',
        sets: [{ load: 10, reps: 8, isWarmup: false }],
      },
      {
        sessionId: 's2',
        date: '2026-10-18',
        sets: [
          { load: 20, reps: 8, isWarmup: false, status: 'skipped' },
          { load: 20, reps: 8, isWarmup: false, deletedAt: '2026-10-18T10:00:00Z' },
        ],
      },
    ];

    const progress = calculateLiftProgress(sessions, 'incline-db-press');
    expect(progress.maxLoad).toBe(10);
    expect(progress.history).toHaveLength(1);
  });

  it('ignores warmup sets when determining top load, reps, and PRs', () => {
    const sessions: LiftSessionInput[] = [
      {
        sessionId: 's1',
        date: '2026-10-15',
        sets: [
          // Warmup with high weight (e.g. walkout or testing)
          { load: 20, reps: 5, isWarmup: true },
          // Working set (<= 10 reps so 1RM is estimated)
          { load: 10, reps: 9, isWarmup: false },
        ],
      },
    ];

    const progress = calculateLiftProgress(sessions, 'incline-db-press');
    expect(progress.maxLoad).toBe(10);
    expect(progress.best1RM).toBe(13);
  });

  // ─── Estimated 1RM cap boundary tests ───────────────────────────────────────

  it('sets estimated1RM on history point when best set has exactly 10 reps', () => {
    const sessions: LiftSessionInput[] = [
      {
        sessionId: 's1',
        date: '2026-10-15',
        // 20kg × 10 → Epley: 20 * (1 + 10/30) = 20 * 1.333... = 26.7
        sets: [{ load: 20, reps: 10, isWarmup: false }],
      },
    ];

    const progress = calculateLiftProgress(sessions, 'bench-press');
    expect(progress.history).toHaveLength(1);
    const point = progress.history[0]!;
    expect(point.estimated1RM).toBeDefined();
    expect(point.estimated1RM).toBeCloseTo(26.7, 1);
  });

  it('leaves estimated1RM undefined on history point when best set has 11 reps', () => {
    const sessions: LiftSessionInput[] = [
      {
        sessionId: 's1',
        date: '2026-10-15',
        sets: [{ load: 20, reps: 11, isWarmup: false }],
      },
    ];

    const progress = calculateLiftProgress(sessions, 'bench-press');
    const point = progress.history[0]!;
    expect(point.estimated1RM).toBeUndefined();
    // >10 rep sets do not produce an estimated 1RM
    expect(progress.best1RM).toBe(0);
  });

  it('uses correct estimated1RM cap when session mixes ≤10 and >10 rep sets', () => {
    const sessions: LiftSessionInput[] = [
      {
        sessionId: 's1',
        date: '2026-10-15',
        sets: [
          // ≤10 reps — eligible for 1RM estimate
          { load: 20, reps: 10, isWarmup: false },
          // >10 reps with higher Epley score — but should not expose estimated1RM
          { load: 20, reps: 15, isWarmup: false },
        ],
      },
    ];

    const progress = calculateLiftProgress(sessions, 'bench-press');
    const point = progress.history[0]!;
    // The 15-rep set (>10 reps) is excluded from 1RM calculation, so the 10-rep set (26.7) is used
    expect(point.estimated1RM).toBeCloseTo(26.7, 1);
  });
});
