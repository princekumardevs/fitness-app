import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import jwt from 'jsonwebtoken';
import { app } from '../app.js';
import { connectDb, disconnectDb } from '../db.js';
import { Exercise } from '../models/Exercise.js';
import { PlanDay } from '../models/PlanDay.js';

describe('Full Round-Trip Lifecycle & Insight Recomputation', () => {
  let mongod: MongoMemoryServer;
  let authToken: string;

  beforeAll(async () => {
    process.env['JWT_SECRET'] = 'test-secret-key-32-characters-long!';
    authToken = jwt.sign({ sub: 'single-user' }, process.env['JWT_SECRET']);

    mongod = await MongoMemoryServer.create();
    await connectDb(mongod.getUri());

    await Exercise.create({
      slug: 'incline-db-press',
      name: 'Incline DB press',
      primaryMuscle: 'chest',
      secondaryMuscles: ['front-delts', 'triceps'],
      type: 'load',
      increment: 2.5,
    });

    await PlanDay.create({
      key: 'D1',
      name: 'Push A',
      kind: 'training',
      items: [
        {
          exercise: 'incline-db-press',
          sets: 2,
          repMin: 10,
          repMax: 15,
          restSec: 120,
        },
      ],
    });
  });

  afterAll(async () => {
    await disconnectDb();
    if (mongod) await mongod.stop();
  });

  it('recomputes volume, progression, lifts, and exercise-detail after create, log, skip, edit, delete, and restore', async () => {
    // 1. Create session on a past Monday (2026-11-02)
    const sessRes = await request(app)
      .post('/api/v1/sessions')
      .set('Cookie', [`token=${authToken}`])
      .send({
        date: '2026-11-02',
        planDayKey: 'D1',
        status: 'in_progress',
        clientId: 'rt-sess-1',
      });
    expect(sessRes.status).toBe(201);
    const sessionId = sessRes.body._id as string;

    // 2. Log 2 working sets hitting top of rep range (10kg x 15 @ RIR 1)
    const set1Res = await request(app)
      .post(`/api/v1/sessions/${sessionId}/sets`)
      .set('Cookie', [`token=${authToken}`])
      .send({
        exercise: 'incline-db-press',
        setIndex: 1,
        load: 10,
        loadUnit: 'perHand',
        reps: 15,
        rir: 1,
        isWarmup: false,
        clientId: 'rt-set-1',
      });
    expect(set1Res.status).toBe(201);
    const set1Id = set1Res.body._id as string;

    const set2Res = await request(app)
      .post(`/api/v1/sessions/${sessionId}/sets`)
      .set('Cookie', [`token=${authToken}`])
      .send({
        exercise: 'incline-db-press',
        setIndex: 2,
        load: 10,
        loadUnit: 'perHand',
        reps: 15,
        rir: 1,
        isWarmup: false,
        clientId: 'rt-set-2',
      });
    expect(set2Res.status).toBe(201);

    // Complete session
    const completeRes = await request(app)
      .patch(`/api/v1/sessions/${sessionId}`)
      .set('Cookie', [`token=${authToken}`])
      .send({ status: 'completed', finishedAt: '2026-11-02T09:00:00.000Z' });
    expect(completeRes.status).toBe(200);

    // Verify initial insights
    const vol1 = await request(app)
      .get('/api/v1/insights/volume?week=2026-11-02')
      .set('Cookie', [`token=${authToken}`]);
    expect(vol1.body.totalHardSets).toBe(2);

    const prog1 = await request(app)
      .get('/api/v1/insights/progression?exercise=incline-db-press')
      .set('Cookie', [`token=${authToken}`]);
    expect(prog1.body.action).toBe('increase_load');
    expect(prog1.body.suggestedLoad).toBe(12.5);

    const lifts1 = await request(app)
      .get('/api/v1/insights/lifts?exercise=incline-db-press')
      .set('Cookie', [`token=${authToken}`]);
    expect(lifts1.body.maxLoad).toBe(10);

    // 3. Log a 3rd set and skip it -> must NOT count toward volume or maxLoad
    const set3Res = await request(app)
      .post(`/api/v1/sessions/${sessionId}/sets`)
      .set('Cookie', [`token=${authToken}`])
      .send({
        exercise: 'incline-db-press',
        setIndex: 3,
        load: 15,
        loadUnit: 'perHand',
        reps: 12,
        rir: 1,
        isWarmup: false,
        clientId: 'rt-set-3',
      });
    expect(set3Res.status).toBe(201);
    const set3Id = set3Res.body._id as string;

    const skipSetRes = await request(app)
      .patch(`/api/v1/sets/${set3Id}/skip`)
      .set('Cookie', [`token=${authToken}`])
      .send({ skipReason: 'injury_pain', bodyArea: 'shoulder', severity: 2 });
    expect(skipSetRes.status).toBe(200);

    const volAfterSkip = await request(app)
      .get('/api/v1/insights/volume?week=2026-11-02')
      .set('Cookie', [`token=${authToken}`]);
    expect(volAfterSkip.body.totalHardSets).toBe(2);

    const liftsAfterSkip = await request(app)
      .get('/api/v1/insights/lifts?exercise=incline-db-press')
      .set('Cookie', [`token=${authToken}`]);
    expect(liftsAfterSkip.body.maxLoad).toBe(10);

    // 4. Edit set 1 load to 12.5kg -> insights must reflect 12.5kg
    const editRes = await request(app)
      .patch(`/api/v1/sets/${set1Id}`)
      .set('Cookie', [`token=${authToken}`])
      .send({ load: 12.5, reps: 15, rir: 1 });
    expect(editRes.status).toBe(200);

    const liftsAfterEdit = await request(app)
      .get('/api/v1/insights/lifts?exercise=incline-db-press')
      .set('Cookie', [`token=${authToken}`]);
    expect(liftsAfterEdit.body.maxLoad).toBe(12.5);

    const detailAfterEdit = await request(app)
      .get('/api/v1/insights/exercise-detail?exercise=incline-db-press')
      .set('Cookie', [`token=${authToken}`]);
    expect(detailAfterEdit.body.bestSet.load).toBe(12.5);

    // 5. Soft-delete session -> insights must drop back to empty/0
    const delRes = await request(app)
      .delete(`/api/v1/sessions/${sessionId}`)
      .set('Cookie', [`token=${authToken}`]);
    expect(delRes.status).toBe(200);

    const volAfterDel = await request(app)
      .get('/api/v1/insights/volume?week=2026-11-02')
      .set('Cookie', [`token=${authToken}`]);
    expect(volAfterDel.body.totalHardSets).toBe(0);

    const progAfterDel = await request(app)
      .get('/api/v1/insights/progression?exercise=incline-db-press')
      .set('Cookie', [`token=${authToken}`]);
    expect(progAfterDel.body.action).toBe('initial');

    const liftsAfterDel = await request(app)
      .get('/api/v1/insights/lifts?exercise=incline-db-press')
      .set('Cookie', [`token=${authToken}`]);
    expect(liftsAfterDel.body.maxLoad).toBe(0);
    expect(liftsAfterDel.body.history).toHaveLength(0);

    // 6. Restore session -> insights must recompute back to 2 hard sets and 12.5kg maxLoad
    const restoreRes = await request(app)
      .post(`/api/v1/sessions/${sessionId}/restore`)
      .set('Cookie', [`token=${authToken}`]);
    expect(restoreRes.status).toBe(200);

    const volAfterRestore = await request(app)
      .get('/api/v1/insights/volume?week=2026-11-02')
      .set('Cookie', [`token=${authToken}`]);
    expect(volAfterRestore.body.totalHardSets).toBe(2);

    const liftsAfterRestore = await request(app)
      .get('/api/v1/insights/lifts?exercise=incline-db-press')
      .set('Cookie', [`token=${authToken}`]);
    expect(liftsAfterRestore.body.maxLoad).toBe(12.5);

    const detailAfterRestore = await request(app)
      .get('/api/v1/insights/exercise-detail?exercise=incline-db-press')
      .set('Cookie', [`token=${authToken}`]);
    expect(detailAfterRestore.body.bestSet.load).toBe(12.5);
  });
});
