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
});
