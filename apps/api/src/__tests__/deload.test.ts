import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import jwt from 'jsonwebtoken';
import { app } from '../app.js';
import { connectDb, disconnectDb } from '../db.js';
import { Session } from '../models/Session.js';
import { SetLog } from '../models/SetLog.js';

describe('Deload Insights API (GET /api/v1/insights/deload)', () => {
  let mongod: MongoMemoryServer;
  let authToken: string;

  beforeAll(async () => {
    process.env['JWT_SECRET'] = 'test-secret-key-32-characters-long!';
    authToken = jwt.sign({ sub: 'single-user' }, process.env['JWT_SECRET']);

    mongod = await MongoMemoryServer.create();
    await connectDb(mongod.getUri());
  });

  afterAll(async () => {
    await disconnectDb();
    if (mongod) await mongod.stop();
  });

  it('rejects unauthenticated requests with 401', async () => {
    const res = await request(app).get('/api/v1/insights/deload');
    expect(res.status).toBe(401);
  });

  it('returns suggestDeload=false when fewer than 2 sessions logged', async () => {
    const res = await request(app)
      .get('/api/v1/insights/deload')
      .set('Cookie', `token=${authToken}`);

    expect(res.status).toBe(200);
    expect(res.body.suggestDeload).toBe(false);
  });

  it('returns suggestDeload=true with reasons when reps drop on >=3 exercises and fatigue >= 4', async () => {
    const now = new Date().toISOString();

    // Previous session: D1 with strong numbers
    const prevSession = await Session.create({
      date: '2026-10-28',
      planDayKey: 'D1',
      status: 'completed',
      fatigue: 2,
      startedAt: new Date('2026-10-28T07:00:00Z'),
      finishedAt: new Date('2026-10-28T08:00:00Z'),
    });

    await SetLog.create([
      {
        sessionId: prevSession._id,
        exercise: 'incline-db-press',
        setIndex: 1,
        load: 12.5,
        reps: 20,
        rir: 1,
        isWarmup: false,
        clientId: 'd1',
        updatedAt: now,
      },
      {
        sessionId: prevSession._id,
        exercise: 'lateral-raise',
        setIndex: 1,
        load: 7.5,
        reps: 20,
        rir: 1,
        isWarmup: false,
        clientId: 'd2',
        updatedAt: now,
      },
      {
        sessionId: prevSession._id,
        exercise: 'db-fly',
        setIndex: 1,
        load: 10,
        reps: 15,
        rir: 1,
        isWarmup: false,
        clientId: 'd3',
        updatedAt: now,
      },
    ]);

    // Latest session: D1 with dropped reps and high fatigue
    const latestSession = await Session.create({
      date: '2026-11-01',
      planDayKey: 'D1',
      status: 'completed',
      fatigue: 4,
      startedAt: new Date('2026-11-01T07:00:00Z'),
      finishedAt: new Date('2026-11-01T08:00:00Z'),
    });

    await SetLog.create([
      {
        sessionId: latestSession._id,
        exercise: 'incline-db-press',
        setIndex: 1,
        load: 12.5,
        reps: 14,
        rir: 1,
        isWarmup: false,
        clientId: 'd4',
        updatedAt: now,
      },
      {
        sessionId: latestSession._id,
        exercise: 'lateral-raise',
        setIndex: 1,
        load: 7.5,
        reps: 15,
        rir: 1,
        isWarmup: false,
        clientId: 'd5',
        updatedAt: now,
      },
      {
        sessionId: latestSession._id,
        exercise: 'db-fly',
        setIndex: 1,
        load: 10,
        reps: 10,
        rir: 1,
        isWarmup: false,
        clientId: 'd6',
        updatedAt: now,
      },
    ]);

    const res = await request(app)
      .get('/api/v1/insights/deload')
      .set('Cookie', `token=${authToken}`);

    expect(res.status).toBe(200);
    expect(res.body.suggestDeload).toBe(true);
    expect(res.body.dropCount).toBe(3);
    expect(res.body.fatigue).toBe(4);
    expect(res.body.reason).toMatch(/40%/i);
  });
});
