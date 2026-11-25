import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import jwt from 'jsonwebtoken';
import { app } from '../app.js';
import { connectDb, disconnectDb } from '../db.js';

describe('Measurements API (/api/v1/measurements)', () => {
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
    const res = await request(app).get('/api/v1/measurements');
    expect(res.status).toBe(401);
  });

  it('upserts measurement with PUT /api/v1/measurements/:date', async () => {
    const res = await request(app)
      .put('/api/v1/measurements/2026-11-01')
      .set('Cookie', `token=${authToken}`)
      .send({
        waist: 76,
        chest: 98,
        arm: 34.5,
        shoulders: 115,
        notes: 'baseline measure',
      });

    expect(res.status).toBe(200);
    expect(res.body.date).toBe('2026-11-01');
    expect(res.body.waist).toBe(76);
    expect(res.body.chest).toBe(98);
    expect(res.body.arm).toBe(34.5);
    expect(res.body.shoulders).toBe(115);
  });

  it('queries measurements with GET /api/v1/measurements?from=&to=', async () => {
    // Add second measurement
    await request(app)
      .put('/api/v1/measurements/2026-11-08')
      .set('Cookie', `token=${authToken}`)
      .send({
        waist: 75.5,
        chest: 98.5,
        arm: 34.8,
        shoulders: 115.5,
      });

    const res = await request(app)
      .get('/api/v1/measurements?from=2026-11-01&to=2026-11-10')
      .set('Cookie', `token=${authToken}`);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBe(2);
    expect(res.body[0].date).toBe('2026-11-01');
    expect(res.body[1].date).toBe('2026-11-08');
  });

  it('rejects out-of-range measurements, invalid dates, and future dates with 400', async () => {
    const cases = [
      { date: 'invalid-date', body: { waist: 76 } },
      { date: '2099-01-01', body: { waist: 76 } },
      { date: '2026-11-01', body: { waist: 10 } },
      { date: '2026-11-01', body: { chest: 300 } },
      { date: '2026-11-01', body: { arm: 5 } },
      { date: '2026-11-01', body: { shoulders: 300 } },
    ];
    for (const c of cases) {
      const res = await request(app)
        .put(`/api/v1/measurements/${c.date}`)
        .set('Cookie', `token=${authToken}`)
        .send(c.body);
      expect(res.status).toBe(400);
    }
  });
});
