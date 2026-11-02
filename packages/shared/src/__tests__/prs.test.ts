import { describe, it, expect } from 'vitest';
import {
  calculate1RM,
  calculateLiftProgress,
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
});

