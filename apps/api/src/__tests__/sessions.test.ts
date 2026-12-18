import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import jwt from 'jsonwebtoken';
import { app } from '../app.js';
import { connectDb, disconnectDb } from '../db.js';

describe('Sessions API (/api/v1/sessions)', () => {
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
    const res = await request(app).get('/api/v1/sessions');
    expect(res.status).toBe(401);
  });

  it('creates a new workout session with POST /api/v1/sessions', async () => {
    const res = await request(app)
      .post('/api/v1/sessions')
      .set('Cookie', [`token=${authToken}`])
      .send({
        date: '2026-11-02',
        planDayKey: 'D1',
      });

    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty('_id');
    expect(res.body.date).toBe('2026-11-02');
    expect(res.body.planDayKey).toBe('D1');
    expect(res.body).toHaveProperty('startedAt');
  });

  it('lists sessions with date filter GET /api/v1/sessions?from=&to=', async () => {
    const res = await request(app)
      .get('/api/v1/sessions?from=2026-11-01&to=2026-11-03')
      .set('Cookie', [`token=${authToken}`]);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThanOrEqual(1);
  });

  it('fetches a session by id with GET /api/v1/sessions/:id', async () => {
    const createRes = await request(app)
      .post('/api/v1/sessions')
      .set('Cookie', [`token=${authToken}`])
      .send({ date: '2026-11-03', planDayKey: 'D2' });

    const sessionId = createRes.body._id;

    const res = await request(app)
      .get(`/api/v1/sessions/${sessionId}`)
      .set('Cookie', [`token=${authToken}`]);

    expect(res.status).toBe(200);
    expect(res.body._id).toBe(sessionId);
    expect(res.body).toHaveProperty('sets');
    expect(Array.isArray(res.body.sets)).toBe(true);
  });

  it('updates session details with PATCH /api/v1/sessions/:id', async () => {
    const createRes = await request(app)
      .post('/api/v1/sessions')
      .set('Cookie', [`token=${authToken}`])
      .send({ date: '2026-11-04', planDayKey: 'D3' });

    const sessionId = createRes.body._id;

    const res = await request(app)
      .patch(`/api/v1/sessions/${sessionId}`)
      .set('Cookie', [`token=${authToken}`])
      .send({
        fatigue: 3,
        notes: 'Great pump on Bulgarian split squats',
        finishedAt: new Date().toISOString(),
      });

    expect(res.status).toBe(200);
    expect(res.body.fatigue).toBe(3);
    expect(res.body.notes).toBe('Great pump on Bulgarian split squats');
    expect(res.body).toHaveProperty('finishedAt');
  });

  it('deletes a session with DELETE /api/v1/sessions/:id', async () => {
    const createRes = await request(app)
      .post('/api/v1/sessions')
      .set('Cookie', [`token=${authToken}`])
      .send({ date: '2026-11-05', planDayKey: 'D4' });

    const sessionId = createRes.body._id;

    const deleteRes = await request(app)
      .delete(`/api/v1/sessions/${sessionId}`)
      .set('Cookie', [`token=${authToken}`]);

    expect(deleteRes.status).toBe(200);

    const getRes = await request(app)
      .get(`/api/v1/sessions/${sessionId}`)
      .set('Cookie', [`token=${authToken}`]);

    expect(getRes.status).toBe(404);
  });

  it('populates lastSetsByExercise from prior sessions excluding the active session', async () => {
    // 1. Create a prior session on 2026-11-01 and log sets for incline-db-press
    const priorSessionRes = await request(app)
      .post('/api/v1/sessions')
      .set('Cookie', [`token=${authToken}`])
      .send({ date: '2026-11-01', planDayKey: 'D1' });

    const priorSessionId = priorSessionRes.body._id;

    // Log working sets in the prior session
    await request(app)
      .post(`/api/v1/sessions/${priorSessionId}/sets`)
      .set('Cookie', [`token=${authToken}`])
      .send({
        exercise: 'incline-db-press',
        setIndex: 1,
        load: 14,
        loadUnit: 'perHand',
        reps: 15,
        rir: 2,
        isWarmup: false,
        clientId: 'prior-set-1',
      });

    await request(app)
      .post(`/api/v1/sessions/${priorSessionId}/sets`)
      .set('Cookie', [`token=${authToken}`])
      .send({
        exercise: 'incline-db-press',
        setIndex: 2,
        load: 14,
        loadUnit: 'perHand',
        reps: 13,
        rir: 1,
        isWarmup: false,
        clientId: 'prior-set-2',
      });

    // 2. Start a new session on 2026-11-08 for Push A (D1)
    const newSessionRes = await request(app)
      .post('/api/v1/sessions')
      .set('Cookie', [`token=${authToken}`])
      .send({ date: '2026-11-08', planDayKey: 'D1' });

    const newSessionId = newSessionRes.body._id;

    // Log a new set in the current active session
    await request(app)
      .post(`/api/v1/sessions/${newSessionId}/sets`)
      .set('Cookie', [`token=${authToken}`])
      .send({
        exercise: 'incline-db-press',
        setIndex: 1,
        load: 16,
        loadUnit: 'perHand',
        reps: 12,
        rir: 1,
        isWarmup: false,
        clientId: 'active-set-1',
      });

    // 3. Fetch the new session and inspect lastSetsByExercise
    const res = await request(app)
      .get(`/api/v1/sessions/${newSessionId}`)
      .set('Cookie', [`token=${authToken}`]);

    expect(res.status).toBe(200);
    expect(res.body.lastSetsByExercise).toBeDefined();

    const priorInfo = res.body.lastSetsByExercise['incline-db-press'];
    expect(priorInfo).toBeDefined();
    expect(priorInfo.sessionDate).toBe('2026-11-01');
    expect(priorInfo.sets).toHaveLength(2);
    expect(priorInfo.sets[0].load).toBe(14);
    expect(priorInfo.sets[0].reps).toBe(15);
    expect(priorInfo.sets[1].reps).toBe(13);
  });

  it.each(['planned', 'in_progress'])('undo returns %s and start is stable', async (status) => {
    const url = '/api/v1/sessions',
      cookie = ['token=' + authToken];
    const created = await request(app)
      .post(url)
      .set('Cookie', cookie)
      .send({ date: '2026-01-03', planDayKey: 'D2', status, notes: 'keep' });
    const patch = (data: object) =>
      request(app)
        .patch(url + '/' + created.body._id)
        .set('Cookie', cookie)
        .send(data);
    await patch({ status: 'skipped', skipReason: 'other', skipNote: 'remove', severity: 3 });
    const undo = await patch({ undoSkip: true });
    expect(undo.body).toMatchObject({ status, notes: 'keep' });
    for (const key of ['skipReason', 'skipNote', 'severity', 'finishedAt'])
      expect(undo.body[key]).toBeUndefined();
    expect(undo.body.startedAt).toBe(created.body.startedAt);
    const start = await patch({ status: 'in_progress' });
    expect(start.body.startedAt).toEqual(expect.any(String));
    expect((await patch({ status: 'in_progress' })).body.startedAt).toBe(start.body.startedAt);
  });
});
