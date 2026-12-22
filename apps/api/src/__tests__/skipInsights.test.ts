/**
 * Skip Insights API tests
 * Tests for:
 *   GET /api/v1/insights/skip-reasons
 *   GET /api/v1/insights/most-skipped-exercises
 *   GET /api/v1/insights/planned-vs-completed-sets
 *   GET /api/v1/insights/adherence
 *
 * Uses MongoMemoryServer — must be run with BypassSandbox: true (network needed).
 */
import { getTodayDateIST, scheduledDays } from '@fitness-app/shared';
import { vi, describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import jwt from 'jsonwebtoken';
import { app } from '../app.js';
import { connectDb, disconnectDb } from '../db.js';
import { Session } from '../models/Session.js';
import { SetLog, type ISetLog } from '../models/SetLog.js';
import { Exercise } from '../models/Exercise.js';
import { PlanDay } from '../models/PlanDay.js';
import { loadAdherence } from '../services/adherence.js';
import { get_deload, get_exercise_history, get_volume } from '../services/coachTools.js';

let mongod: MongoMemoryServer;
let token: string;
let setCounter = 0;

// These fixtures represent unprescribed sessions before the Hybrid switch.
function legacyDates() {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-17T07:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });
}

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await connectDb(mongod.getUri());
  process.env['JWT_SECRET'] = 'test-secret-key-32-characters-long!';
  token = jwt.sign({ userId: 'u1' }, process.env['JWT_SECRET']);
});

afterAll(async () => {
  await disconnectDb();
  await mongod.stop();
});

beforeEach(async () => {
  setCounter = 0;
  await Promise.all([
    Session.deleteMany({}),
    SetLog.deleteMany({}),
    Exercise.deleteMany({}),
    PlanDay.deleteMany({}),
  ]);
});

// ─── Seed helpers ─────────────────────────────────────────────────────────────

async function seedExercise(slug: string, name: string, muscle: string) {
  return Exercise.create({
    slug,
    name,
    primaryMuscle: muscle,
    type: 'load',
    increment: 2.5,
  });
}

async function seedSession(overrides: Record<string, unknown> = {}) {
  return Session.create({
    date: getTodayDateIST(),
    planDayKey: 'D1',
    status: 'completed',
    ...overrides,
  });
}

async function seedSet(sessionId: ISetLog['sessionId'], overrides: Record<string, unknown> = {}) {
  setCounter += 1;
  return SetLog.create({
    sessionId,
    exercise: 'squat',
    setIndex: setCounter,
    reps: 5,
    load: 100,
    isWarmup: false,
    status: 'done',
    clientId: `test-set-${setCounter}-${Date.now()}`,
    updatedAt: new Date(),
    ...overrides,
  });
}

// ─── GET /api/v1/insights/skip-reasons ───────────────────────────────────────

it('counts only four Hybrid days from Monday and leaves the opening weekend free', async () => {
  await PlanDay.create({ key: 'D6', kind: 'training', name: 'Legs B', items: [] });
  const weekend = await loadAdherence(1, '2026-12-20');
  expect(weekend.adherence.plannedSessions).toBe(0);
  await seedSession({ date: '2026-12-21', prescription: scheduledDays(null, '2026-12-21')![0] });
  await seedSession({ date: '2026-12-22', planDayKey: 'D2' });
  const first = await loadAdherence(1, '2026-12-27');
  expect(first.adherence).toMatchObject({ plannedSessions: 4, completedSessions: 1 });
});

