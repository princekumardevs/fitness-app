import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import jwt from 'jsonwebtoken';
import { app } from '../app.js';
import { connectDb, disconnectDb } from '../db.js';

describe('Daily Log and Weight Insights API (/api/v1/daily, /api/v1/insights/weight)', () => {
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
    const res = await request(app).get('/api/v1/daily');
    expect(res.status).toBe(401);
  });

  it('upserts a daily log with PUT /api/v1/daily/:date', async () => {
    const res = await request(app)
      .put('/api/v1/daily/2026-11-01')
      .set('Cookie', [`token=${authToken}`])
      .send({
        weightKg: 59.8,
        steps: 8200,
        sleepHours: 7.5,
        calories: 2700,
        proteinG: 125,
        note: 'Rest day, feeling recovered',
      });

    expect(res.status).toBe(200);
    expect(res.body.date).toBe('2026-11-01');
    expect(res.body.weightKg).toBe(59.8);
    expect(res.body.steps).toBe(8200);
    expect(res.body.sleepHours).toBe(7.5);
    expect(res.body.calories).toBe(2700);
    expect(res.body.proteinG).toBe(125);
  });

  it('updates an existing daily log when called again for the same date', async () => {
    const res = await request(app)
      .put('/api/v1/daily/2026-11-01')
      .set('Cookie', [`token=${authToken}`])
      .send({
        weightKg: 59.9,
      });

    expect(res.status).toBe(200);
    expect(res.body.weightKg).toBe(59.9);
  });

  it('fetches daily logs with date filter GET /api/v1/daily?from=&to=', async () => {
    // Add another day
    await request(app)
      .put('/api/v1/daily/2026-11-02')
      .set('Cookie', [`token=${authToken}`])
      .send({ weightKg: 60.0 });

    const res = await request(app)
      .get('/api/v1/daily?from=2026-11-01&to=2026-11-02')
      .set('Cookie', [`token=${authToken}`]);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBe(2);
  });

  it('computes moving average and weekly rate via GET /api/v1/insights/weight', async () => {
    // Populate consecutive entries to trigger moving average
    const weights = [60.0, 60.2, 60.1, 60.3];
    for (let i = 0; i < weights.length; i++) {
      const day = String(i + 3).padStart(2, '0');
      await request(app)
        .put(`/api/v1/daily/2026-11-${day}`)
        .set('Cookie', [`token=${authToken}`])
        .send({ weightKg: weights[i] });
    }

    const res = await request(app)
      .get('/api/v1/insights/weight?from=2026-11-01&to=2026-11-06')
      .set('Cookie', [`token=${authToken}`]);

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('points');
    expect(Array.isArray(res.body.points)).toBe(true);
    expect(res.body).toHaveProperty('latest');
    expect(res.body.latest).toHaveProperty('movingAverage');
  });

  it('rejects out-of-range fields and future dates on PUT /api/v1/daily/:date', async () => {
    const cases = [
      { date: '2026-11-01', body: { weightKg: 25 } },
      { date: '2026-11-01', body: { weightKg: 305 } },
      { date: '2026-11-01', body: { steps: 150000 } },
      { date: '2026-11-01', body: { calories: 25000 } },
      { date: '2026-11-01', body: { proteinG: 1500 } },
      { date: '2099-01-01', body: { weightKg: 60 } },
    ];
    for (const c of cases) {
      const res = await request(app)
        .put(`/api/v1/daily/${c.date}`)
        .set('Cookie', [`token=${authToken}`])
        .send(c.body);
      expect(res.status).toBe(400);
    }
  });
});
