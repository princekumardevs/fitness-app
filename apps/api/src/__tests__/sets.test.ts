import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import jwt from 'jsonwebtoken';
import { app } from '../app.js';
import { connectDb, disconnectDb } from '../db.js';
import { Session } from '../models/Session.js';

describe('Sets API (/api/v1/sessions/:id/sets, /api/v1/sets/:id, /api/v1/exercises/:slug/last-sets)', () => {
  let mongod: MongoMemoryServer;
  let authToken: string;
  let sessionId: string;

  beforeAll(async () => {
    process.env['JWT_SECRET'] = 'test-secret-key-32-characters-long!';
    authToken = jwt.sign({ sub: 'single-user' }, process.env['JWT_SECRET']);

    mongod = await MongoMemoryServer.create();
    await connectDb(mongod.getUri());

    const session = await Session.create({
      date: '2026-11-02',
      planDayKey: 'D1',
      startedAt: new Date(),
    });
    sessionId = session._id.toString();
  });

  afterAll(async () => {
    await disconnectDb();
    if (mongod) await mongod.stop();
  });

  it('adds a set to a session with POST /api/v1/sessions/:id/sets', async () => {
    const res = await request(app)
      .post(`/api/v1/sessions/${sessionId}/sets`)
      .set('Cookie', [`token=${authToken}`])
      .send({
        exercise: 'incline-db-press',
        setIndex: 1,
        load: 12.5,
        loadUnit: 'perHand',
        reps: 15,
        rir: 1,
        isWarmup: false,
        clientId: 'client-set-uuid-1',
        updatedAt: new Date().toISOString(),
      });

    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty('_id');
    expect(res.body.exercise).toBe('incline-db-press');
    expect(res.body.load).toBe(12.5);
    expect(res.body.reps).toBe(15);
    expect(res.body.rir).toBe(1);
    expect(res.body.clientId).toBe('client-set-uuid-1');
  });

  it('upserts idempotently when the same clientId is submitted', async () => {
    const res = await request(app)
      .post(`/api/v1/sessions/${sessionId}/sets`)
      .set('Cookie', [`token=${authToken}`])
      .send({
        exercise: 'incline-db-press',
        setIndex: 1,
        load: 15,
        loadUnit: 'perHand',
        reps: 16,
        rir: 0,
        isWarmup: false,
        clientId: 'client-set-uuid-1',
        updatedAt: new Date().toISOString(),
      });

    expect(res.status).toBe(200);
    expect(res.body.load).toBe(15);
    expect(res.body.reps).toBe(16);
  });

  it('updates a set with PATCH /api/v1/sets/:id', async () => {
    // Create another set
    const createRes = await request(app)
      .post(`/api/v1/sessions/${sessionId}/sets`)
      .set('Cookie', [`token=${authToken}`])
      .send({
        exercise: 'lateral-raise',
        setIndex: 1,
        load: 5.6,
        loadUnit: 'perHand',
        reps: 18,
        rir: 2,
        isWarmup: false,
        clientId: 'client-set-uuid-2',
        updatedAt: new Date().toISOString(),
      });

    const setId = createRes.body._id;

    const res = await request(app)
      .patch(`/api/v1/sets/${setId}`)
      .set('Cookie', [`token=${authToken}`])
      .send({
        load: 7.5,
        reps: 15,
        rir: 1,
      });

    expect(res.status).toBe(200);
    expect(res.body.load).toBe(7.5);
    expect(res.body.reps).toBe(15);
    expect(res.body.rir).toBe(1);
  });

  it('deletes a set with DELETE /api/v1/sets/:id', async () => {
    const createRes = await request(app)
      .post(`/api/v1/sessions/${sessionId}/sets`)
      .set('Cookie', [`token=${authToken}`])
      .send({
        exercise: 'lateral-raise',
        setIndex: 2,
        load: 5.6,
        loadUnit: 'perHand',
        reps: 15,
        rir: 2,
        isWarmup: false,
        clientId: 'client-set-uuid-3',
        updatedAt: new Date().toISOString(),
      });

    const setId = createRes.body._id;

    const res = await request(app)
      .delete(`/api/v1/sets/${setId}`)
      .set('Cookie', [`token=${authToken}`]);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
  });

  it('fetches last-session sets for an exercise with GET /api/v1/exercises/:slug/last-sets', async () => {
    // Past completed session: 2026-10-26 (one week prior)
    const pastSession = await Session.create({
      date: '2026-10-26',
      planDayKey: 'D1',
      startedAt: new Date('2026-10-26T10:00:00Z'),
      finishedAt: new Date('2026-10-26T11:00:00Z'),
    });

    await request(app)
      .post(`/api/v1/sessions/${pastSession._id}/sets`)
      .set('Cookie', [`token=${authToken}`])
      .send({
        exercise: 'incline-db-press',
        setIndex: 1,
        load: 12.5,
        loadUnit: 'perHand',
        reps: 15,
        rir: 1,
        isWarmup: false,
        clientId: 'past-set-1',
        updatedAt: new Date('2026-10-26T10:15:00Z').toISOString(),
      });

    const res = await request(app)
      .get('/api/v1/exercises/incline-db-press/last-sets')
      .query({ beforeDate: '2026-11-02' })
      .set('Cookie', [`token=${authToken}`]);

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('sessionDate', '2026-10-26');
    expect(Array.isArray(res.body.sets)).toBe(true);
    expect(res.body.sets.length).toBeGreaterThan(0);
    expect(res.body.sets[0].load).toBe(12.5);
    expect(res.body.sets[0].reps).toBe(15);
  });
});
