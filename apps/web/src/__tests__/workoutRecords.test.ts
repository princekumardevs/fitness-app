import { describe, expect, it } from 'vitest';
import { calculateLiftProgress, livePRSignature, type ISetLog } from '@fitness-app/shared';
import type { SessionDetailResponse } from '../api/client.ts';
import { recordBaseline, workoutRecords } from '../workoutRecords.ts';

const slug = 'incline-db-press';
const row = (setIndex: number, reps: number, edit: Partial<ISetLog> = {}): ISetLog => ({
  exercise: slug,
  setIndex,
  clientId: `row-${setIndex}`,
  sessionId: 'active',
  load: 15,
  loadUnit: 'perHand',
  reps,
  rir: 0,
  isWarmup: false,
  updatedAt: '2026-12-21T01:00:00Z',
  ...edit,
});
const session: SessionDetailResponse = {
  _id: 'active',
  date: '2026-12-21',
  planDayKey: 'D1',
  status: 'in_progress',
  sets: [],
};
const previous = { sessionId: 'past', date: '2026-12-14', sets: [row(1, 13)] };
const history = calculateLiftProgress([previous], slug);
const baseline = recordBaseline(session, slug, history);
const confirmed = (...sets: ISetLog[]) =>
  new Map(sets.map((s) => [s.clientId, livePRSignature(s)]));

describe('workout record feedback', () => {
  it('requires a known completed comparison and excludes later or ambiguous dates', () => {
    const later = { ...previous, sessionId: 'future', date: '2026-12-22' };
    expect(
      recordBaseline(session, slug, calculateLiftProgress([previous, later], slug)).priorSessions,
    ).toEqual([previous]);
    for (const point of [
      { ...previous, date: session.date },
      { ...history.history[0]!, sets: undefined },
    ]) {
      expect(
        recordBaseline(session, slug, {
          ...history,
          history: [{ ...history.history[0]!, ...point }],
        }).source,
      ).toBe('session');
    }
  });

  it('keeps a first attempt quiet, uses confirmation order and rebuilds a short recap without replay', () => {
    const first = row(2, 14);
    const second = row(1, 15);
    const values = { ...session, sets: [second, first] };
    const results = workoutRecords(values, new Map(), confirmed(first, second));
    expect(results.inline.get(slug)?.size).toBe(1);
    expect(results.inline.get(slug)?.get(second.clientId)).toContain('Best this session');
    const synced = { ...second, _id: 'server-2', status: 'done' as const, updatedAt: 'later' };
    const fromServer = { ...session, sets: [synced, first] };
    expect(workoutRecords(fromServer, new Map(), confirmed(first, second))).toEqual(results);
    const reopened = workoutRecords(fromServer, new Map([[slug, baseline]]), new Map());
    expect(reopened.inline.size).toBe(0);
    expect(reopened.recap).toEqual([
      'Incline DB Press · Best at 15 kg per hand: 15 reps · previous best 13',
    ]);
  });

  it('removes stale claims on correction, undo, deletion or exercise skip', () => {
    const set = row(1, 14);
    const records = (sets: ISetLog[], edits: Partial<SessionDetailResponse> = {}) =>
      workoutRecords({ ...session, sets, ...edits }, new Map([[slug, baseline]]), confirmed(set));
    expect(records([set]).recap).toHaveLength(1);
    for (const sets of [
      [],
      [row(1, 13)],
      [row(1, 14, { rir: undefined })],
      [row(1, 14, { status: 'skipped' })],
    ]) {
      expect(records(sets)).toEqual({ inline: new Map(), recap: [] });
    }
    expect(records([set], { exercises: [{ exercise: slug, status: 'skipped' }] }).recap).toEqual(
      [],
    );
    expect(records([set]).recap).toHaveLength(1);
  });

  it('withdraws lower-load rep records once heavier work is confirmed, and restores on undo', () => {
    const first = row(1, 14);
    const heavier = row(2, 8, { load: 17.5 });
    const prior = { ...previous, sessionId: 'heavier', sets: [row(1, 10, { load: 17.5 })] };
    const baselines = new Map([[slug, { ...baseline, priorSessions: [previous, prior] }]]);
    const result = (second: ISetLog) =>
      workoutRecords({ ...session, sets: [first, second] }, baselines, confirmed(first, second));
    expect(result(heavier).recap).toEqual([]);
    expect(result(heavier).inline.size).toBe(0);
    expect(result({ ...heavier, rir: undefined }).recap[0]).toContain('14 reps');
  });

  it('checks assistance against the actual last completed session and labels partial evidence', () => {
    const skill = 'wall-handstand';
    const hold = row(1, 0, {
      exercise: skill,
      sessionId: 'past',
      load: 0,
      loadUnit: 'total',
      seconds: 22,
      assistance: 'wall',
    });
    const insights = calculateLiftProgress(
      [
        { ...previous, sessionId: 'older', date: '2026-12-01', sets: [{ seconds: 30 }] },
        { ...previous, sets: [{ seconds: 22 }] },
      ],
      skill,
    );
    const withPrior = {
      ...session,
      lastSetsByExercise: { [skill]: { sessionDate: previous.date, sets: [hold] } },
    };
    const last = recordBaseline(withPrior, skill, insights);
    expect(last.source).toBe('last');
    const attempt = { ...hold, sessionId: 'active', seconds: 27 };
    const result = (set: ISetLog) =>
      workoutRecords({ ...session, sets: [set] }, new Map([[skill, last]]), confirmed(set));
    expect(result(attempt).recap[0]).toContain('Better than last session');
    expect(result({ ...attempt, assistance: 'band' }).recap).toEqual([]);
    expect(recordBaseline(session, skill, insights).source).toBe('session');
  });
});
