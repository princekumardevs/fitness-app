import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import jwt from 'jsonwebtoken';
import { app } from '../app.js';
import { connectDb, disconnectDb } from '../db.js';
import { Session } from '../models/Session.js';
import { SetLog } from '../models/SetLog.js';
import { DailyLog } from '../models/DailyLog.js';

describe('Sync API (POST /api/v1/sync)', () => {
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
    const res = await request(app).post('/api/v1/sync').send({ operations: [] });
    expect(res.status).toBe(401);
  });

  it('rejects malformed sync payload with 400', async () => {
    const res = await request(app)
      .post('/api/v1/sync')
      .set('Cookie', [`token=${authToken}`])
      .send({ operations: 'not-an-array' });
    expect(res.status).toBe(400);
  });

  it('processes batch sync of sessions, sets, and daily logs', async () => {
    const batch = {
      operations: [
        {
          id: 'op-sess-1',
          entity: 'session',
          action: 'upsert',
          clientId: 'sess-c1',
          updatedAt: '2026-11-02T10:00:00.000Z',
          payload: {
            date: '2026-11-02',
            planDayKey: 'D1',
            clientId: 'sess-c1',
          },
        },
        {
          id: 'op-set-1',
          entity: 'set',
          action: 'upsert',
          clientId: 'set-c1',
          updatedAt: '2026-11-02T10:05:00.000Z',
          payload: {
            sessionId: 'sess-c1',
            exercise: 'incline-db-press',
            setIndex: 1,
            load: 15,
            loadUnit: 'perHand',
            reps: 15,
            rir: 2,
            isWarmup: false,
            clientId: 'set-c1',
          },
        },
        {
          id: 'op-daily-1',
          entity: 'daily',
          action: 'upsert',
          clientId: 'daily-2026-11-02',
          updatedAt: '2026-11-02T08:00:00.000Z',
          payload: {
            date: '2026-11-02',
            weightKg: 60.2,
            steps: 9000,
            sleepHours: 8,
          },
        },
      ],
    };

    const res = await request(app)
      .post('/api/v1/sync')
      .set('Cookie', [`token=${authToken}`])
      .send(batch);

    expect(res.status).toBe(200);
    expect(res.body.results).toHaveLength(3);
    expect(res.body.results.map((r: { id: string; status: string }) => r.status)).toEqual([
      'applied',
      'applied',
      'applied',
    ]);

    // Verify session in DB
    const session = await Session.findOne({ clientId: 'sess-c1' });
    expect(session).toBeTruthy();
    expect(session?.date).toBe('2026-11-02');
    expect(session?.planDayKey).toBe('D1');

    // Verify set in DB linked to session
    const set = await SetLog.findOne({ clientId: 'set-c1' });
    expect(set).toBeTruthy();
    expect(set?.sessionId.toString()).toBe(session?._id.toString());
    expect(set?.load).toBe(15);
    expect(set?.reps).toBe(15);

    // Verify daily in DB
    const daily = await DailyLog.findOne({ date: '2026-11-02' });
    expect(daily).toBeTruthy();
    expect(daily?.weightKg).toBe(60.2);
    expect(daily?.steps).toBe(9000);
  });

  it('is idempotent on batch replay', async () => {
    const replayBatch = {
      operations: [
        {
          id: 'op-sess-1',
          entity: 'session',
          action: 'upsert',
          clientId: 'sess-c1',
          updatedAt: '2026-11-02T10:00:00.000Z',
          payload: {
            date: '2026-11-02',
            planDayKey: 'D1',
            clientId: 'sess-c1',
          },
        },
        {
          id: 'op-set-1',
          entity: 'set',
          action: 'upsert',
          clientId: 'set-c1',
          updatedAt: '2026-11-02T10:05:00.000Z',
          payload: {
            sessionId: 'sess-c1',
            exercise: 'incline-db-press',
            setIndex: 1,
            load: 15,
            loadUnit: 'perHand',
            reps: 15,
            rir: 2,
            clientId: 'set-c1',
          },
        },
      ],
    };

    const res = await request(app)
      .post('/api/v1/sync')
      .set('Cookie', [`token=${authToken}`])
      .send(replayBatch);

    expect(res.status).toBe(200);
    expect(res.body.results).toHaveLength(2);

    // Confirm no duplicate sessions or sets created
    const sessions = await Session.find({ clientId: 'sess-c1' });
    expect(sessions).toHaveLength(1);

    const sets = await SetLog.find({ clientId: 'set-c1' });
    expect(sets).toHaveLength(1);
  });

  it('applies Last-Write-Wins (LWW): skips older updatedAt writes', async () => {
    // Current daily log has updatedAt from earlier test
    const staleBatch = {
      operations: [
        {
          id: 'op-daily-stale',
          entity: 'daily',
          action: 'upsert',
          clientId: 'daily-2026-11-02',
          updatedAt: '2026-11-01T00:00:00.000Z', // older than existing
          payload: {
            date: '2026-11-02',
            weightKg: 55.0, // should NOT overwrite 60.2
          },
        },
      ],
    };

    const res = await request(app)
      .post('/api/v1/sync')
      .set('Cookie', [`token=${authToken}`])
      .send(staleBatch);

    expect(res.status).toBe(200);
    expect(res.body.results[0].status).toBe('skipped');

    const daily = await DailyLog.findOne({ date: '2026-11-02' });
    expect(daily?.weightKg).toBe(60.2); // still 60.2
  });

  it('handles set delete actions', async () => {
    const deleteBatch = {
      operations: [
        {
          id: 'op-set-del-1',
          entity: 'set',
          action: 'delete',
          clientId: 'set-c1',
          updatedAt: '2026-11-02T12:00:00.000Z',
          payload: {},
        },
      ],
    };

    const res = await request(app)
      .post('/api/v1/sync')
      .set('Cookie', [`token=${authToken}`])
      .send(deleteBatch);

    expect(res.status).toBe(200);
    expect(res.body.results[0].status).toBe('applied');

    const set = await SetLog.findOne({ clientId: 'set-c1' });
    expect(set?.deletedAt).toBeDefined();
    const activeSet = await SetLog.findOne({ clientId: 'set-c1', deletedAt: { $exists: false } });
    expect(activeSet).toBeNull();
  });

  it('rejects updatedAt > 5 minutes in the future and out-of-range/future-date payloads without blocking valid ops', async () => {
    const tenMinFuture = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    const nowIso = new Date().toISOString();

    const res = await request(app)
      .post('/api/v1/sync')
      .set('Cookie', [`token=${authToken}`])
      .send({
        operations: [
          {
            id: 'op-future-ts',
            entity: 'daily',
            action: 'upsert',
            clientId: 'daily-2026-11-03',
            updatedAt: tenMinFuture,
            payload: { date: '2026-11-03', weightKg: 60 },
          },
          {
            id: 'op-bad-reps',
            entity: 'set',
            action: 'upsert',
            clientId: 'set-bad-1',
            updatedAt: nowIso,
            payload: {
              sessionId: 'sess-c1',
              exercise: 'incline-db-press',
              setIndex: 2,
              reps: 150,
              load: 15,
              rir: 2,
            },
          },
          {
            id: 'op-future-date',
            entity: 'session',
            action: 'upsert',
            clientId: 'sess-future-1',
            updatedAt: nowIso,
            payload: {
              date: '2099-01-01',
              planDayKey: 'D1',
            },
          },
          {
            id: 'op-valid-daily',
            entity: 'daily',
            action: 'upsert',
            clientId: 'daily-2026-11-04',
            updatedAt: nowIso,
            payload: { date: '2026-11-04', weightKg: 61.5 },
          },
        ],
      });

    expect(res.status).toBe(200);
    expect(res.body.results).toHaveLength(4);
    expect(res.body.results[0].status).toBe('conflict');
    expect(res.body.results[1].status).toBe('conflict');
    expect(res.body.results[2].status).toBe('conflict');
    expect(res.body.results[3].status).toBe('applied');
  });

  it('ensures deletes beat older updates and cannot be resurrected by stale upserts', async () => {
    const t1 = '2026-11-05T10:00:00.000Z';
    const t2 = '2026-11-05T11:00:00.000Z';

    // 1. Create session at t1, then delete at t2
    await request(app)
      .post('/api/v1/sync')
      .set('Cookie', [`token=${authToken}`])
      .send({
        operations: [
          {
            id: 'op-del-sess-create',
            entity: 'session',
            action: 'upsert',
            clientId: 'sess-del-lww',
            updatedAt: t1,
            payload: { date: '2026-11-05', planDayKey: 'D1' },
          },
          {
            id: 'op-del-sess-del',
            entity: 'session',
            action: 'delete',
            clientId: 'sess-del-lww',
            updatedAt: t2,
            payload: {},
          },
        ],
      });

    // 2. Stale upsert at t1 arrives later -> must be skipped, session stays deleted
    const staleRes = await request(app)
      .post('/api/v1/sync')
      .set('Cookie', [`token=${authToken}`])
      .send({
        operations: [
          {
            id: 'op-del-sess-stale',
            entity: 'session',
            action: 'upsert',
            clientId: 'sess-del-lww',
            updatedAt: t1,
            payload: { date: '2026-11-05', planDayKey: 'D2', deletedAt: null },
          },
        ],
      });

    expect(staleRes.status).toBe(200);
    expect(staleRes.body.results[0].status).toBe('skipped');
    const sess = await Session.findOne({ clientId: 'sess-del-lww' });
    expect(sess?.deletedAt).toBeDefined();
    expect(sess?.planDayKey).toBe('D1');
  });
});