describe('historical completion', () => {
  legacyDates();
  const insights = (path: string) =>
    request(app)
      .get('/api/v1/insights/' + path)
      .set('Authorization', 'Bearer ' + token)
      .expect(200);

  it('counts finished legacy workouts while live volume also includes ongoing work', async () => {
    await seedExercise('squat', 'Squat', 'quads');
    const finishedAt = new Date();
    // Bypass the model default so status is genuinely absent in BSON.
    const rows = [
      { finishedAt },
      { status: 'in_progress', finishedAt },
      { status: 'completed' },
      { status: 'in_progress' },
      { status: 'skipped', finishedAt },
      { status: 'planned', finishedAt },
      { status: 'completed', deletedAt: finishedAt },
      { finishedAt, deletedAt: finishedAt },
      {},
      { finishedAt: null },
      { finishedAt: 'invalid' },
    ];
    for (const [i, row] of rows.entries()) {
      const { insertedId } = await Session.collection.insertOne({
        date: getTodayDateIST(),
        planDayKey: 'D1',
        ...row,
      });
      await seedSet(insertedId, { load: 10 + i, rir: 1 });
    }
    const lifts = await insights('lifts?exercise=squat');
    expect(lifts.body.history).toHaveLength(3);
    expect(lifts.body.maxLoad).toBe(12);
    expect((await insights('adherence')).body.completedSessions).toBe(3);
    const volume = (await insights('volume')).body;
    expect(volume.totalHardSets).toBe(4);
    const coachVolume = await get_volume();
    expect(coachVolume).toMatchObject({ totalHardSets: 4 });
    expect(coachVolume).toEqual(volume);
    expect(await get_exercise_history({ exerciseSlug: 'squat' })).toMatchObject({
      bestSet: { load: 12 },
    });
  });

  it('includes a newly finished workout immediately and excludes it again on resume', async () => {
    const workout = await seedSession({ status: 'in_progress' });
    await seedSet(workout._id);
    const patch = (data: object) =>
      request(app)
        .patch('/api/v1/sessions/' + workout.id)
        .set('Authorization', 'Bearer ' + token)
        .send(data)
        .expect(200);
    const history = async () => (await insights('lifts?exercise=squat')).body.history;
    expect(await history()).toHaveLength(0);
    const finishedAt = new Date().toISOString();
    expect((await patch({ status: 'completed', finishedAt })).body).toMatchObject({
      status: 'completed',
      finishedAt,
    });
    expect(await history()).toHaveLength(1);
    await patch({ status: 'skipped' });
    await patch({ status: 'in_progress', finishedAt: null });
    expect(await history()).toHaveLength(0);
  });
});

describe('GET /api/v1/insights/skip-reasons', () => {
  it('returns empty breakdown when no skips this week', async () => {
    await seedSession({ status: 'completed' });
    const res = await request(app)
      .get('/api/v1/insights/skip-reasons')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.breakdown).toEqual([]);
  });

  it('counts session-level skip reasons', async () => {
    await seedSession({ status: 'skipped', skipReason: 'sick' });
    await seedSession({ status: 'skipped', skipReason: 'sick' });
    await seedSession({ status: 'skipped', skipReason: 'fatigue_sleep' });

    const res = await request(app)
      .get('/api/v1/insights/skip-reasons')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    const breakdown: Array<{ reason: string; count: number }> = res.body.breakdown;
    const sick = breakdown.find((b) => b.reason === 'sick');
    const fatigue = breakdown.find((b) => b.reason === 'fatigue_sleep');
    expect(sick?.count).toBe(2);
    expect(fatigue?.count).toBe(1);
  });

  it('also counts set-level skip reasons', async () => {
    const session = await seedSession({ status: 'in_progress' });
    await seedSet(session._id, { status: 'skipped', skipReason: 'equipment' });
    await seedSet(session._id, { status: 'skipped', skipReason: 'equipment' });

    const res = await request(app)
      .get('/api/v1/insights/skip-reasons')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    const breakdown: Array<{ reason: string; count: number }> = res.body.breakdown;
    const equipment = breakdown.find((b) => b.reason === 'equipment');
    expect(equipment?.count).toBe(2);
  });
});

// ─── GET /api/v1/insights/most-skipped-exercises ─────────────────────────────

describe('GET /api/v1/insights/most-skipped-exercises', () => {
  it('returns empty list when no skips exist', async () => {
    const res = await request(app)
      .get('/api/v1/insights/most-skipped-exercises')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.exercises).toEqual([]);
  });

  it('returns exercises sorted by skip count descending', async () => {
    await seedExercise('squat', 'Squat', 'quads');
    await seedExercise('bench-press', 'Bench Press', 'chest');

    const session = await seedSession();
    // 3 skipped squat sets, 1 skipped bench set
    await seedSet(session._id, { exercise: 'squat', status: 'skipped' });
    await seedSet(session._id, { exercise: 'squat', status: 'skipped' });
    await seedSet(session._id, { exercise: 'squat', status: 'skipped' });
    await seedSet(session._id, { exercise: 'bench-press', status: 'skipped' });

    const res = await request(app)
      .get('/api/v1/insights/most-skipped-exercises')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    const exercises: Array<{ slug: string; count: number }> = res.body.exercises;
    expect(exercises[0]?.slug).toBe('squat');
    expect(exercises[0]?.count).toBe(3);
    expect(exercises[1]?.slug).toBe('bench-press');
    expect(exercises[1]?.count).toBe(1);
  });
});

