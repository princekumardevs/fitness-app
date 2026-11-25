import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import jwt from 'jsonwebtoken';
import { app } from '../app.js';
import { connectDb, disconnectDb } from '../db.js';
import { Exercise } from '../models/Exercise.js';
import { Session } from '../models/Session.js';
import { SetLog } from '../models/SetLog.js';
import { Settings } from '../models/Settings.js';

describe('Volume Insights API (GET /api/v1/insights/volume)', () => {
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
        name: 'Incline DB press',
        primaryMuscle: 'chest',
        secondaryMuscles: ['front-delts', 'triceps'],
        type: 'load',
        increment: 2.5,
      },
      {
        slug: 'lateral-raise',
        name: 'Lateral raise',
        primaryMuscle: 'side delts',
        secondaryMuscles: ['traps'],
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
    const res = await request(app).get('/api/v1/insights/volume');
    expect(res.status).toBe(401);
  });

  it('returns volume summary with 11 default muscle groups when no sessions logged', async () => {
    const res = await request(app)
      .get('/api/v1/insights/volume?week=2026-11-04')
      .set('Cookie', `token=${authToken}`);

    expect(res.status).toBe(200);
    expect(res.body.weekStart).toBe('2026-11-02');
    expect(res.body.weekEnd).toBe('2026-11-08');
    expect(res.body.totalHardSets).toBe(0);
    expect(res.body.muscles).toHaveLength(11);

    const chest = res.body.muscles.find((m: { muscle: string }) => m.muscle === 'chest');
    expect(chest).toBeDefined();
    expect(chest.hardSets).toBe(0);
    expect(chest.status).toBe('below');
  });

  it('aggregates hard sets from sessions in the requested week and filters out warmups/non-hard sets', async () => {
    // 1. Session inside the week (2026-11-04)
    const sessionInWeek = await Session.create({
      date: '2026-11-04',
      planDayKey: 'D1',
      status: 'in_progress',
      startedAt: new Date('2026-11-04T07:00:00Z'),
    });

    const now = new Date().toISOString();

    // 2 hard sets of chest
    await SetLog.create([
      {
        sessionId: sessionInWeek._id,
        exercise: 'incline-db-press',
        setIndex: 1,
        load: 12.5,
        reps: 15,
        rir: 1,
        isWarmup: false,
        clientId: 'c1',
        updatedAt: now,
      },
      {
        sessionId: sessionInWeek._id,
        exercise: 'incline-db-press',
        setIndex: 2,
        load: 12.5,
        reps: 14,
        rir: 2,
        isWarmup: false,
        clientId: 'c2',
        updatedAt: now,
      },
      // 1 warmup set (should NOT count)
      {
        sessionId: sessionInWeek._id,
        exercise: 'incline-db-press',
        setIndex: 3,
        load: 7.5,
        reps: 15,
        rir: 1,
        isWarmup: true,
        clientId: 'c3',
        updatedAt: now,
      },
      // 1 high RIR set (should NOT count as hard set)
      {
        sessionId: sessionInWeek._id,
        exercise: 'incline-db-press',
        setIndex: 4,
        load: 12.5,
        reps: 10,
        rir: 3,
        isWarmup: false,
        clientId: 'c4',
        updatedAt: now,
      },
      // 2 hard sets of side delts
      {
        sessionId: sessionInWeek._id,
        exercise: 'lateral-raise',
        setIndex: 1,
        load: 7.5,
        reps: 20,
        rir: 1,
        isWarmup: false,
        clientId: 'c5',
        updatedAt: now,
      },
      {
        sessionId: sessionInWeek._id,
        exercise: 'lateral-raise',
        setIndex: 2,
        load: 7.5,
        reps: 18,
        rir: 0,
        isWarmup: false,
        clientId: 'c6',
        updatedAt: now,
      },
    ]);

    // 2. Session outside the week (2026-10-25)
    const sessionOutside = await Session.create({
      date: '2026-10-25',
      planDayKey: 'D1',
      startedAt: new Date('2026-10-25T07:00:00Z'),
    });
    await SetLog.create({
      sessionId: sessionOutside._id,
      exercise: 'incline-db-press',
      setIndex: 1,
      load: 10,
      reps: 15,
      rir: 1,
      isWarmup: false,
      clientId: 'c7',
      updatedAt: now,
    });

    const res = await request(app)
      .get('/api/v1/insights/volume?week=2026-11-04')
      .set('Cookie', `token=${authToken}`);

    expect(res.status).toBe(200);
    expect(res.body.totalHardSets).toBe(4); // 2 chest + 2 side delts

    const chest = res.body.muscles.find((m: { muscle: string }) => m.muscle === 'chest');
    expect(chest.hardSets).toBe(2);

    const sideDelts = res.body.muscles.find((m: { muscle: string }) => m.muscle === 'side delts');
    expect(sideDelts.hardSets).toBe(2);
  });

  it('excludes soft-deleted, planned, and skipped sessions/sets and respects Settings.targets', async () => {
    const now = new Date();
    // Planned session (should NOT count)
    const plannedSession = await Session.create({
      date: '2026-11-11',
      planDayKey: 'D1',
      status: 'planned',
    });
    await SetLog.create({
      sessionId: plannedSession._id,
      exercise: 'incline-db-press',
      setIndex: 1,
      load: 15,
      reps: 12,
      rir: 1,
      isWarmup: false,
      clientId: 'vol-planned-1',
      updatedAt: now,
    });

    // Soft-deleted session (should NOT count)
    const deletedSession = await Session.create({
      date: '2026-11-11',
      planDayKey: 'D1',
      status: 'completed',
      deletedAt: now,
    });
    await SetLog.create({
      sessionId: deletedSession._id,
      exercise: 'incline-db-press',
      setIndex: 1,
      load: 15,
      reps: 12,
      rir: 1,
      isWarmup: false,
      clientId: 'vol-del-sess-1',
      updatedAt: now,
    });

    // Active in-progress session with 1 valid set and 1 soft-deleted set
    const activeSession = await Session.create({
      date: '2026-11-11',
      planDayKey: 'D1',
      status: 'in_progress',
    });
    await SetLog.create([
      {
        sessionId: activeSession._id,
        exercise: 'incline-db-press',
        setIndex: 1,
        load: 15,
        reps: 12,
        rir: 1,
        isWarmup: false,
        clientId: 'vol-active-1',
        updatedAt: now,
      },
      {
        sessionId: activeSession._id,
        exercise: 'incline-db-press',
        setIndex: 2,
        load: 15,
        reps: 12,
        rir: 1,
        isWarmup: false,
        deletedAt: now,
        clientId: 'vol-active-del',
        updatedAt: now,
      },
    ]);

    await Settings.create({
      targets: { chest: { min: 1, max: 5 } },
      increments: {},
      timezone: 'Asia/Kolkata',
    });

    const res = await request(app)
      .get('/api/v1/insights/volume?week=2026-11-11')
      .set('Cookie', `token=${authToken}`);

    expect(res.status).toBe(200);
    expect(res.body.totalHardSets).toBe(1);
    const chest = res.body.muscles.find((m: { muscle: string }) => m.muscle === 'chest');
    expect(chest.hardSets).toBe(1);
    expect(chest.targetMin).toBe(1);
    expect(chest.targetMax).toBe(5);
    expect(chest.status).toBe('optimal');
  });
});
