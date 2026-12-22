import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import jwt from 'jsonwebtoken';
import { app } from '../app.js';
import { connectDb, disconnectDb } from '../db.js';
import { Exercise } from '../models/Exercise.js';
import { Session } from '../models/Session.js';
import { SetLog } from '../models/SetLog.js';
import { get_effort_balance } from '../services/coachTools.js';

describe('Effort & Balance API (GET /api/v1/insights/effort-balance)', () => {
  let mongod: MongoMemoryServer;
  let authToken: string;

  beforeAll(async () => {
    process.env['JWT_SECRET'] = 'test-secret-key-32-characters-long!';
    authToken = jwt.sign({ sub: 'single-user' }, process.env['JWT_SECRET']);

    mongod = await MongoMemoryServer.create();
    await connectDb(mongod.getUri());

    await Exercise.create([
      {
        slug: 'incline-db-press',
        name: 'Incline DB Press',
        primaryMuscle: 'chest',
        secondaryMuscles: ['triceps'],
        type: 'load',
        increment: 2.5,
      },
      {
        slug: 'pull-up',
        name: 'Pull-up',
        primaryMuscle: 'lats',
        secondaryMuscles: ['biceps'],
        type: 'bodyweight',
        increment: 2.5,
      },
      {
        slug: 'bulgarian-split-squat',
        name: 'Bulgarian Split Squat',
        primaryMuscle: 'quads',
        secondaryMuscles: ['glutes'],
        type: 'load',
        increment: 2.5,
      },
      {
        slug: 'single-leg-rdl',
        name: 'Single-leg RDL',
        primaryMuscle: 'hamstrings',
        secondaryMuscles: ['glutes'],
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
    const res = await request(app).get('/api/v1/insights/effort-balance');
    expect(res.status).toBe(401);
  });

  it('returns empty structures when no sessions exist', async () => {
    const res = await request(app)
      .get('/api/v1/insights/effort-balance?week=2026-11-25')
      .set('Cookie', [`token=${authToken}`]);

    expect(res.status).toBe(200);
    expect(res.body.effortShare.totalWorkingSets).toBe(0);
    expect(res.body.effortShare.hardSetPercentage).toBeNull();
    expect(res.body.fourWeekVolume.muscles).toHaveLength(11);
    expect(res.body.balanceRatios.pushPull.status).toBe('insufficient_data');
    expect(res.body.balanceRatios.quadHamstring.status).toBe('insufficient_data');
  });

  it('calculates effort share, 4-week volume, and push/pull + quad/hamstring ratios', async () => {
    const s = await Session.create({
      date: '2026-11-20',
      planDayKey: 'D1',
      status: 'completed',
    });

    await SetLog.create([
      // 4 sets chest (push) at RIR 1
      {
        sessionId: s._id,
        exercise: 'incline-db-press',
        setIndex: 1,
        reps: 10,
        rir: 1,
        isWarmup: false,
        clientId: 'c1',
        updatedAt: new Date(),
      },
      {
        sessionId: s._id,
        exercise: 'incline-db-press',
        setIndex: 2,
        reps: 10,
        rir: 1,
        isWarmup: false,
        clientId: 'c2',
        updatedAt: new Date(),
      },
      {
        sessionId: s._id,
        exercise: 'incline-db-press',
        setIndex: 3,
        reps: 10,
        rir: 1,
        isWarmup: false,
        clientId: 'c3',
        updatedAt: new Date(),
      },
      {
        sessionId: s._id,
        exercise: 'incline-db-press',
        setIndex: 4,
        reps: 10,
        rir: 1,
        isWarmup: false,
        clientId: 'c4',
        updatedAt: new Date(),
      },
      // 4 sets lats (pull) at RIR 2
      {
        sessionId: s._id,
        exercise: 'pull-up',
        setIndex: 1,
        reps: 8,
        rir: 2,
        isWarmup: false,
        clientId: 'c5',
        updatedAt: new Date(),
      },
      {
        sessionId: s._id,
        exercise: 'pull-up',
        setIndex: 2,
        reps: 8,
        rir: 2,
        isWarmup: false,
        clientId: 'c6',
        updatedAt: new Date(),
      },
      {
        sessionId: s._id,
        exercise: 'pull-up',
        setIndex: 3,
        reps: 8,
        rir: 2,
        isWarmup: false,
        clientId: 'c7',
        updatedAt: new Date(),
      },
      {
        sessionId: s._id,
        exercise: 'pull-up',
        setIndex: 4,
        reps: 8,
        rir: 2,
        isWarmup: false,
        clientId: 'c8',
        updatedAt: new Date(),
      },
      // 4 sets quads at RIR 1
      {
        sessionId: s._id,
        exercise: 'bulgarian-split-squat',
        setIndex: 1,
        reps: 12,
        rir: 1,
        isWarmup: false,
        clientId: 'c9',
        updatedAt: new Date(),
      },
      {
        sessionId: s._id,
        exercise: 'bulgarian-split-squat',
        setIndex: 2,
        reps: 12,
        rir: 1,
        isWarmup: false,
        clientId: 'c10',
        updatedAt: new Date(),
      },
      {
        sessionId: s._id,
        exercise: 'bulgarian-split-squat',
        setIndex: 3,
        reps: 12,
        rir: 1,
        isWarmup: false,
        clientId: 'c11',
        updatedAt: new Date(),
      },
      {
        sessionId: s._id,
        exercise: 'bulgarian-split-squat',
        setIndex: 4,
        reps: 12,
        rir: 1,
        isWarmup: false,
        clientId: 'c12',
        updatedAt: new Date(),
      },
      // 4 sets hamstrings at RIR 1
      {
        sessionId: s._id,
        exercise: 'single-leg-rdl',
        setIndex: 1,
        reps: 10,
        rir: 1,
        isWarmup: false,
        clientId: 'c13',
        updatedAt: new Date(),
      },
      {
        sessionId: s._id,
        exercise: 'single-leg-rdl',
        setIndex: 2,
        reps: 10,
        rir: 1,
        isWarmup: false,
        clientId: 'c14',
        updatedAt: new Date(),
      },
      {
        sessionId: s._id,
        exercise: 'single-leg-rdl',
        setIndex: 3,
        reps: 10,
        rir: 1,
        isWarmup: false,
        clientId: 'c15',
        updatedAt: new Date(),
      },
      {
        sessionId: s._id,
        exercise: 'single-leg-rdl',
        setIndex: 4,
        reps: 10,
        rir: 1,
        isWarmup: false,
        clientId: 'c16',
        updatedAt: new Date(),
      },
    ]);

    const res = await request(app)
      .get('/api/v1/insights/effort-balance?week=2026-11-20')
      .set('Cookie', [`token=${authToken}`]);

    expect(res.status).toBe(200);
    expect(res.body.effortShare.totalWorkingSets).toBe(16);
    expect(res.body.effortShare.hardSets).toBe(16);
    expect(res.body.effortShare.hardSetPercentage).toBe(100);
    expect(res.body.effortShare.status).toBe('high_effort');

    // Push/Pull ratio: 4 push, 4 pull -> 1.00 balanced
    expect(res.body.balanceRatios.pushPull.pushSets).toBe(4);
    expect(res.body.balanceRatios.pushPull.pullSets).toBe(4);
    expect(res.body.balanceRatios.pushPull.ratio).toBe(1.0);
    expect(res.body.balanceRatios.pushPull.status).toBe('balanced');

    // Quad/Hamstring ratio: 4 quads, 4 hamstrings -> 1.00 balanced
    expect(res.body.balanceRatios.quadHamstring.quadSets).toBe(4);
    expect(res.body.balanceRatios.quadHamstring.hamstringSets).toBe(4);
    expect(res.body.balanceRatios.quadHamstring.ratio).toBe(1.0);
    expect(res.body.balanceRatios.quadHamstring.status).toBe('balanced');
    expect(await get_effort_balance({ week: '2026-11-20' })).toEqual({
      referenceDate: '2026-11-20',
      ...res.body,
    });
  });
});