// ─── GET /api/v1/insights/planned-vs-completed-sets ──────────────────────────

describe('GET /api/v1/insights/planned-vs-completed-sets', () => {
  legacyDates();

  it('defaults to the Hybrid schedule during its first training week', async () => {
    vi.setSystemTime(new Date('2026-12-22T07:00:00Z'));
    await seedExercise('squat', 'Squat', 'quads');
    await seedExercise('heel-elevated-goblet-squat', 'Heel-Elevated Goblet Squat', 'quads');
    await PlanDay.create({
      key: 'D1',
      name: 'Day 1 – Lower',
      kind: 'training',
      items: [{ exercise: 'squat', sets: 4, repMin: 5, repMax: 8, restSec: 180 }],
    });
    const session = await seedSession({
      planDayKey: 'D2',
      prescription: scheduledDays(null, '2026-12-22')![1],
    });
    await seedSet(session._id, { exercise: 'heel-elevated-goblet-squat' });
    await seedSet(session._id, { exercise: 'heel-elevated-goblet-squat' });
    await seedSet(session._id, { exercise: 'db-reverse-lunge' });
    const res = await request(app)
      .get('/api/v1/insights/planned-vs-completed-sets')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(res.body.weekStart).toBe('2026-12-21');
    expect(res.body.muscles).toContainEqual({
      muscle: 'quads',
      planned: 6, // Two goblet sets on each lower day, plus two reverse lunges.
      completed: 3,
      completionRate: 50,
    });
  });

  it('returns completion rate = 0 when all sets are skipped', async () => {
    await seedExercise('squat', 'Squat', 'quads');
    await PlanDay.create({
      key: 'D1',
      name: 'Day 1 – Lower',
      kind: 'training',
      items: [{ exercise: 'squat', sets: 3, repMin: 5, repMax: 8, restSec: 180 }],
    });

    const session = await seedSession();
    await seedSet(session._id, { exercise: 'squat', status: 'skipped' });
    await seedSet(session._id, { exercise: 'squat', status: 'skipped' });
    await seedSet(session._id, { exercise: 'squat', status: 'skipped' });

    const res = await request(app)
      .get('/api/v1/insights/planned-vs-completed-sets')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    const quads = res.body.muscles.find((m: { muscle: string }) => m.muscle === 'quads');
    // 3 planned, 0 completed (all skipped)
    expect(quads?.planned).toBe(3);
    expect(quads?.completed).toBe(0);
    expect(quads?.completionRate).toBe(0);
  });

  it('calculates correct completion rate for partial completion', async () => {
    await seedExercise('squat', 'Squat', 'quads');
    await PlanDay.create({
      key: 'D1',
      name: 'Day 1 – Lower',
      kind: 'training',
      items: [{ exercise: 'squat', sets: 4, repMin: 5, repMax: 8, restSec: 180 }],
    });

    const session = await seedSession();
    // 2 done, 2 skipped → 50%
    await seedSet(session._id, { exercise: 'squat', status: 'done' });
    await seedSet(session._id, { exercise: 'squat', status: 'done' });
    await seedSet(session._id, { exercise: 'squat', status: 'skipped' });
    await seedSet(session._id, { exercise: 'squat', status: 'skipped' });

    const res = await request(app)
      .get('/api/v1/insights/planned-vs-completed-sets')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    const quads = res.body.muscles.find((m: { muscle: string }) => m.muscle === 'quads');
    expect(quads?.completed).toBe(2);
    // completionRate = 2/4 * 100 = 50
    expect(quads?.completionRate).toBe(50);
  });
});

// ─── GET /api/v1/insights/adherence ──────────────────────────────────────────

