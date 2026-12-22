import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import jwt from 'jsonwebtoken';
import { app } from '../app.js';
import { connectDb, disconnectDb } from '../db.js';
import { DailyLog } from '../models/DailyLog.js';
import { get_weekly_stats } from '../services/coachTools.js';

describe('Weekly Stats Insights API (GET /api/v1/insights/weekly-stats)', () => {
  let mongod: MongoMemoryServer;
  let authToken: string;

  beforeAll(async () => {
    process.env['JWT_SECRET'] = 'test-secret-key-32-characters-long!';
    authToken = jwt.sign({ sub: 'single-user' }, process.env['JWT_SECRET']);

    mongod = await MongoMemoryServer.create();
    await connectDb(mongod.getUri());
  });

  beforeEach(async () => {
    await DailyLog.deleteMany({});
  });

  afterAll(async () => {
    await disconnectDb();
    if (mongod) await mongod.stop();
  });

  it('rejects unauthenticated requests with 401', async () => {
    const res = await request(app).get('/api/v1/insights/weekly-stats');
    expect(res.status).toBe(401);
  });

  it('returns empty structures when no daily logs exist', async () => {
    const res = await request(app)
      .get('/api/v1/insights/weekly-stats')
      .set('Cookie', [`token=${authToken}`]);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      rows: [],
      trendBand: [],
      rateHistory: [],
      projection4: null,
      projection8: null,
      maintenance: null,
    });
    expect(await get_weekly_stats()).toEqual({ ...res.body, message: 'No daily logs found.' });
  });

  it('returns weekly rows, trend band, and flags sparse weeks', async () => {
    // Insert 2 entries in week of 2026-11-02 (Monday)
    await DailyLog.create([
      {
        date: '2026-11-02',
        weightKg: 65.0,
        calories: 2500,
        proteinG: 150,
        steps: 8000,
        sleepHours: 8,
      },
      {
        date: '2026-11-03',
        weightKg: 65.2,
        calories: 2600,
        proteinG: 160,
        steps: 9000,
        sleepHours: 7.5,
      },
    ]);

    const res = await request(app)
      .get('/api/v1/insights/weekly-stats')
      .set('Cookie', [`token=${authToken}`]);

    expect(res.status).toBe(200);
    expect(res.body.rows).toHaveLength(1);
    expect(res.body.rows[0].weekStart).toBe('2026-11-02');
    expect(res.body.rows[0].qualityFlag).toBe(true); // < 3 entries
    expect(res.body.rows[0].daysLogged).toBe(2);
    expect(res.body.rows[0].weightAvg).toBe(65.1);
    expect(res.body.rows[0].calAvg).toBe(2550);
    expect(res.body.trendBand).toHaveLength(2);
    expect(res.body.maintenance).toBeNull(); // < 3 weeks
  });

  it('limits Coach to the last eight weeks of Insights after computing the full trend', async () => {
    await DailyLog.insertMany(
      Array.from({ length: 70 }, (_, day) => ({
        date: new Date(Date.UTC(2026, 0, 5 + day)).toISOString().slice(0, 10),
        weightKg: day % 6 ? 65 + day / 20 : null,
        calories: 2400 + day,
      })),
    );
    const { body } = await request(app)
      .get('/api/v1/insights/weekly-stats')
      .set('Cookie', [`token=${authToken}`])
      .expect(200);
    expect(body.rows).toHaveLength(10);
    expect(body.rateHistory.length).toBeGreaterThan(8);
    expect(await get_weekly_stats()).toEqual({
      rows: body.rows.slice(-8),
      rateHistory: body.rateHistory.slice(-8),
    });
  });
});
