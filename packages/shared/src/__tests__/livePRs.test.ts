import { describe, expect, it } from 'vitest';
import { calculatePRTimeline } from '../readinessReviews.js';
import { calculateLiftProgress } from '../prs.js';
import {
  evaluateLivePR,
  isRecordEligible,
  livePRSignature,
  type LivePRSession,
  type LivePRSet,
} from '../livePRs.js';

const lift = (reps: number, load = 15, change: Partial<LivePRSet> = {}): LivePRSet => ({
  exercise: 'incline-db-press',
  clientId: `set-${reps}`,
  load,
  loadUnit: 'perHand',
  reps,
  rir: 2,
  isWarmup: false,
  ...change,
});

const history = (...sets: LivePRSet[]): LivePRSession[] => [
  { sessionId: 'prior', date: '2026-12-14', sets },
];

describe('evaluateLivePR', () => {
  it('establishes a first record from a complete empty baseline but not from no evidence', () => {
    expect(evaluateLivePR({ set: lift(10), source: 'complete' })).toMatchObject({
      kind: 'first',
      source: 'complete',
    });
    expect(evaluateLivePR({ set: lift(10), source: 'last' })).toBeNull();
  });

  it('does not badge ties', () => {
    expect(
      evaluateLivePR({ set: lift(13), priorSessions: history(lift(13, 15, { clientId: 'old' })) }),
    ).toBeNull();
  });

  it('compares two consecutive improvements, including earlier confirmed sets', () => {
    const first = lift(13);
    const second = lift(14, 15, { clientId: 'set-14' });
    expect(
      evaluateLivePR({
        set: first,
        priorSessions: history(lift(12, 15, { clientId: 'old' })),
      }),
    ).toMatchObject({ kind: 'reps', previous: 12, value: 13 });
    expect(
      evaluateLivePR({
        set: second,
        priorSessions: history(lift(12, 15, { clientId: 'old' })),
        sessionSets: [first, second],
      }),
    ).toMatchObject({ kind: 'reps', previous: 13, value: 14 });
  });

  it('recalculates after an old result is corrected', () => {
    expect(
      evaluateLivePR({ set: lift(15), priorSessions: history(lift(16, 15, { clientId: 'old' })) }),
    ).toBeNull();
    expect(
      evaluateLivePR({ set: lift(15), priorSessions: history(lift(12, 15, { clientId: 'old' })) }),
    ).toMatchObject({ kind: 'reps', previous: 12 });
  });

  it('does not compare different load conventions or claim a record from them', () => {
    expect(
      evaluateLivePR({
        set: lift(12, 30, { loadUnit: 'total' }),
        priorSessions: history(lift(10, 15, { loadUnit: 'perHand' })),
      }),
    ).toBeNull();
    expect(
      evaluateLivePR({
        set: lift(12, 15, { loadUnit: 'perHand' }),
        priorSessions: history(lift(10, 30, { loadUnit: 'total' })),
      }),
    ).toBeNull();
  });

  it('separates added and bodyweight pull-ups', () => {
    const bw = (reps: number, clientId: string) => ({
      exercise: 'pull-up-bw',
      clientId,
      load: 0,
      loadUnit: 'total' as const,
      reps,
      rir: 1,
      isWarmup: false,
    });
    const weighted = (reps: number, clientId: string) => ({
      exercise: 'weighted-pull-up',
      clientId,
      load: 5,
      loadUnit: 'total' as const,
      reps,
      rir: 1,
      isWarmup: false,
    });
    expect(
      evaluateLivePR({
        set: bw(8, 'bw-now'),
        priorSessions: history(weighted(7, 'weighted-old')),
      }),
    ).toBeNull();
    expect(
      evaluateLivePR({
        set: bw(8, 'bw-now'),
        priorSessions: history(bw(7, 'bw-old')),
      }),
    ).toMatchObject({ kind: 'reps', previous: 7 });
    expect(
      evaluateLivePR({
        set: bw(6, 'bw-now'),
        priorSessions: history(bw(8, 'bw-old')),
      }),
    ).toBeNull();
    expect(
      evaluateLivePR({
        set: weighted(6, 'weighted-now'),
        priorSessions: history(weighted(5, 'weighted-old')),
      }),
    ).toMatchObject({ kind: 'reps', previous: 5 });
  });

  it('tracks timed holds without an estimated one-rep max', () => {
    const hold = (seconds: number, clientId: string) => ({
      exercise: 'wall-handstand',
      clientId,
      seconds,
      load: 0,
      loadUnit: 'total' as const,
      isWarmup: false,
    });
    const result = evaluateLivePR({
      set: hold(27, 'now'),
      priorSessions: history(hold(22, 'old')),
    });
    expect(result).toMatchObject({ kind: 'duration', previous: 22 });
    expect(result?.message).toContain('27 s');
    expect(result?.message).not.toMatch(/1RM|one-rep/i);
  });

  it('labels partial offline history as last-session or session only', () => {
    const prior = lift(13, 15, { clientId: 'last' });
    expect(
      evaluateLivePR({
        set: lift(15),
        priorSessions: history(prior),
        source: 'last',
      }),
    ).toMatchObject({ kind: 'last', source: 'last' });
    const now = lift(14);
    expect(
      evaluateLivePR({ set: now, sessionSets: [lift(13), now], source: 'last' }),
    ).toMatchObject({ source: 'session' });
    expect(evaluateLivePR({ set: now, source: 'last' })).toBeNull();
  });

  it('uses Progress top-load rule and ignores ineligible rows', () => {
    const now = lift(9, 20, { clientId: 'now' });
    expect(
      evaluateLivePR({
        set: now,
        priorSessions: history(lift(8, 20, { clientId: 'old' })),
        sessionSets: [lift(5, 25, { clientId: 'heavy' }), now],
      }),
    ).toBeNull();
    expect(
      evaluateLivePR({
        set: now,
        priorSessions: history(
          lift(6, 20, { clientId: 'warm', isWarmup: true }),
          lift(7, 20, { clientId: 'skip', status: 'skipped' }),
          lift(8, 20, { clientId: 'gone', deletedAt: '2026-12-20T00:00:00Z' }),
          lift(0, 20, { clientId: 'draft' }),
        ),
      }),
    ).toMatchObject({ kind: 'first' });
    expect(evaluateLivePR({ set: { ...now, rir: undefined } })).toBeNull();
  });

  it('changes signatures when a confirmed set is corrected', () => {
    const before = lift(13);
    expect(livePRSignature(before)).not.toBe(livePRSignature({ ...before, reps: 14 }));
    expect(isRecordEligible('incline-db-press', before)).toBe(true);
    expect(isRecordEligible('incline-db-press', { ...before, rir: undefined })).toBe(true);
    expect(isRecordEligible('incline-db-press', { ...before, isWarmup: true })).toBe(false);
  });

  it('uses each workout’s top weight for reps, even after a heavier day', () => {
    const slug = 'incline-db-press';
    const sessions = [[lift(10, 12.5)], [lift(8, 15), lift(20, 12.5)], [lift(12, 12.5)]].map(
      (rows, i) => ({
        date: `2026-12-0${i + 1}`,
        sessionId: String(i),
        sets: rows.map((row) => ({ ...row, exercise: slug })),
      }),
    );
    expect(calculateLiftProgress(sessions, slug).history.at(-1)?.repPR).toBe(true);
    expect(calculatePRTimeline(sessions, {}).filter((e) => e.type === 'rep_pr')).toMatchObject([
      { sessionId: '2', reps: 12, previousRecord: 10 },
    ]);
    expect(
      evaluateLivePR({ set: lift(12, 12.5), priorSessions: sessions.slice(0, 2) }),
    ).toMatchObject({ kind: 'reps', previous: 10 });
  });

  it('ignores unrelated exercises and unrated prefills when checking for a heavier load', () => {
    const result = evaluateLivePR({
      set: lift(9, 15, { rir: 0 }),
      priorSessions: history(lift(8, 12.5)),
      sessionSets: [lift(11, 20, { exercise: 'rdl-db' }), lift(15, 22, { rir: undefined })],
    });
    expect(result).toMatchObject({ kind: 'weight', previous: 12.5, value: 15 });
    expect(result?.message).toContain('15 kg per hand');
  });

  it('separates assistance on both timed and repetition skills', () => {
    for (const exercise of ['wall-handstand', 'assisted-pistol-squat']) {
      const set = { exercise, assistance: 'wall', seconds: 15, reps: 15 };
      const prior = { ...set, seconds: 12, reps: 12 };
      expect(
        evaluateLivePR({ set, priorSessions: history({ ...prior, assistance: 'band' }) }),
      ).toBeNull();
      expect(evaluateLivePR({ set, priorSessions: history(prior) })?.previous).toBe(12);
    }
  });

  it('keeps added load distinct within a bodyweight movement in Progress and the timeline', () => {
    const exercise = 'pull-up-bw';
    const sessions = [0, 5, 0].map((load, i) => ({
      sessionId: String(i),
      date: `2026-12-0${i + 1}`,
      sets: [{ exercise, reps: [7, 10, 8][i], load, loadUnit: 'total' as const }],
    }));
    expect(calculateLiftProgress(sessions, exercise).history.map((s) => s.isPR)).toEqual([
      false,
      false,
      true,
    ]);
    expect(calculatePRTimeline(sessions, {})).toMatchObject([{ reps: 8, previousRecord: 7 }]);
  });
});
