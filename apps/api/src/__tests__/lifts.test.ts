import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import jwt from 'jsonwebtoken';
import { app } from '../app.js';
import { connectDb, disconnectDb } from '../db.js';
import { Session } from '../models/Session.js';
import { SetLog } from '../models/SetLog.js';

describe('Lift Progress & PR API (GET /api/v1/insights/lifts)', () => {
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
    const res = await request(app).get('/api/v1/insights/lifts?exercise=incline-db-press');
    expect(res.status).toBe(401);
  });

  it('rejects requests missing exercise parameter with 400', async () => {
    const res = await request(app)
      .get('/api/v1/insights/lifts')
      .set('Cookie', `token=${authToken}`);

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/exercise/i);
  });

  it('returns lift history and calculates PRs over time', async () => {
    const now = new Date().toISOString();

    const s1 = await Session.create({
      date: '2026-10-10',
      planDayKey: 'D1',
      startedAt: new Date('2026-10-10T07:00:00Z'),
    });
    await SetLog.create({
      sessionId: s1._id,
      exercise: 'incline-db-press',
      setIndex: 1,
      load: 10,
      reps: 15,
      rir: 1,
      isWarmup: false,
      clientId: 'lp1',
      updatedAt: now,
    });

    const s2 = await Session.create({
      date: '2026-10-17',
      planDayKey: 'D1',
      startedAt: new Date('2026-10-17T07:00:00Z'),
    });
    await SetLog.create({
      sessionId: s2._id,
      exercise: 'incline-db-press',
      setIndex: 1,
      load: 12.5,
      reps: 12,
      rir: 1,
      isWarmup: false,
      clientId: 'lp2',
      updatedAt: now,
    });

    const res = await request(app)
      .get('/api/v1/insights/lifts?exercise=incline-db-press')
      .set('Cookie', `token=${authToken}`);

    expect(res.status).toBe(200);
    expect(res.body.exerciseSlug).toBe('incline-db-press');
    expect(res.body.maxLoad).toBe(12.5);
    expect(res.body.best1RM).toBeGreaterThan(15);
    expect(res.body.history).toHaveLength(2);
    expect(res.body.history[0].isPR).toBe(true);
    expect(res.body.history[1].isPR).toBe(true);
  });
});
