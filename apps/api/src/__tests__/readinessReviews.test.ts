import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import jwt from 'jsonwebtoken';
import { app } from '../app.js';
import { connectDb, disconnectDb } from '../db.js';
import { DailyLog } from '../models/DailyLog.js';
import { Session } from '../models/Session.js';
import { SetLog } from '../models/SetLog.js';
import { Exercise } from '../models/Exercise.js';
import { get_readiness } from '../services/coachTools.js';

describe('Batch D Insights API (/api/v1/insights/readiness, deload, pr-timeline, weekly-review)', () => {
  let mongod: MongoMemoryServer;
  let authToken: string;

  beforeAll(async () => {
    process.env['JWT_SECRET'] = 'test-secret-key-32-characters-long!';
    authToken = jwt.sign({ sub: 'single-user' }, process.env['JWT_SECRET']);

    mongod = await MongoMemoryServer.create();
    await connectDb(mongod.getUri());

    await Exercise.create([
      { slug: 'bench-press', name: 'Bench Press', primaryMuscle: 'chest', type: 'load' },
      { slug: 'barbell-squat', name: 'Barbell Squat', primaryMuscle: 'quads', type: 'load' },
    ]);
  });

  afterAll(async () => {
    await disconnectDb();
    if (mongod) await mongod.stop();
  });

  describe('GET /api/v1/insights/readiness', () => {
    afterEach(() => vi.useRealTimers());

    it('rejects unauthenticated request with 401', async () => {
      const res = await request(app).get('/api/v1/insights/readiness');
      expect(res.status).toBe(401);
    });

    it('returns null readiness when no sleep or fatigue logged', async () => {
      const res = await request(app)
        .get('/api/v1/insights/readiness')
        .set('Cookie', `token=${authToken}`);

      expect(res.status).toBe(200);
      expect(res.body.readiness).toBeNull();
      expect(await get_readiness()).toEqual({
        readiness: null,
        message: 'Insufficient sleep/fatigue data to compute readiness.',
      });
    });

    it('uses seven IST dates for sleep and excludes future logs and sessions in both views', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-10-31T18:30:00Z')); // Nov 1, midnight IST
      const read = () =>
        request(app)
          .get('/api/v1/insights/readiness')
          .set('Cookie', `token=${authToken}`)
          .expect(200);
      try {
        await DailyLog.create([
          { date: '2026-10-25', sleepHours: 2 },
          { date: '2026-11-02', sleepHours: 10 },
        ]);
        await Session.create({
          date: '2026-11-02',
          status: 'completed',
          planDayKey: 'D1',
          fatigue: 5,
        });
        expect((await read()).body).toEqual({ readiness: null });
        expect((await get_readiness()).readiness).toBeNull();

        await DailyLog.create([
          { date: '2026-10-26', sleepHours: 6 },
          { date: '2026-10-31', sleepHours: 8 },
        ]);
        await Session.create({
          date: '2026-10-24',
          status: 'completed',
          planDayKey: 'D1',
          fatigue: 2,
        });
        const { body } = await read();
        expect(body).toEqual(await get_readiness());
        expect(body.readiness.components).toMatchObject([
          { name: 'Sleep', rawValue: '7 hrs', formula: expect.stringContaining('Recent average') },
          { name: 'Fatigue', rawValue: '2 / 5' },
          { name: 'Spacing', rawValue: '8d rest' },
        ]);

        await DailyLog.create({ date: '2026-11-01', sleepHours: 5 });
        const today = await read();
        expect(today.body).toEqual(await get_readiness());
        expect(today.body.readiness.components[0]).toMatchObject({
          rawValue: '5 hrs',
          formula: expect.stringContaining('Logged sleep'),
        });
      } finally {
        await DailyLog.deleteMany({ date: { $lte: '2026-11-02' } });
        await Session.deleteMany({ date: { $lte: '2026-11-02' } });
      }
    });

    it('computes transparent readiness score when sleep and fatigue exist', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-11-10T09:00:00Z'));
      await DailyLog.create({
        date: '2026-11-10',
        sleepHours: 8.0,
      });

      const session = await Session.create({
        status: 'completed',
        date: '2026-11-09',
        planDayKey: 'D1',
        fatigue: 2,
      });

      await SetLog.create({
        sessionId: session._id,
        exercise: 'bench-press',
        setIndex: 1,
        load: 80,
        reps: 8,
        rir: 1,
        isWarmup: false,
        clientId: 'readiness-set-1',
        updatedAt: new Date(),
      });

      const res = await request(app)
        .get('/api/v1/insights/readiness')
        .set('Cookie', `token=${authToken}`);

      expect(res.status).toBe(200);
      expect(res.body.readiness).not.toBeNull();
      expect(res.body.readiness.score).toBeGreaterThanOrEqual(80);
      expect(res.body.readiness.rating).toBe('optimal');
      expect(res.body.readiness.components.length).toBeGreaterThanOrEqual(2);
      expect(res.body.readiness.formula).toBeDefined();
    });
  });

  describe('GET /api/v1/insights/pr-timeline', () => {
    it('rejects unauthenticated request with 401', async () => {
      const res = await request(app).get('/api/v1/insights/pr-timeline');
      expect(res.status).toBe(401);
    });

    it('returns chronological PR events across exercises', async () => {
      const s1 = await Session.create({
        status: 'completed',
        date: '2026-11-01',
        planDayKey: 'D1',
      });
      await SetLog.create({
        sessionId: s1._id,
        exercise: 'bench-press',
        setIndex: 1,
        load: 90,
        reps: 5,
        isWarmup: false,
        clientId: 'pr-set-1',
        updatedAt: new Date(),
      });

      const res = await request(app)
        .get('/api/v1/insights/pr-timeline')
        .set('Cookie', `token=${authToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.events)).toBe(true);
      expect(res.body.events.length).toBeGreaterThanOrEqual(1);
      const event = res.body.events[0];
      expect(event.exerciseSlug).toBe('bench-press');
      expect(event.exerciseName).toBe('Bench Press');
      expect(event.estimated1RM).toBeGreaterThan(0);
    });
  });

  describe('GET /api/v1/insights/weekly-review', () => {
    it('rejects unauthenticated request with 401', async () => {
      const res = await request(app).get('/api/v1/insights/weekly-review');
      expect(res.status).toBe(401);
    });

    it('computes weekly review metrics and fallback summary', async () => {
      const res = await request(app)
        .get('/api/v1/insights/weekly-review?week=2026-11-09')
        .set('Cookie', `token=${authToken}`);

      expect(res.status).toBe(200);
      expect(res.body.metrics).toBeDefined();
      expect(res.body.metrics.weekStart).toBe('2026-11-09');
      expect(res.body.summary).toBeDefined();
      expect(typeof res.body.summary).toBe('string');
    });
  });
});
