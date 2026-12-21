import 'fake-indexeddb/auto';
import { getTodayDateIST, type ISetLog } from '@fitness-app/shared';
import { afterEach, expect, it, vi } from 'vitest';
import { api, ApiError, type ActivitySession } from '../api/client.ts';
import { db } from '../db/index.ts';
import { fetchActivity } from '../db/activity.ts';
import { calendarDays, totals } from '../activity.ts';
import { muscleActivity } from '../muscleActivity.ts';
import { skillMilestones } from '../skillMilestones.ts';

const date = '2024-02-29';
const range = { from: '2024-01-01', to: date, scope: 'range' as const };
const press: ISetLog = {
  exercise: 'press',
  reps: 8,
  rir: 2,
  isWarmup: false,
  loadUnit: 'perHand',
  clientId: 'client',
  sessionId: 'one',
  updatedAt: date,
  setIndex: 1,
};
const hold = { ...press, exercise: 'wall-handstand', seconds: 22, reps: undefined };
const session: ActivitySession = {
  _id: 'one',
  date,
  status: 'completed',
  planDayKey: 'D1',
  sets: [press],
};
afterEach(async () => {
  vi.restoreAllMocks();
  await db.syncQueue.clear();
  await db.cachedSessions.clear();
});

it('counts active days separately at IST midnight on leap day, including skills and legacy finishes', () => {
  const before = getTodayDateIST(new Date('2024-02-28T18:29:59Z'));
  const after = getTodayDateIST(new Date('2024-02-28T18:30:00Z'));
  const rows: ActivitySession[] = [
    session,
    { ...session, _id: 'two', sets: [hold], status: 'in_progress', finishedAt: date },
    { ...session, date: before, sets: [hold], status: undefined, finishedAt: before },
    {
      ...session,
      date: '2024-02-27',
      sets: [
        { ...press, deletedAt: date },
        { ...press, isWarmup: true },
        { ...press, status: 'planned' },
        { ...press, status: 'skipped' },
      ],
    },
    { ...session, date: '2024-02-26', status: 'skipped' },
    { ...session, date: '2024-02-25', deletedAt: date },
  ];
  const days = calendarDays(rows, 2024, after, true, (d) => d === '2024-02-25');
  expect(days.year).toHaveLength(366);
  expect(days.recent).toHaveLength(28);
  expect(totals(days.year)).toEqual({ days: 2, sessions: 3 });
  expect(days.year.slice(55, 61).map((d) => d.state)).toEqual([
    'Scheduled rest',
    'Skipped',
    'No workout',
    'Trained',
    'Trained',
    'Future',
  ]);
  expect(totals(calendarDays(rows, 2024, before, true, () => false).year)).toEqual({
    days: 1,
    sessions: 1,
  });
  expect(calendarDays([], 2024, '2024-01-01', false, () => true).recent[0]?.date).toBe(
    '2023-12-11',
  );
});

it('follows cursors, overlays pending changes by entity identity and does not replay a set when its server ID arrives', async () => {
  const read = vi
    .spyOn(api, 'getActivity')
    .mockResolvedValueOnce({
      sessions: [{ ...session, sets: [{ ...press, _id: 'server' }] }],
      nextCursor: 'b',
    })
    .mockResolvedValue({ sessions: [{ ...session, _id: 'two' }], nextCursor: null });
  const op = {
    opId: 'different',
    action: 'upsert' as const,
    clientId: 'client',
    updatedAt: date,
    createdAt: 1,
  };
  await db.syncQueue.bulkAdd([
    { ...op, entity: 'set', payload: { ...press, reps: 11 } },
    { ...op, opId: 'delete', entity: 'session', action: 'delete', clientId: 'two', payload: {} },
  ]);
  const data = await fetchActivity(range);
  expect(read).toHaveBeenLastCalledWith(range, 'b', undefined);
  expect(data.complete).toBe(true);
  expect(data.sessions).toMatchObject([{ _id: 'one', sets: [{ _id: 'server', reps: 11 }] }]);
  expect(await db.syncQueue.count()).toBe(2);
});

it('labels offline data as incomplete, applies a moved date and never masks an authentication rejection', async () => {
  await db.cachedSessions.put({
    ...session,
    clientId: 'one',
    updatedAt: date,
    sets: [hold],
    prescription: undefined,
  });
  await db.syncQueue.add({
    entity: 'session',
    action: 'upsert',
    opId: 'move',
    clientId: 'one',
    payload: { date: '2024-02-20' },
    updatedAt: date,
    createdAt: 1,
  });
  const read = vi.spyOn(api, 'getActivity').mockRejectedValueOnce(new TypeError('offline'));
  const data = await fetchActivity(range);
  expect(data.complete).toBe(false);
  const days = calendarDays(data.sessions, 2024, date, data.complete, () => true);
  expect(days.year.find((d) => d.date === '2024-02-20')?.count).toBe(1);
  expect(days.year.find((d) => d.date === date)?.state).toBe('Unknown');
  read.mockRejectedValueOnce(new ApiError('unauthorized', 401));
  await expect(fetchActivity(range)).rejects.toMatchObject({ status: 401 });
});

