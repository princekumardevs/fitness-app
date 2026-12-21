import { expect, it } from 'vitest';
import { hybridDays, hybridTraining, type ISession, type ISetLog } from '@fitness-app/shared';
import { nextSet, targetDetails, restCue } from '../restPreview.ts';

const upper = hybridDays(hybridTraining, hybridTraining.start)[0]!;
const [hold, pull, press, row] = upper.items;
const session: ISession = {
  _id: 'workout',
  planDayKey: 'D1',
  date: hybridTraining.start,
  prescription: upper,
  status: 'in_progress',
};
const work = (setIndex: number, change: Partial<ISetLog> = {}): ISetLog => ({
  setIndex,
  exercise: press!.exercise,
  sessionId: 'workout',
  clientId: `s${setIndex}`,
  updatedAt: '2026-12-21T05:00:00Z',
  isWarmup: false,
  loadUnit: 'perHand',
  load: 12.5,
  reps: 10,
  rir: 0,
  ...change,
});

it('bases rest cues on the previous working set and respects effort, load changes and skill work', () => {
  expect(restCue(press!, 2, [work(1)])).toContain('full rest');
  expect(restCue(press!, 2, [work(1, { rir: 2 })])).toContain('10 reps');
  expect(restCue(press!, 2, [work(1, { rir: 2 }), work(2, { load: 15 })])).toBeUndefined();
  expect(restCue(press!, 2, [work(1, { status: 'skipped' })])).toBeUndefined();
  expect(restCue(hold!, 2, [work(1)])).toBeUndefined();
});

it('uses the first outstanding working slot even with out-of-order ratings and corrections', () => {
  const preview = (...sets: ISetLog[]) =>
    nextSet(press!.exercise, session, upper.items, new Map([[press!.exercise, sets]]));
  expect(preview(work(1), work(2))).toMatchObject({ number: 3, item: press });
  expect(preview(work(2), work(1, { rir: undefined }))).toMatchObject({ number: 1 });
  expect(
    preview(
      work(1, { isWarmup: true }),
      work(2, { deletedAt: session.date }),
      work(3),
      work(4, { status: 'planned' }),
    ),
  ).toMatchObject({ number: 2 });
  expect(preview(work(1, { reps: undefined }), work(2))).toMatchObject({ number: 1 });
  expect(preview(work(1), work(2, { status: 'skipped' }), work(3))).toMatchObject({
    number: 1,
    item: row,
  });
});

it('moves past skipped exercises, counts holds without RIR and reviews earlier work before finish', () => {
  const items = [hold!, pull!, press!];
  const groups = new Map([
    [
      hold!.exercise,
      [1, 2, 3].map((i) =>
        work(i, {
          exercise: hold!.exercise,
          seconds: 20,
          reps: undefined,
          rir: undefined,
        }),
      ),
    ],
  ]);
  const skipped: ISession = {
    ...session,
    exercises: [{ exercise: pull!.exercise, status: 'skipped' }],
  };
  expect(nextSet(hold!.exercise, skipped, items, groups)).toMatchObject({ item: press, number: 1 });
  groups.set(press!.exercise, [work(1), work(2), work(3)]);
  expect(nextSet(press!.exercise, session, items, groups)).toEqual({ kind: 'remaining', index: 1 });
  expect(nextSet(press!.exercise, skipped, items, groups)).toEqual({ kind: 'review' });
  expect(nextSet('missing', skipped, items, groups)).toBeNull();
});

it('matches the card range, exact load and original unit, including a zero rating', () => {
  const prior = [work(1), work(2, { load: 15, reps: 13 })];
  expect(targetDetails(press!, 2, [work(1, { load: 15 })], prior)).toEqual({
    range: '12–20 reps',
    suggestion: '15 kg per hand',
    result: '13 reps at RIR 0',
  });
  expect(targetDetails(press!, 2, [work(1)], prior).result).toBeUndefined();
  expect(
    targetDetails(press!, 2, [work(1, { loadUnit: 'total', load: 15 })], prior).result,
  ).toBeUndefined();
  expect(
    targetDetails(press!, 2, [work(1, { load: undefined })], prior).suggestion,
  ).toBeUndefined();
  expect(targetDetails(press!, 1, [], []).suggestion).toBeUndefined();
  expect(targetDetails(row!, 1, [], []).range).toBe('10–20 reps per side');
  expect(
    targetDetails(
      hold!,
      1,
      [],
      [
        work(1, {
          exercise: hold!.exercise,
          load: 0,
          seconds: 22,
          rir: undefined,
          reps: undefined,
        }),
      ],
    ),
  ).toEqual({
    range: '15–30 seconds',
    suggestion: undefined,
    result: '22 seconds',
  });
});