describe('GET /api/v1/insights/adherence', () => {
  legacyDates();
  it('returns 100% adherence with all completed sessions', async () => {
    await seedSession({ status: 'completed' });
    await seedSession({ status: 'completed' });

    const res = await request(app)
      .get('/api/v1/insights/adherence')
      .set('Authorization', `Bearer ${token}`)
      .query({ weeks: '1' });
    expect(res.status).toBe(200);
    expect(res.body.completedSessions).toBe(2);
    expect(res.body.adherencePercent).toBe(100);
    expect(res.body.excusedSkips).toBe(0);
    expect(res.body.unexcusedSkips).toBe(0);
  });

  it('separates excused and unexcused skips', async () => {
    await seedSession({ status: 'completed' });
    await seedSession({ status: 'skipped', skipReason: 'sick' }); // excused
    await seedSession({ status: 'skipped', skipReason: 'motivation' }); // unexcused

    const res = await request(app)
      .get('/api/v1/insights/adherence')
      .set('Authorization', `Bearer ${token}`)
      .query({ weeks: '1' });
    expect(res.status).toBe(200);
    expect(res.body.excusedSkips).toBe(1);
    expect(res.body.unexcusedSkips).toBe(1);
    expect(res.body.excusedBreakdown.sick).toBe(1);
  });

  it('includes weeklyBreakdown array', async () => {
    await seedSession({ status: 'completed' });

    const res = await request(app)
      .get('/api/v1/insights/adherence')
      .set('Authorization', `Bearer ${token}`)
      .query({ weeks: '4' });
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.weeklyBreakdown)).toBe(true);
    expect(res.body.weeklyBreakdown).toHaveLength(4);
  });
});

describe('analytics eligibility', () => {
  const get = (path: string) =>
    request(app)
      .get('/api/v1/insights/' + path)
      .set('Authorization', 'Bearer ' + token)
      .expect(200);
  it('uses exactly seven IST dates and counts scheduled training days even without logs', async () => {
    await PlanDay.insertMany(
      Array.from({ length: 7 }, (_, i) => ({
        key: 'D' + (i + 1),
        name: 'Day',
        kind: i === 6 ? 'rest' : 'training',
      })),
    );
    await seedSession({ date: '2026-11-01', planDayKey: 'D7' });
    await seedSession({ date: '2026-11-02' });
    await seedSession({
      date: '2026-11-03',
      planDayKey: 'D2',
      status: 'skipped',
      skipReason: 'sick',
    });
    await seedSession({ date: '2026-11-04', planDayKey: 'D3', deletedAt: new Date() });
    await seedSession({ date: '2026-11-05', planDayKey: 'D4', status: 'in_progress' });
    await seedSession({ date: '2026-11-09' });
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-11-07T18:30:00Z'));
      const { body } = await get('adherence?weeks=1');
      expect(body).toMatchObject({
        completedSessions: 1,
        plannedSessions: 6,
        adherencePercent: 17,
        adherenceExcludingExcused: 0.2,
        weeklyBreakdown: [{ weekStart: '2026-11-02', planned: 6, completed: 1, excused: 1 }],
      });
    } finally {
      vi.useRealTimers();
    }
  });
  it('excludes deleted and skipped work from records, review and completed muscle sets', async () => {
    await seedExercise('squat', 'Squat', 'quads');
    const date = '2026-11-02';
    const session = await seedSession({ date });
    await seedSet(session._id, { load: 10, reps: 6, rir: 1 });
    await seedSet(session._id, { load: 12.5, rir: 1, status: 'skipped' });
    await seedSet(session._id, { load: 15, rir: 1, deletedAt: new Date() });
    for (const overrides of [
      { status: 'skipped' },
      { deletedAt: new Date() },
      { status: 'planned' },
      { status: 'in_progress' },
    ]) {
      const invalid = await seedSession({ date, ...overrides });
      await seedSet(invalid._id, { load: 15, rir: 1 });
    }
    const review = await get('weekly-review?week=' + date);
    expect.soft(review.body.metrics).toMatchObject({
      totalWorkouts: 1,
      totalHardSets: 1,
      topMusclesByVolume: [{ muscle: 'quads', hardSets: 1 }],
      prsHit: [],
    });
    expect
      .soft((await get('pr-timeline')).body.events)
      .toMatchObject([{ load: 10, estimated1RM: 12 }]);
    expect((await get('planned-vs-completed-sets?week=' + date)).body.muscles).toMatchObject([
      { muscle: 'quads', completed: 1 },
    ]);
  });
  it('finds the last working session before warmup-only and skipped sessions', async () => {
    await seedExercise('squat', 'Squat', 'quads');
    const valid = await seedSession({ date: '2026-11-02' });
    await seedSet(valid._id, { load: 5, rir: 1 });
    const warmup = await seedSession({ date: '2026-11-03' });
    await seedSet(warmup._id, { load: 10, isWarmup: true });
    const skipped = await seedSession({ date: '2026-11-04', status: 'skipped' });
    await seedSet(skipped._id, { load: 15 });
    expect((await get('progression?exercise=squat')).body).toMatchObject({
      suggestedLoad: 5,
      action: 'beat_reps',
    });
  });
});

