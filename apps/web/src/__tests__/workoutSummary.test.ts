import { expect, it } from 'vitest';
import type { ISetLog } from '@fitness-app/shared';
import { summaryLabel, workoutSummary } from '../workoutSummary.ts';

it('counts unrated and extra rows, caps planned credit and includes timed skill work', () => {
  const set: ISetLog = {
    sessionId: 's',
    clientId: 'row',
    updatedAt: '2026-12-14T12:00:00Z',
    exercise: 'press',
    loadUnit: 'perHand',
    setIndex: 1,
    isWarmup: false,
    reps: 10,
  };
  const plan = [
    { exercise: 'press', sets: 1 },
    { exercise: 'hold', sets: 2, skill: true },
  ];
  expect(summaryLabel(workoutSummary(plan, [set]))).toBe(
    '1 set logged · 0 of 3 planned sets complete',
  );
  expect(
    workoutSummary(plan, [
      set,
      { ...set, rir: 0 },
      { ...set, rir: 4 },
      { ...set, exercise: 'hold', seconds: 10, reps: undefined },
      { ...set, isWarmup: true },
      { ...set, status: 'planned' },
      { ...set, status: 'skipped' },
      { ...set, deletedAt: set.updatedAt },
      { ...set, reps: 0 },
    ]),
  ).toEqual({ logged: 4, done: 2, total: 3 });
});
