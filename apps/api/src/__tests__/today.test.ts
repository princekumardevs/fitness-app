import mongoose from 'mongoose';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import jwt from 'jsonwebtoken';
import { app } from '../app.js';
import { connectDb, disconnectDb } from '../db.js';
import { Exercise } from '../models/Exercise.js';
import { PlanDay } from '../models/PlanDay.js';
import { Settings } from '../models/Settings.js';
import { Session } from '../models/Session.js';
import { SetLog } from '../models/SetLog.js';

describe('Today API (GET /api/v1/today)', () => {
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
          sets: 3,
          repMin: 12,
          repMax: 20,
          restSec: 120,
        },
      ],
    });
  });

  afterAll(async () => {
    await disconnectDb();
    if (mongod) await mongod.stop();
  });

  it('rejects unauthenticated requests with 401', async () => {
    const res = await request(app).get('/api/v1/today?date=2026-11-02');
    expect(res.status).toBe(401);
  });

  it('switches to Hybrid without importing nutrition or replacing legacy days', async () => {
    const read = async (date: string) =>
      (
        await request(app)
          .get('/api/v1/today?date=' + date)
          .set('Cookie', ['token=' + authToken])
          .expect(200)
      ).body.planDays;
    expect((await read('2026-12-18'))[0].name).toBe('Push A');
    const days = await read('2026-12-19');
    expect(days.map((d: { name: string }) => d.name)).toEqual([
      'Upper A',
      'Lower A',
      'Recovery',
      'Upper B',
      'Lower B',
      'Optional · Rest',
      'Rest',
    ]);
    expect(days[5].kind).toBe('rest');
    expect((await read('2026-12-21'))[0].items[0]).toMatchObject({
      exercise: 'wall-handstand',
      sets: 3,
      repMin: 15,
      repMax: 30,
      restSec: 90,
    });
    expect(await Settings.countDocuments()).toBe(0);
    expect(await PlanDay.findOne({ key: 'D1' })).toMatchObject({ name: 'Push A' });
  });
  it('excludes soft-deleted sessions and sets, and computes progression from latest valid session by date', async () => {
    // Valid session on 2026-10-26 (D1 Monday) with 3 sets @ 10kg x 20 RIR 1 -> should suggest 12.5kg
    const validPrev = await Session.create({
      date: '2026-10-26',
      planDayKey: 'D1',
      status: 'completed',
      startedAt: new Date('2026-10-26T07:00:00Z'),
      finishedAt: new Date('2026-10-26T08:00:00Z'),
    });
    for (let i = 1; i <= 3; i++) {
      await SetLog.create({
        sessionId: validPrev._id,
        exercise: 'incline-db-press',
        setIndex: i,
        load: 10,
        loadUnit: 'perHand',
        reps: 20,
        rir: 1,
        isWarmup: false,
        clientId: `today-prev-${i}`,
        updatedAt: new Date(),
      });
    }

    // Older date (2026-10-19) inserted AFTER validPrev (higher _id) @ 7.5kg
    const olderPrev = await Session.create({
      date: '2026-10-19',
      planDayKey: 'D1',
      status: 'completed',
      startedAt: new Date('2026-10-19T07:00:00Z'),
      finishedAt: new Date('2026-10-19T08:00:00Z'),
    });
    for (let i = 1; i <= 3; i++) {
      await SetLog.create({
        sessionId: olderPrev._id,
        exercise: 'incline-db-press',
        setIndex: i,
        load: 7.5,
        loadUnit: 'perHand',
        reps: 20,
        rir: 1,
        isWarmup: false,
        clientId: `today-older-${i}`,
        updatedAt: new Date(),
      });
    }

    // Soft-deleted session on target date 2026-11-02 (should NOT appear in todaySessions or lastFinishedSession)
    await Session.create({
      date: '2026-11-02',
      planDayKey: 'D1',
      status: 'completed',
      finishedAt: new Date('2026-11-02T08:00:00Z'),
      deletedAt: new Date(),
    });

    // Active session on 2026-11-02 with 1 active set and 1 soft-deleted set
    const active = await Session.create({
      date: '2026-11-02',
      planDayKey: 'D1',
      status: 'in_progress',
      startedAt: new Date('2026-11-02T09:00:00Z'),
    });
    await SetLog.create([
      {
        sessionId: active._id,
        exercise: 'incline-db-press',
        setIndex: 1,
        load: 12.5,
        reps: 12,
        rir: 2,
        isWarmup: false,
        clientId: 'today-act-1',
        updatedAt: new Date(),
      },
      {
        sessionId: active._id,
        exercise: 'incline-db-press',
        setIndex: 2,
        load: 12.5,
        reps: 12,
        rir: 2,
        isWarmup: false,
        deletedAt: new Date(),
        clientId: 'today-act-del',
        updatedAt: new Date(),
      },
    ]);

    const res = await request(app)
      .get('/api/v1/today?date=2026-11-02')
      .set('Cookie', `token=${authToken}`);

    expect(res.status).toBe(200);
    expect(res.body.todaySessions).toHaveLength(1);
    expect(res.body.activeSession.sets).toHaveLength(1);
    expect(res.body.lastFinishedSession.date).toBe('2026-10-26');
    expect(res.body.suggestions['incline-db-press'].suggestedLoad).toBe(12.5);
  });

  it('bounds reads across exercises and sessions', async () => {
    const items = Array.from({ length: 6 }, (_, i) => ({
      exercise: 'press-' + i,
      sets: 3,
      repMin: 8,
      repMax: 12,
      restSec: 90,
    }));
    await PlanDay.create({ key: 'D2', name: 'Push B', kind: 'training', items });
    for (const [i, item] of items.entries()) {
      await Exercise.create({
        slug: item.exercise,
        name: item.exercise,
        primaryMuscle: 'chest',
        type: 'load',
        increment: 2.5,
      });
      const session = await Session.create({
        date: '2026-10-27',
        planDayKey: 'D2',
        status: 'completed',
        startedAt: new Date(),
        finishedAt: new Date(),
      });
      await SetLog.create({
        sessionId: session._id,
        exercise: item.exercise,
        setIndex: 1,
        load: 10,
        reps: 10,
        rir: 1,
        isWarmup: false,
        clientId: 'sample-' + i,
        updatedAt: new Date(),
      });
    }
    await Session.create({
      date: '2026-11-03',
      planDayKey: 'D2',
      status: 'in_progress',
      startedAt: new Date(),
    });
    let reads = 0;
    const previous = mongoose.get('debug');
    mongoose.set('debug', (_collection: string, method: string) => {
      if (['find', 'findOne', 'distinct', 'aggregate', 'countDocuments'].includes(method)) reads++;
    });
    try {
      const today = await request(app)
        .get('/api/v1/today?date=2026-11-03')
        .set('Cookie', `token=${authToken}`)
        .expect(200);
      const todayReads = reads;
      reads = 0;
      const history = await request(app)
        .get('/api/v1/sessions/history?limit=7')
        .set('Cookie', `token=${authToken}`)
        .expect(200);
      expect(Object.keys(today.body.suggestions)).toHaveLength(6);
      expect(Object.keys(today.body.activeSession.lastSetsByExercise)).toHaveLength(6);
      expect(history.body.sessions).toHaveLength(7);
      expect({ todayReads, historyReads: reads }).toEqual({ todayReads: 10, historyReads: 3 });
    } finally {
      mongoose.set('debug', previous);
    }
  });
});
