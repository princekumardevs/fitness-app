import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import jwt from 'jsonwebtoken';
import { app } from '../app.js';
import { connectDb, disconnectDb } from '../db.js';
import { Exercise } from '../models/Exercise.js';
import { PlanDay } from '../models/PlanDay.js';
import { Session } from '../models/Session.js';
import { SetLog } from '../models/SetLog.js';

describe('Progression Insights API (GET /api/v1/insights/progression)', () => {
  let mongod: MongoMemoryServer;
  let authToken: string;

  beforeAll(async () => {
    process.env['JWT_SECRET'] = 'test-secret-key-32-characters-long!';
    authToken = jwt.sign({ sub: 'single-user' }, process.env['JWT_SECRET']);

    mongod = await MongoMemoryServer.create();
    await connectDb(mongod.getUri());

    // Seed test exercise and plan item
    await Exercise.create({
      slug: 'incline-db-press',
      name: 'Incline DB press',
      primaryMuscle: 'chest',
      secondaryMuscles: ['front-delts', 'triceps'],
      type: 'load',
      increment: 2.5,
    });

    await PlanDay.create({
      key: 'D1',
      name: 'Push A',
      kind: 'training',
      items: [
        {
          exercise: 'incline-db-press',
          sets: 4,
          repMin: 12,
          repMax: 20,
          restSec: 120,
        },
      ],
    });
  });

  it('Today respects zero increments and skips unfinished and warmup-only history', async () => {
    const exercise = 'push-up';
    await Exercise.create({
      slug: exercise,
      name: 'Push-up',
      type: 'bodyweight',
      primaryMuscle: 'chest',
      increment: 0,
    });
    await PlanDay.create({
      key: 'D2',
      name: 'Push',
      kind: 'training',
      items: [{ exercise, sets: 1, repMin: 8, repMax: 12, restSec: 90 }],
    });
    for (const [index, status] of (['completed', 'in_progress', 'completed'] as const).entries()) {
      const session = await Session.create({ date: '2026-10-2' + index, status, planDayKey: 'D2' });
      await SetLog.create({
        sessionId: session._id,
        exercise,
        setIndex: 1,
        reps: index === 0 ? 12 : 6,
        rir: 1,
        isWarmup: index === 2,
        updatedAt: new Date(),
        clientId: 'push-' + index,
      });
    }
    const res = await request(app)
      .get('/api/v1/today?date=2026-11-03')
      .set('Cookie', ['token=' + authToken]);
    expect(res.body.suggestions[exercise]).toMatchObject({
      action: 'add_reps',
      suggestedRepsMin: 13,
    });
  });

  afterAll(async () => {
    await disconnectDb();
    if (mongod) await mongod.stop();
  });

  it('rejects unauthenticated requests with 401', async () => {
    const res = await request(app).get('/api/v1/insights/progression?exercise=incline-db-press');
    expect(res.status).toBe(401);
  });

  it('rejects missing exercise query parameter with 400', async () => {
    const res = await request(app)
      .get('/api/v1/insights/progression')
      .set('Cookie', [`token=${authToken}`]);
    expect(res.status).toBe(400);
  });

  it('returns initial progression advice when no prior session exists', async () => {
    const res = await request(app)
      .get('/api/v1/insights/progression?exercise=incline-db-press')
      .set('Cookie', [`token=${authToken}`]);

    expect(res.status).toBe(200);
    expect(res.body.action).toBe('initial');
    expect(res.body.suggestedRepsMin).toBe(12);
    expect(res.body.suggestedRepsMax).toBe(20);
    expect(res.body.reason).toContain('First session');
  });

  it('suggests load increase when all sets in last session hit top of rep range at RIR <= 2', async () => {
    const session = await Session.create({
      status: 'completed',
      date: '2026-11-01',
      planDayKey: 'D1',
      finishedAt: new Date(),
    });

    // 4 sets of 20 reps @ 10kg with RIR <= 2
    for (let i = 1; i <= 4; i++) {
      await SetLog.create({
        sessionId: session._id,
        exercise: 'incline-db-press',
        setIndex: i,
        load: 10,
        loadUnit: 'perHand',
        reps: 20,
        rir: 1,
        isWarmup: false,
        clientId: `set-test-${i}`,
        updatedAt: new Date(),
      });
    }

    const res = await request(app)
      .get('/api/v1/insights/progression?exercise=incline-db-press')
      .set('Cookie', [`token=${authToken}`]);

    expect(res.status).toBe(200);
    expect(res.body.action).toBe('increase_load');
    expect(res.body.suggestedLoad).toBe(12.5);
    expect(res.body.suggestedRepsMin).toBe(12);
    expect(res.body.suggestedRepsMax).toBe(12);
    expect(res.body.reason).toContain('12.5kg');
  });

  it('picks latest session by date (not _id) and ignores soft-deleted/skipped sessions', async () => {
    // Older date created AFTER newer date (higher _id, older date)
    const olderDateSession = await Session.create({
      date: '2026-10-15',
      planDayKey: 'D1',
      status: 'completed',
    });
    for (let i = 1; i <= 4; i++) {
      await SetLog.create({
        sessionId: olderDateSession._id,
        exercise: 'incline-db-press',
        setIndex: i,
        load: 7.5,
        loadUnit: 'perHand',
        reps: 20,
        rir: 1,
        isWarmup: false,
        clientId: `prog-old-${i}`,
        updatedAt: new Date(),
      });
    }

    // Soft-deleted newer session (should be ignored)
    const deletedSession = await Session.create({
      date: '2026-11-05',
      planDayKey: 'D1',
      status: 'completed',
      deletedAt: new Date(),
    });
    await SetLog.create({
      sessionId: deletedSession._id,
      exercise: 'incline-db-press',
      setIndex: 1,
      load: 15,
      loadUnit: 'perHand',
      reps: 20,
      rir: 1,
      isWarmup: false,
      clientId: 'prog-del-1',
      updatedAt: new Date(),
    });

    // Latest valid session is 2026-11-01 (from previous test, 10kg x 20) -> suggests 12.5kg
    const res = await request(app)
      .get('/api/v1/insights/progression?exercise=incline-db-press')
      .set('Cookie', [`token=${authToken}`]);

    expect(res.status).toBe(200);
    expect(res.body.suggestedLoad).toBe(12.5);
  });
});