it('rejects a stalled cursor and drops partial server pages when a connection is lost', async () => {
  const page = { sessions: [session], nextCursor: 'b' };
  const get = vi.spyOn(api, 'getActivity').mockResolvedValue(page);
  await expect(fetchActivity(range)).rejects.toThrow('Invalid activity cursor');
  get.mockResolvedValueOnce(page).mockRejectedValueOnce(new TypeError('offline'));
  expect(await fetchActivity(range)).toMatchObject({ sessions: [], complete: false });
});

it('keeps local restores and a pending Finish in the calendar, then removes a deleted final set', async () => {
  const op = {
    entity: 'session' as const,
    action: 'upsert' as const,
    updatedAt: date,
    createdAt: 1,
  };
  await db.cachedSessions.put({
    ...session,
    clientId: 'one',
    updatedAt: date,
    prescription: undefined,
  });
  const second = {
    ...session,
    _id: 'two',
    status: 'in_progress' as const,
    sets: [{ ...hold, clientId: 'second', sessionId: 'two' }],
  };
  vi.spyOn(api, 'getActivity').mockResolvedValue({ sessions: [second], nextCursor: null });
  await db.syncQueue.bulkAdd([
    { ...op, opId: 'restore', clientId: 'one', payload: { deletedAt: null } },
    { ...op, opId: 'finish', clientId: 'two', payload: { status: 'completed', finishedAt: date } },
  ]);
  const count = async () =>
    totals(calendarDays((await fetchActivity(range)).sessions, 2024, date, true, () => false).year);
  expect(await count()).toEqual({ days: 1, sessions: 2 });
  await db.syncQueue.add({
    ...op,
    entity: 'set',
    action: 'delete',
    opId: 'remove',
    clientId: 'second',
    payload: { sessionId: 'two' },
  });
  expect(await count()).toEqual({ days: 1, sessions: 1 });
});

it('credits only performed primary muscles and recomputes contributors and elapsed days after correction', () => {
  const data = {
    complete: true,
    targets: { chest: { min: 2, max: 5 } },
    muscles: { press: 'chest', row: 'lats' },
    sessions: [
      {
        ...session,
        sets: [
          press,
          { ...press, rir: 3 },
          { ...press, exercise: 'row', rir: 0 },
          { ...press, exercise: 'other' },
          { ...press, exercise: 'explosive-high-pull-up' },
        ],
      },
    ],
  };
  const result = muscleActivity(data, date, date, {});
  expect(result.summary.totalHardSets).toBe(2);
  expect(result.details.get('lats')?.contributors.get('row')).toBe(1);
  expect(result.unknown.get('other')).toBe(1);
  expect(result.summary.muscles.map((m) => m.status)).toEqual(['below', 'unrated']);
  data.sessions[0]!.date = '2024-02-23';
  const moved = muscleActivity(data, date, date, {});
  expect(moved.summary.totalHardSets).toBe(0);
  expect(moved.details.get('chest')?.last).toEqual({ date: '2024-02-23', hardSets: 1, days: 6 });
  expect(
    muscleActivity({ ...data, complete: false }, date, date, {}).summary.muscles.every(
      (m) => m.status === 'unrated',
    ),
  ).toBe(true);
});

it('separates first hold, session peaks, total practice, assistance, and a corrected milestone', () => {
  const rows = [
    {
      ...session,
      sets: [
        { ...hold, seconds: 31 },
        { ...hold, seconds: 45, assistance: 'box' },
      ],
    },
    { ...session, date: '2024-02-24', sets: [hold, { ...hold, seconds: 27, setIndex: 2 }] },
  ];
  const result = skillMilestones(rows, hold.exercise);
  expect(result.total).toBe(125);
  expect(result.groups).toMatchObject([
    { first: { value: 22 }, best: 31, recent: [27, 31], goal: 30 },
    { best: 45, label: 'box' },
  ]);
  rows[0]!.sets[0]!.seconds = 28;
  expect(skillMilestones(rows, hold.exercise).groups[0]?.best).toBe(28);
});

it('requires verified per-side assistance and counts transition practice by session', () => {
  const exercise = 'assisted-pistol-squat';
  const pistol = { ...press, exercise, assistance: 'rail' };
  const rows = [true, false, undefined].map((perSide) => ({
    ...session,
    prescription: { kind: 'training', items: [{ exercise, perSide }] },
    sets: [pistol],
  }));
  const groups = skillMilestones(rows, exercise).groups;
  expect(groups[0]).toMatchObject({ unit: 'reps per side', goal: 5 });
  expect(groups[1]?.goal).toBeUndefined();
  expect(groups[2]?.best).toBeUndefined();
  expect(
    skillMilestones([{ ...rows[0]!, sets: [{ ...pistol, assistance: '' }] }], exercise).groups[0]
      ?.best,
  ).toBeUndefined();
  const drill = { ...press, exercise: 'feet-assisted-muscle-up-transition' };
  expect(
    skillMilestones(
      rows.map((s) => ({ ...s, sets: [drill, drill] })),
      drill.exercise,
    ),
  ).toMatchObject({ sessions: 3, total: 48, practiceGoal: 3 });
});
