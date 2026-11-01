import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import jwt from 'jsonwebtoken';
import { app } from '../app.js';
import { connectDb, disconnectDb } from '../db.js';
import { seedPlan } from '../seed/seedPlan.js';

describe('Plan API (/api/v1/plan)', () => {
  let mongod: MongoMemoryServer;
  let authToken: string;

  beforeAll(async () => {
    process.env['JWT_SECRET'] = 'test-secret-key-32-characters-long!';
    authToken = jwt.sign({ sub: 'single-user' }, process.env['JWT_SECRET']);

    mongod = await MongoMemoryServer.create();
    await connectDb(mongod.getUri());
    await seedPlan();
  });

  afterAll(async () => {
    await disconnectDb();
    if (mongod) {
      await mongod.stop();
    }
  });

  describe('GET /api/v1/plan', () => {
    it('returns 401 without auth token', async () => {
      const res = await request(app).get('/api/v1/plan');
      expect(res.status).toBe(401);
    });

    it('returns 200 and all 7 days with auth', async () => {
      const res = await request(app)
        .get('/api/v1/plan')
        .set('Cookie', [`token=${authToken}`]);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body).toHaveLength(7);

      const d1 = res.body.find((d: { key: string }) => d.key === 'D1');
      expect(d1).toBeDefined();
      expect(d1.name).toBe('Push A');
      expect(d1.kind).toBe('training');
      expect(d1.items.length).toBeGreaterThan(0);
      expect(d1.items[0]).toHaveProperty('exercise');
      expect(d1.items[0]).toHaveProperty('sets');
      expect(d1.items[0]).toHaveProperty('repMin');
      expect(d1.items[0]).toHaveProperty('repMax');
    });
  });

  describe('PUT /api/v1/plan/:key', () => {
    it('returns 401 without auth token', async () => {
      const res = await request(app)
        .put('/api/v1/plan/D1')
        .send({
          items: [
            { exercise: 'incline-db-press', sets: 3, repMin: 10, repMax: 15, restSec: 90 },
          ],
        });
      expect(res.status).toBe(401);
    });

    it('returns 404 for invalid plan key', async () => {
      const res = await request(app)
        .put('/api/v1/plan/D99')
        .set('Cookie', [`token=${authToken}`])
        .send({ items: [] });
      expect(res.status).toBe(404);
    });

    it('returns 400 when items validation fails', async () => {
      const res = await request(app)
        .put('/api/v1/plan/D1')
        .set('Cookie', [`token=${authToken}`])
        .send({
          items: [
            { exercise: 'incline-db-press', sets: 'not-a-number' },
          ],
        });
      expect(res.status).toBe(400);
    });

    it('updates plan day items successfully', async () => {
      const newItems = [
        { exercise: 'incline-db-press', sets: 5, repMin: 8, repMax: 12, restSec: 100 },
      ];

      const res = await request(app)
        .put('/api/v1/plan/D1')
        .set('Cookie', [`token=${authToken}`])
        .send({ items: newItems });

      expect(res.status).toBe(200);
      expect(res.body.key).toBe('D1');
      expect(res.body.items).toHaveLength(1);
      expect(res.body.items[0].sets).toBe(5);
    });
  });
});
