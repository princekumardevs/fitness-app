import { describe, it, expect, vi } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDb, disconnectDb, mongoose } from '../db.js';
import request from 'supertest';
import { app } from '../app.js';

describe('GET /api/v1/health', () => {
  it('returns 200 with status ok', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'ok' });
    expect(typeof res.body.ts).toBe('string');
  });

  it('returns a valid ISO timestamp', async () => {
    const res = await request(app).get('/api/v1/health');
    const date = new Date(res.body.ts);
    expect(date.toString()).not.toBe('Invalid Date');
  });
});

describe('GET /api/v1/ready', () => {
  it('fails closed without a connection while health stays live', async () => {
    await request(app).get('/api/v1/ready').expect(503, { status: 'unavailable' });
    await request(app).get('/api/v1/health').expect(200);
  });

  it('requires a successful bounded ping and withholds driver errors', async () => {
    const server = await MongoMemoryServer.create();
    try {
      await connectDb(server.getUri());
      const ping = vi.spyOn(mongoose.connection.db!, 'command');
      await request(app).get('/api/v1/ready').expect('Cache-Control', 'no-store').expect(200, {
        status: 'ready',
      });
      expect(ping).toHaveBeenCalledWith({ ping: 1 }, { timeoutMS: 1500 });
      ping.mockRejectedValueOnce(new Error('synthetic private detail'));
      await request(app).get('/api/v1/ready').expect(503, { status: 'unavailable' });
      await request(app).get('/api/v1/health').expect(200);
    } finally {
      vi.restoreAllMocks();
      await disconnectDb();
      await server.stop();
    }
  });
});

describe('GET /api/v1/unknown', () => {
  it('does not substitute the app HTML for an expired script URL', async () => {
    await request(app)
      .get('/assets/ProgressView-missing.js')
      .expect(404)
      .expect('Content-Type', /json/);
  });

  it('returns 404 for unknown routes', async () => {
    const res = await request(app).get('/api/v1/unknown-route');
    expect(res.status).toBe(404);
  });
});
