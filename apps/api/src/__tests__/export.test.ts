import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import jwt from 'jsonwebtoken';
import { app } from '../app.js';
import { connectDb, disconnectDb } from '../db.js';
import { Session } from '../models/Session.js';
import { SetLog } from '../models/SetLog.js';
import { DailyLog } from '../models/DailyLog.js';

describe('Data Export API (GET /api/v1/export)', () => {
  let mongod: MongoMemoryServer;
  let authToken: string;

  beforeAll(async () => {
    process.env['JWT_SECRET'] = 'test-secret-key-32-characters-long!';
    authToken = jwt.sign({ sub: 'single-user' }, process.env['JWT_SECRET']);

    mongod = await MongoMemoryServer.create();
    await connectDb(mongod.getUri());

    const session = await Session.create({
      date: '2026-11-01',
      planDayKey: 'D1',
      startedAt: '2026-11-01T08:00:00.000Z',
      finishedAt: '2026-11-01T09:00:00.000Z',
      fatigue: 3,
    });

    await SetLog.create({
      sessionId: session._id,
      exercise: 'incline-db-press',
      setIndex: 1,
      load: 15,
      loadUnit: 'perHand',
      reps: 15,
      rir: 1,
      isWarmup: false,
      clientId: 'client-set-1',
      updatedAt: '2026-11-01T08:15:00.000Z',
    });

    await DailyLog.create({
      date: '2026-11-01',
      weightKg: 59.5,
      steps: 8000,
      sleepHours: 7.5,
      calories: 2700,
      proteinG: 130,
      note: 'energy high',
      updatedAt: '2026-11-01T21:00:00.000Z',
    });
  });

  afterAll(async () => {
    await disconnectDb();
    if (mongod) await mongod.stop();
  });

  it('rejects unauthenticated requests with 401', async () => {
    const res = await request(app).get('/api/v1/export?format=json');
    expect(res.status).toBe(401);
  });

  it('exports complete database dump as JSON with format=json', async () => {
    const res = await request(app)
      .get('/api/v1/export?format=json')
      .set('Cookie', `token=${authToken}`);

    expect(res.status).toBe(200);
    expect(res.header['content-type']).toContain('application/json');
    expect(res.body).toHaveProperty('version');
    expect(res.body).toHaveProperty('exportedAt');
    expect(res.body).toHaveProperty('sessions');
    expect(res.body).toHaveProperty('sets');
    expect(res.body).toHaveProperty('dailyLogs');
    expect(res.body.sessions).toHaveLength(1);
    expect(res.body.sets).toHaveLength(1);
    expect(res.body.dailyLogs).toHaveLength(1);
  });

  it('exports data as CSV download attachment with format=csv', async () => {
    const res = await request(app)
      .get('/api/v1/export?format=csv')
      .set('Cookie', `token=${authToken}`);

    expect(res.status).toBe(200);
    expect(res.header['content-type']).toContain('text/csv');
    expect(res.header['content-disposition']).toContain('attachment');
    expect(res.text).toContain('date,planDayKey,exercise,setIndex,load,reps,rir,isWarmup');
    expect(res.text).toContain('incline-db-press');
    expect(res.text).toContain('59.5');
  });

  it('excludes soft-deleted sessions and sets by default, and includes them when includeDeleted=true', async () => {
    const deletedAt = new Date('2026-11-02T10:00:00.000Z');
    const delSession = await Session.create({
      date: '2026-11-02',
      planDayKey: 'D2',
      deletedAt,
    });
    await SetLog.create({
      sessionId: delSession._id,
      exercise: 'deleted-exercise-slug',
      setIndex: 1,
      load: 20,
      reps: 10,
      rir: 1,
      isWarmup: false,
      clientId: 'deleted-set-export-1',
      updatedAt: deletedAt,
      deletedAt,
    });

    // Default export excludes soft-deleted data
    const jsonRes = await request(app)
      .get('/api/v1/export?format=json')
      .set('Cookie', `token=${authToken}`);
    expect(jsonRes.status).toBe(200);
    expect(jsonRes.body.sessions).toHaveLength(1);
    expect(jsonRes.body.sets).toHaveLength(1);

    const csvRes = await request(app)
      .get('/api/v1/export?format=csv')
      .set('Cookie', `token=${authToken}`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.text).not.toContain('deleted-exercise-slug');

    // includeDeleted=true includes soft-deleted data
    const incRes = await request(app)
      .get('/api/v1/export?format=json&includeDeleted=true')
      .set('Cookie', `token=${authToken}`);
    expect(incRes.status).toBe(200);
    expect(incRes.body.sessions).toHaveLength(2);
    expect(incRes.body.sets).toHaveLength(2);
  });
});
