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
      // Session 1: 10kg x 12 -> 1RM 14 (first session = PR)
      {
        sessionId: 's1',
        date: '2026-10-15',
        sets: [
          { load: 10, reps: 12, isWarmup: false },
          { load: 10, reps: 10, isWarmup: false },
        ],
      },
      // Session 2: 10kg x 15 -> 1RM 15 (improved 1RM = PR)
      {
        sessionId: 's2',
        date: '2026-10-18',
        sets: [{ load: 10, reps: 15, isWarmup: false }],
      },
      // Session 3: 10kg x 13 -> 1RM 14.3 (not a PR)
      {
        sessionId: 's3',
        date: '2026-10-22',
        sets: [{ load: 10, reps: 13, isWarmup: false }],
      },
      // Session 4: 12.5kg x 12 -> 1RM 17.5 (improved load & 1RM = PR)
      {
        sessionId: 's4',
        date: '2026-10-26',
        sets: [{ load: 12.5, reps: 12, isWarmup: false }],
      },
    ];

    const progress = calculateLiftProgress(sessions, 'incline-db-press');

    expect(progress.maxLoad).toBe(12.5);
    expect(progress.best1RM).toBe(17.5);
    expect(progress.history).toHaveLength(4);

    expect(progress.history[0]?.isPR).toBe(true);
    expect(progress.history[1]?.isPR).toBe(true);
    expect(progress.history[2]?.isPR).toBe(false);
    expect(progress.history[3]?.isPR).toBe(true);
  });

  it('ignores warmup sets when determining top load, reps, and PRs', () => {
    const sessions: LiftSessionInput[] = [
      {
        sessionId: 's1',
        date: '2026-10-15',
        sets: [
          // Warmup with high weight (e.g. walkout or testing)
          { load: 20, reps: 5, isWarmup: true },
          // Working set
          { load: 10, reps: 12, isWarmup: false },
        ],
      },
    ];

    const progress = calculateLiftProgress(sessions, 'incline-db-press');
    expect(progress.maxLoad).toBe(10);
    expect(progress.best1RM).toBe(14);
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
    // internal best1RM is still tracked for PR comparisons
    expect(progress.best1RM).toBeGreaterThan(0);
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
    // The session best Epley score comes from the 15-rep set, so estimated1RM
    // must be undefined because the winning set exceeded the cap
    expect(point.estimated1RM).toBeUndefined();
  });
});
