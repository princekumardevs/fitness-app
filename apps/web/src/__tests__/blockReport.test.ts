import { expect, it } from 'vitest';
import { computeWeeklyRows, shiftDateIST, type ISetLog } from '@fitness-app/shared';
import type { ActivitySession } from '../api/client.ts';
import { calendarDays, totals } from '../activity.ts';
import { blockRange, buildBlockReport, measurementChanges, weeklyWeights } from '../blockReport.ts';
import { muscleActivity } from '../muscleActivity.ts';

const start = '2026-12-21';
const range = blockRange(start, '2027-03-15');
const press: ISetLog = {
  exercise: 'incline-db-press',
  setIndex: 1,
  load: 10,
  loadUnit: 'perHand',
  reps: 8,
  rir: 2,
  clientId: 'press',
  sessionId: 'one',
  updatedAt: start,
  isWarmup: false,
};
const hold = { ...press, exercise: 'wall-handstand', reps: undefined, seconds: 25, load: 0 };
const muscles = { [press.exercise]: 'chest' };
const targets = { chest: { min: 2, max: 3 } };

function workout(day: number, changes: Partial<ActivitySession> = {}): ActivitySession {
  return {
    _id: String(day),
    date: shiftDateIST(start, day),
    planDayKey: 'D1',
    status: 'completed',
    sets: [press],
    ...changes,
  };
}

it('matches Progress days and Volume across 12 IST weeks using the actual dates in History', () => {
  const sessions = [
    workout(83, {
      sets: [
        { ...press, reps: 11 },
        { ...hold, seconds: 32 },
      ],
    }),
    workout(7, { sets: [{ ...press, loadUnit: 'total', reps: 14 }] }),
    workout(2, { sets: [press, { ...press, reps: 6, setIndex: 2 }, hold] }), // D1 moved to Wednesday
    workout(2, { _id: 'extra', status: undefined, finishedAt: start, sets: [hold] }),
    workout(3, { status: 'skipped' }),
    workout(14, { deletedAt: start }),
    workout(15, { status: 'in_progress' }),
    workout(16, { status: 'planned' }),
    workout(17, {
      sets: [
        { ...press, deletedAt: start },
        { ...press, isWarmup: true },
        { ...press, status: 'skipped' },
        { ...press, status: 'planned' },
      ],
    }),
    workout(18, { sets: [] }),
    workout(21, { status: 'in_progress', finishedAt: '2027-01-11T01:00:00Z' }),
    workout(-1),
    workout(84),
  ];
  const data = { complete: true, sessions, muscles, targets };
  const report = buildBlockReport(range, data);
  expect(range.to).toBe('2027-03-14');
  expect(report.weeks).toHaveLength(12);
  expect(report).toMatchObject({ days: 4, workouts: 5, skips: 1 });
  const calendar = [2026, 2027]
    .flatMap((year) => calendarDays(sessions, year, range.today, true, () => false).year)
    .filter((day) => day.date >= start && day.date <= range.to);
  expect(totals(calendar)).toEqual({ days: report.days, sessions: report.workouts });
  expect(report.weeks[0]).toMatchObject({
    from: start,
    to: '2026-12-27',
    days: 1,
    workouts: 2,
    skips: 1,
    hardSets: 2,
    partial: false,
    muscles: [{ muscle: 'chest', targetMin: 2, targetMax: 3, status: 'optimal' }],
  });
  expect(report.weeks[0]?.hardSets).toBe(
    muscleActivity(data, start, range.today, {}).summary.totalHardSets,
  );
  expect(report.weeks[2]).toMatchObject({ workouts: 0, hardSets: 0, partial: false });
  expect(report.weeks.at(-1)).toMatchObject({ to: range.to, workouts: 1, partial: false });
  expect(report.strength).toHaveLength(2);
  expect(report.strength[0]?.results.map((r) => r.reps)).toEqual([8, 8, 11]);
  expect(report.strength[1]?.results).toEqual([{ date: '2026-12-28', reps: 14 }]);
  expect(report.skills).toMatchObject([
    {
      sessions: 3,
      groups: [
        {
          first: { value: 25 },
          latest: { value: 32 },
          best: 32,
          bestDate: range.to,
          goal: 30,
        },
      ],
    },
  ]);
});

it('separates load, assistance, and saved per-side prescriptions for comparable work', () => {
  const exercise = 'assisted-pistol-squat';
  const sessions = [true, false, undefined].map((perSide, i) =>
    workout(i, {
      prescription: { kind: 'training', items: [{ exercise, perSide }] },
      sets: [
        { ...press, exercise, load: 0, assistance: 'rail' },
        { ...press, load: i === 0 ? 10 : 12, assistance: i === 2 ? 'band' : undefined },
      ],
    }),
  );
  const report = buildBlockReport(range, { complete: true, sessions });
  expect(report.strength.map((group) => group.results.length)).toEqual([1, 1, 1]);
  expect(report.skills[0]?.groups).toMatchObject([
    { unit: 'reps per side', best: 8, goal: 5 },
    { unit: 'combined reps', goal: undefined },
    { comparable: false, best: undefined },
  ]);
});

it('cuts off the current week today and withholds target ratings for partial history', () => {
  const current = blockRange(start, '2026-12-29');
  const data = { complete: true, sessions: [workout(8), workout(9)], muscles, targets };
  const report = buildBlockReport(current, data);
  expect(report.workouts).toBe(1);
  expect(report.weeks).toHaveLength(2);
  expect(report.weeks[1]).toMatchObject({
    to: current.today,
    partial: true,
    hardSets: 1,
    muscles: [{ status: 'unrated' }],
  });
  const offline = buildBlockReport(current, { ...data, complete: false });
  expect(offline.weeks[0]).toMatchObject({ partial: true, muscles: [] });
  expect(buildBlockReport(blockRange(start, '2026-12-20'), data).weeks).toEqual([]);
});

it('matches the weekly Health averages and dates each measurement field independently', () => {
  const logs = [
    { date: start, weightKg: 70 },
    { date: '2026-12-23', weightKg: 71 },
    { date: '2026-12-24', weightKg: null },
    { date: range.to, weightKg: 69 },
  ];
  const weights = weeklyWeights(range, [...logs, { date: range.today, weightKg: 100 }]);
  expect(weights.map((w) => w.kg)).toEqual(
    computeWeeklyRows(logs, range.today).map((w) => w.weightAvg),
  );
  expect(weights).toEqual([
    { from: start, to: '2026-12-27', kg: 70.5, samples: 2 },
    { from: '2027-03-08', to: range.to, kg: 69, samples: 1 },
  ]);
  expect(
    measurementChanges(range, [
      { date: range.to, waist: 86 },
      { date: start, arm: 34 },
      { date: '2027-01-22', waist: 90 },
      { date: range.today, arm: 37 },
    ]),
  ).toEqual([
    {
      field: 'waist',
      samples: 2,
      first: { date: '2027-01-22', cm: 90 },
      last: { date: range.to, cm: 86 },
    },
    { field: 'arm', samples: 1, first: { date: start, cm: 34 }, last: { date: start, cm: 34 } },
  ]);
});
