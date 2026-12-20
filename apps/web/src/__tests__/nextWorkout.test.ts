import { expect, it } from 'vitest';
import {
  hybridDays,
  hybridTraining,
  shiftDateIST,
  type IPlanDay,
  type ISession,
} from '@fitness-app/shared';
import { nextWorkout } from '../nextWorkout.ts';

const training = { schedule: hybridTraining, originalDays: [], options: {} };
const moved: ISession = {
  date: '2026-12-23',
  planDayKey: 'D2',
  status: 'planned',
  prescription: hybridDays(hybridTraining, '2026-12-23', { minimum: true })[1]!,
};

it('prioritizes saved prescriptions and shifted keys over a recovery weekday', () => {
  expect(nextWorkout('2026-12-22', [moved], training)).toMatchObject({
    saved: true,
    date: moved.date,
    plan: { name: 'Lower A · minimum' },
  });
  expect(
    nextWorkout('2026-12-22', [{ ...moved, prescription: undefined }], training),
  ).toMatchObject({
    saved: false,
    date: moved.date,
    plan: { name: 'Lower A' },
  });
  expect(nextWorkout('2026-12-22', [{ ...moved, deletedAt: moved.date }], training)).toMatchObject({
    saved: false,
    date: '2026-12-24',
    plan: { name: 'Upper B' },
  });
});

it('honors skipped Friday and Saturday availability, including the re-entry weeks', () => {
  const park = { ...training, options: { saturday: 'Park' as const, consistent: true } };
  const skip: ISession = { date: '2027-01-22', planDayKey: 'D5', status: 'skipped' };
  expect(nextWorkout('2027-01-21', [skip], park)).toMatchObject({
    date: '2027-01-23',
    plan: { name: 'Optional · Park' },
  });
  expect(nextWorkout('2027-01-21', [skip], training)).toMatchObject({
    date: '2027-01-25',
    plan: { name: 'Upper A' },
  });
  expect(nextWorkout('2026-12-25', [], park)).toMatchObject({ date: '2026-12-28' });
});

it('rolls into Monday, stops at seven IST dates and never generates week 13', () => {
  const sunday = '2026-12-20';
  expect(nextWorkout(sunday, [], training)).toMatchObject({
    date: '2026-12-21',
    plan: { name: 'Upper A' },
  });
  const skips = Array.from({ length: 7 }, (_, i): ISession => ({
    date: shiftDateIST(sunday, i + 1),
    planDayKey: `D${i + 1}`,
    status: 'skipped',
  }));
  expect(nextWorkout(sunday, skips, training)).toBeNull();
  expect(nextWorkout('2027-03-10', [], training)).toMatchObject({ date: '2027-03-11' });
  expect(nextWorkout('2027-03-13', [], training)).toEqual({ kind: 'review' });
  expect(nextWorkout('2027-03-15', [], training)).toEqual({ kind: 'review' });
});

it('retains original plan days before Hybrid and handles an incomplete legacy cache', () => {
  const push: IPlanDay = {
    key: 'D1',
    kind: 'training',
    name: 'Push',
    items: [{ exercise: 'press', sets: 2, repMin: 8, repMax: 12, restSec: 90 }],
  };
  expect(nextWorkout('2026-12-06', [], { ...training, originalDays: [push] })).toMatchObject({
    plan: push,
  });
  expect(nextWorkout('2026-12-06', [], training)).toBeNull();
});
