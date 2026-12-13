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
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import jwt from 'jsonwebtoken';
import { app } from '../app.js';
import { connectDb, disconnectDb } from '../db.js';
import { Session } from '../models/Session.js';
import { SetLog, type ISetLog } from '../models/SetLog.js';
import { Exercise } from '../models/Exercise.js';
import { PlanDay } from '../models/PlanDay.js';

let mongod: MongoMemoryServer;
let token: string;
let setCounter = 0;

const today = new Date().toISOString().slice(0, 10);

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
    date: today,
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
