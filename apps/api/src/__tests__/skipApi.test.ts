import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import jwt from 'jsonwebtoken';
import { app } from '../app.js';
import { connectDb, disconnectDb } from '../db.js';
import { Session } from '../models/Session.js';
import { SetLog } from '../models/SetLog.js';

describe('Skip API (Sessions, Exercises, Sets & Offline Sync)', () => {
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

  it('allows skipping a whole day that was never started', async () => {
    const res = await request(app)
      .post('/api/v1/sessions')
      .set('Cookie', [`token=${authToken}`])
      .send({
        date: '2026-11-02',
        planDayKey: 'D1',
        status: 'skipped',
        skipReason: 'sick',
        skipNote: 'High fever',
      });

    expect(res.status).toBe(201);
    expect(res.body.status).toBe('skipped');
    expect(res.body.skipReason).toBe('sick');
    expect(res.body.skipNote).toBe('High fever');
    expect(res.body.startedAt).toBeUndefined();
  });

  it('allows skipping a whole day with pain bodyArea and severity', async () => {
    const res = await request(app)
      .post('/api/v1/sessions')
      .set('Cookie', [`token=${authToken}`])
      .send({
        date: '2026-11-03',
        planDayKey: 'D2',
        status: 'skipped',
        skipReason: 'injury_pain',
        bodyArea: 'lower back',
        severity: 4,
        skipNote: 'Acute strain while bending',
      });

    expect(res.status).toBe(201);
    expect(res.body.status).toBe('skipped');
    expect(res.body.skipReason).toBe('injury_pain');
    expect(res.body.bodyArea).toBe('lower back');
    expect(res.body.severity).toBe(4);
  });

  it('rejects a range with Shift Week before creating or changing any session', async () => {
    const date = '2026-10-05';
    const conflict = { status: 'skipped', shiftRestOfWeek: true, multiDayEnd: '2026-10-07' };
    await request(app)
      .post('/api/v1/sessions')
      .set('Cookie', [`token=${authToken}`])
      .send({ date, planDayKey: 'D1', ...conflict })
      .expect(400);
    const planned = await Session.create({ date, planDayKey: 'D1', status: 'planned' });
    await request(app)
      .patch(`/api/v1/sessions/${planned._id}`)
      .set('Cookie', [`token=${authToken}`])
      .send(conflict)
      .expect(400);
    const sync = await request(app)
      .post('/api/v1/sync')
      .set('Cookie', [`token=${authToken}`])
      .send({
        operations: [
          {
            id: 'invalid-skip',
            clientId: 'invalid-skip',
            action: 'upsert',
            entity: 'session',
            updatedAt: new Date().toISOString(),
            payload: { date, planDayKey: 'D1', ...conflict },
          },
        ],
      })
      .expect(200);
    expect(sync.body.results).toMatchObject([
      { status: 'conflict', error: 'Use Skip Only for multiple days.' },
    ]);
    expect((await Session.findById(planned._id))?.status).toBe('planned');
    expect(await Session.countDocuments({ date: { $gte: date, $lte: '2026-10-11' } })).toBe(1);
  });

  it('skips an earlier shifted plan in place and leaves started days intact', async () => {
    const shifted = await Session.create({
      date: '2026-10-20',
      planDayKey: 'D1',
      status: 'planned',
    });
    const active = await Session.create({
      date: '2026-10-21',
      planDayKey: 'D2',
      status: 'in_progress',
      startedAt: new Date(),
    });
    await request(app)
      .post('/api/v1/sessions')
      .set('Cookie', [`token=${authToken}`])
      .send({
        date: '2026-10-19',
        planDayKey: 'D1',
        status: 'skipped',
        skipReason: 'travel',
        multiDayEnd: '2026-10-21',
      })
      .expect(201);
    expect(await Session.findById(shifted._id)).toMatchObject({
      planDayKey: 'D1',
      status: 'skipped',
      skipReason: 'travel',
    });
    expect((await Session.findById(active._id))?.status).toBe('in_progress');
    expect(await Session.countDocuments({ date: { $gte: '2026-10-19', $lte: '2026-10-21' } })).toBe(
      3,
    );
  });

  it('supports multi-day range for whole-day skips', async () => {
    const res = await request(app)
      .post('/api/v1/sessions')
      .set('Cookie', [`token=${authToken}`])
      .send({
        date: '2026-11-05',
        planDayKey: 'D4',
        status: 'skipped',
        skipReason: 'travel',
        multiDayEnd: '2026-11-07',
        skipNote: 'Work conference',
      });

    expect(res.status).toBe(201);
    expect(res.body.status).toBe('skipped');
    expect(res.body.multiDayEnd).toBe('2026-11-07');

    // Verify subsequent days in range were created as skipped
    const nextDay = await Session.findOne({ date: '2026-11-06' });
    expect(nextDay).not.toBeNull();
    expect(nextDay?.status).toBe('skipped');
    expect(nextDay?.skipReason).toBe('travel');

    const endDay = await Session.findOne({ date: '2026-11-07' });
    expect(endDay).not.toBeNull();
    expect(endDay?.status).toBe('skipped');
  });

  it('shifts the rest of the week by one day when selected', async () => {
    // 2026-11-09 is Monday (D1). Tuesday 2026-11-10 is D2.
    const res = await request(app)
      .post('/api/v1/sessions')
      .set('Cookie', [`token=${authToken}`])
      .send({
        date: '2026-11-10',
        planDayKey: 'D2',
        status: 'skipped',
        skipReason: 'no_time',
        shiftRestOfWeek: true,
      });

    expect(res.status).toBe(201);

    // Wednesday (2026-11-11) should now have shifted planDayKey D2
    const wedSession = await Session.findOne({ date: '2026-11-11' });
    expect(wedSession).not.toBeNull();
    expect(wedSession?.planDayKey).toBe('D2');
    expect(wedSession?.status).toBe('planned');

    // Thursday (2026-11-12) should have shifted planDayKey D3
    const thuSession = await Session.findOne({ date: '2026-11-12' });
    expect(thuSession).not.toBeNull();
    expect(thuSession?.planDayKey).toBe('D3');
  });

  it('allows skipping the rest of an in-progress session', async () => {
    // Create an in-progress session
    const createRes = await request(app)
      .post('/api/v1/sessions')
      .set('Cookie', [`token=${authToken}`])
      .send({
        date: '2026-11-08',
        planDayKey: 'D7',
      });
    expect(createRes.status).toBe(201);
    const sessionId = createRes.body._id;

    // Skip the rest of the session
    const skipRes = await request(app)
      .patch(`/api/v1/sessions/${sessionId}`)
      .set('Cookie', [`token=${authToken}`])
      .send({
        status: 'skipped',
        skipReason: 'fatigue_sleep',
        skipNote: 'Exhausted after 2 exercises',
      });

    expect(skipRes.status).toBe(200);
    expect(skipRes.body.status).toBe('skipped');
    expect(skipRes.body.skipReason).toBe('fatigue_sleep');
    expect(skipRes.body.skipNote).toBe('Exhausted after 2 exercises');
    expect(skipRes.body.finishedAt).toBeDefined();
  });

  it('allows skipping and unskipping an exercise inside a session', async () => {
    const sessionRes = await request(app)
      .post('/api/v1/sessions')
      .set('Cookie', [`token=${authToken}`])
      .send({
        date: '2026-11-01',
        planDayKey: 'D1',
      });
    const sessionId = sessionRes.body._id;

    // Skip exercise
    const skipExRes = await request(app)
      .patch(`/api/v1/sessions/${sessionId}/exercises/overhead-press`)
      .set('Cookie', [`token=${authToken}`])
      .send({
        status: 'skipped',
        skipReason: 'injury_pain',
        bodyArea: 'shoulder',
        severity: 3,
        skipNote: 'Pinching sensation',
      });

    expect(skipExRes.status).toBe(200);
    expect(skipExRes.body.exercises).toHaveLength(1);
    expect(skipExRes.body.exercises[0]).toMatchObject({
      exercise: 'overhead-press',
      status: 'skipped',
      skipReason: 'injury_pain',
      bodyArea: 'shoulder',
      severity: 3,
    });

    // Unskip exercise
    const unskipExRes = await request(app)
      .patch(`/api/v1/sessions/${sessionId}/exercises/overhead-press`)
      .set('Cookie', [`token=${authToken}`])
      .send({
        status: 'done',
      });

    expect(unskipExRes.status).toBe(200);
    expect(unskipExRes.body.exercises[0].status).toBe('done');
    expect(unskipExRes.body.exercises[0].skipReason).toBeUndefined();
  });

  it('allows skipping and unskipping a set', async () => {
    const sessionRes = await request(app)
      .post('/api/v1/sessions')
      .set('Cookie', [`token=${authToken}`])
      .send({
        date: '2026-11-01',
        planDayKey: 'D1',
      });
    const sessionId = sessionRes.body._id;

    // Create a set
    const setRes = await request(app)
      .post(`/api/v1/sessions/${sessionId}/sets`)
      .set('Cookie', [`token=${authToken}`])
      .send({
        exercise: 'incline-dumbbell-press',
        setIndex: 1,
        clientId: 'test-set-skip-1',
        load: 12.5,
        reps: 10,
        rir: 2,
      });
    expect(setRes.status).toBe(201);
    const setId = setRes.body._id;

    // Skip set
    const skipSetRes = await request(app)
      .patch(`/api/v1/sets/${setId}/skip`)
      .set('Cookie', [`token=${authToken}`])
      .send({
        skipReason: 'injury_pain',
        bodyArea: 'wrist',
        severity: 2,
        skipNote: 'Mild wrist tweak',
      });

    expect(skipSetRes.status).toBe(200);
    expect(skipSetRes.body.status).toBe('skipped');
    expect(skipSetRes.body.skipReason).toBe('injury_pain');
    expect(skipSetRes.body.bodyArea).toBe('wrist');
    expect(skipSetRes.body.severity).toBe(2);

    // Unskip set
    const unskipSetRes = await request(app)
      .patch(`/api/v1/sets/${setId}/unskip`)
      .set('Cookie', [`token=${authToken}`]);

    expect(unskipSetRes.status).toBe(200);
    expect(unskipSetRes.body.status).toBe('done');
    expect(unskipSetRes.body.skipReason).toBeUndefined();
  });

  it('idempotently syncs skipped session and set operations via /sync', async () => {
    const syncRes = await request(app)
      .post('/api/v1/sync')
      .set('Cookie', [`token=${authToken}`])
      .send({
        operations: [
          {
            id: 'op-session-1',
            entity: 'session',
            action: 'upsert',
            clientId: 'sync-skipped-session-client-1',
            updatedAt: '2026-11-01T12:00:00Z',
            payload: {
              date: '2026-10-30',
              planDayKey: 'D5',
              status: 'skipped',
              skipReason: 'sick',
              skipNote: 'Stomach bug',
            },
          },
          {
            id: 'op-set-1',
            entity: 'set',
            action: 'upsert',
            clientId: 'sync-skipped-set-client-1',
            updatedAt: '2026-11-01T12:00:00Z',
            payload: {
              sessionId: 'sync-skipped-session-client-1',
              exercise: 'lateral-raise',
              setIndex: 2,
              status: 'skipped',
              skipReason: 'equipment',
              skipNote: 'No dumbbells free',
            },
          },
        ],
      });

    expect(syncRes.status).toBe(200);
    expect(syncRes.body.results).toHaveLength(2);
    expect(syncRes.body.results[0].status).toBe('applied');
    expect(syncRes.body.results[1].status).toBe('applied');

    const syncedSession = await Session.findOne({ clientId: 'sync-skipped-session-client-1' });
    expect(syncedSession?.status).toBe('skipped');
    expect(syncedSession?.skipReason).toBe('sick');

    const syncedSet = await SetLog.findOne({ clientId: 'sync-skipped-set-client-1' });
    expect(syncedSet?.status).toBe('skipped');
    expect(syncedSet?.skipReason).toBe('equipment');
  });
});