it('respects a zero increment for an unloaded bodyweight exercise', async () => {
  await Exercise.create({
    slug: 'pushup',
    name: 'Pushup',
    type: 'bodyweight',
    increment: 0,
    primaryMuscle: 'chest',
  });
  const session = await seedSession({ date: '2026-11-03' });
  for (let i = 0; i < 3; i++)
    await seedSet(session._id, { exercise: 'pushup', load: 0, reps: 12, rir: 1 });
  const { body } = await request(app)
    .get('/api/v1/insights/progression?exercise=pushup')
    .set('Authorization', 'Bearer ' + token)
    .expect(200);
  expect(body.action).toBe('add_reps');
});

it('counts a shifted Friday workout on Saturday once and ignores rest days', async () => {
  await PlanDay.insertMany(
    Array.from({ length: 7 }, (_, i) => ({
      key: 'D' + (i + 1),
      name: 'Day',
      kind: i >= 5 ? 'rest' : 'training',
    })),
  );
  await seedSession({
    date: '2026-11-06',
    planDayKey: 'D5',
    status: 'skipped',
    skipReason: 'travel',
  });
  await seedSession({ date: '2026-11-07', planDayKey: 'D5' });
  await seedSession({
    date: '2026-11-08',
    planDayKey: 'D7',
    status: 'skipped',
    skipReason: 'sick',
  });
  vi.useFakeTimers({ toFake: ['Date'] });
  try {
    vi.setSystemTime(new Date('2026-11-08T18:29:59Z'));
    const { body } = await request(app)
      .get('/api/v1/insights/adherence?weeks=1')
      .set('Authorization', 'Bearer ' + token)
      .expect(200);
    expect(body).toMatchObject({
      plannedSessions: 5,
      completedSessions: 1,
      adherencePercent: 20,
      adherenceExcludingExcused: 0.2,
    });
  } finally {
    vi.useRealTimers();
  }
});

it('compares the last two completed workouts with working sets for deload', async () => {
  for (const [index, reps] of [10, 8, 0, 12].entries()) {
    const session = await seedSession({
      date: '2026-11-0' + (index + 1),
      fatigue: 4,
      status: index === 3 ? 'in_progress' : 'completed',
    });
    for (const exercise of ['press', 'curl', 'row'])
      await seedSet(session._id, { exercise, reps: reps || 10, isWarmup: !reps });
  }
  const { body } = await request(app)
    .get('/api/v1/insights/deload')
    .set('Authorization', 'Bearer ' + token)
    .expect(200);
  expect(body).toMatchObject({ suggestDeload: true, dropCount: 3 });
  expect(await get_deload()).toEqual({
    suggestDeload: true,
    suggestEasyReturn: body.suggestEasyReturn,
    message: body.reason,
    reasons: body.structuredReasons,
    actions: body.actions,
    overallSeverity: body.overallSeverity,
    formula: body.formula,
  });
});

it('orders same-day PRs by workout start and set index, preserving per-hand loads', async () => {
  await seedExercise('curl', 'Curl', 'biceps');
  const date = '2026-11-04';
  const later = await seedSession({ date, startedAt: new Date('2026-11-04T12:30:00Z') });
  const earlier = await seedSession({ date, startedAt: new Date('2026-11-04T01:30:00Z') });
  const exercise = 'curl';
  await seedSet(later._id, { exercise, load: 12.5, reps: 11, loadUnit: 'perHand' });
  await seedSet(earlier._id, { exercise, load: 10, reps: 6, setIndex: 2, loadUnit: 'perHand' });
  await seedSet(earlier._id, { exercise, load: 7.5, reps: 1, setIndex: 1, loadUnit: 'perHand' });
  const { body } = await request(app)
    .get('/api/v1/insights/pr-timeline')
    .set('Authorization', 'Bearer ' + token)
    .expect(200);
  expect(body.events).toMatchObject([
    { type: 'weight_pr', load: 12.5 },
    { type: 'weight_pr', load: 10, estimated1RM: 12 },
    { type: 'first_recorded', load: 7.5, estimated1RM: 7.5 },
  ]);
  expect(body.events[0]).not.toHaveProperty('estimated1RM');
  const lifts = await request(app)
    .get('/api/v1/insights/lifts?exercise=curl')
    .set('Authorization', 'Bearer ' + token)
    .expect(200);
  expect(lifts.body.history).toMatchObject([
    { topLoad: 10, isPR: false },
    { topLoad: 12.5, isPR: true },
  ]);
});
