import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import jwt from 'jsonwebtoken';
import { app } from '../app.js';
import { connectDb, disconnectDb } from '../db.js';
import { Exercise } from '../models/Exercise.js';
import { Session } from '../models/Session.js';
import { SetLog } from '../models/SetLog.js';
import { DailyLog } from '../models/DailyLog.js';

describe('Exercise Detail API (GET /api/v1/insights/exercise-detail)', () => {
  let mongod: MongoMemoryServer;
  let authToken: string;

  beforeAll(async () => {
    process.env['JWT_SECRET'] = 'test-secret-key-32-characters-long!';
    authToken = jwt.sign({ sub: 'single-user' }, process.env['JWT_SECRET']);

    mongod = await MongoMemoryServer.create();
    await connectDb(mongod.getUri());

    // Seed test exercises
    await Exercise.create([
      {
        slug: 'incline-db-press',
        name: 'Incline DB Press',
        primaryMuscle: 'chest',
        secondaryMuscles: ['front-delts', 'triceps'],
        type: 'load',
        increment: 2.5,
      },
      {
        slug: 'weighted-pull-up',
        name: 'Weighted Pull-Up',
        primaryMuscle: 'lats',
        secondaryMuscles: ['biceps'],
        type: 'load',
        increment: 2.5,
      },
    ]);
  });

  afterAll(async () => {
    await disconnectDb();
    if (mongod) await mongod.stop();
  });

  it('rejects unauthenticated requests with 401', async () => {
    const res = await request(app).get(
      '/api/v1/insights/exercise-detail?exercise=incline-db-press',
    );
    expect(res.status).toBe(401);
  });

  it('returns 400 when exercise query param is missing', async () => {
    const res = await request(app)
      .get('/api/v1/insights/exercise-detail')
      .set('Cookie', [`token=${authToken}`]);
    expect(res.status).toBe(400);
  });

  it('returns 404 when exercise does not exist', async () => {
    const res = await request(app)
      .get('/api/v1/insights/exercise-detail?exercise=unknown-exercise')
      .set('Cookie', [`token=${authToken}`]);
    expect(res.status).toBe(404);
  });

  it('returns exercise details with best set, volume trend, and stall detector', async () => {
    // Create sessions and set logs
    const s1 = await Session.create({ status: 'completed', date: '2026-11-01', planDayKey: 'D1' });
    const s2 = await Session.create({ status: 'completed', date: '2026-11-08', planDayKey: 'D1' });

    await SetLog.create([
      {
        sessionId: s1._id,
        exercise: 'incline-db-press',
        setIndex: 1,
        load: 12.5,
        reps: 10,
        rir: 2,
        isWarmup: false,
        clientId: 'c1',
        updatedAt: new Date('2026-11-01T10:00:00Z'),
      },
      {
        sessionId: s1._id,
        exercise: 'incline-db-press',
        setIndex: 2,
        load: 12.5,
        reps: 8,
        rir: 1,
        isWarmup: false,
        clientId: 'c2',
        updatedAt: new Date('2026-11-01T10:01:30Z'), // 90s interval
      },
      {
        sessionId: s2._id,
        exercise: 'incline-db-press',
        setIndex: 1,
        load: 15,
        reps: 8,
        rir: 1,
        isWarmup: false,
        clientId: 'c3',
        updatedAt: new Date('2026-11-08T10:00:00Z'),
      },
    ]);

    const res = await request(app)
      .get('/api/v1/insights/exercise-detail?exercise=incline-db-press')
      .set('Cookie', [`token=${authToken}`]);

    expect(res.status).toBe(200);
    expect(res.body.exerciseSlug).toBe('incline-db-press');
    expect(res.body.bestSet).not.toBeNull();
    expect(res.body.bestSet.load).toBe(15);
    expect(res.body.bestSet.reps).toBe(8);
    expect(res.body.volumeTrend).toHaveLength(2);
    expect(res.body.repsAtLoad).toHaveLength(2);
    expect(res.body.fatigueProfile).toHaveLength(1);
    expect(res.body.restAdherence.averageActualRestSec).toBe(90);
    expect(res.body.stallInfo.isStalled).toBe(false);
  });

  it('computes weighted pull-up 1RM using user bodyweight from daily log', async () => {
    await DailyLog.create({
      date: '2026-11-01',
      weightKg: 70,
    });

    const s = await Session.create({ status: 'completed', date: '2026-11-02', planDayKey: 'D2' });
    await SetLog.create({
      sessionId: s._id,
      exercise: 'weighted-pull-up',
      setIndex: 1,
      load: 10,
      reps: 8,
      rir: 1,
      isWarmup: false,
      clientId: 'c-pull',
      updatedAt: new Date(),
    });

    const res = await request(app)
      .get('/api/v1/insights/exercise-detail?exercise=weighted-pull-up')
      .set('Cookie', [`token=${authToken}`]);

    expect(res.status).toBe(200);
    expect(res.body.pullUp1RM).not.toBeNull();
    // 70kg BW + 10kg added = 80kg * (1 + 8/30) = 80 * 1.2667 = 101.3
    expect(res.body.pullUp1RM.effectiveLoad).toBe(80);
    expect(res.body.pullUp1RM.total1RM).toBe(101.3);
    expect(res.body.pullUp1RM.added1RM).toBe(31.3);
  });
});
