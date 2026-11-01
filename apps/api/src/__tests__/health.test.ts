import { describe, it, expect } from 'vitest';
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

describe('GET /api/v1/unknown', () => {
  it('returns 404 for unknown routes', async () => {
    const res = await request(app).get('/api/v1/unknown-route');
    expect(res.status).toBe(404);
  });
});

