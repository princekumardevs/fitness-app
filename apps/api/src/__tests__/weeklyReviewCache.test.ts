/**
 * Tests for the weekly-review in-memory cache.
 *
 * Strategy: mock `generateWeeklyReviewPhrasing` so we can count calls, then
 * verify the cache prevents a second AI call within the TTL window.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import jwt from 'jsonwebtoken';
import { app } from '../app.js';
import { connectDb, disconnectDb } from '../db.js';

// ── Mock the Gemini service so tests never hit the real API ───────────────────
vi.mock('../services/gemini.js', () => ({
  parseWorkoutTextWithGemini: vi.fn(),
  generateWeeklyReviewPhrasing: vi.fn().mockResolvedValue({
    summary: 'Mock weekly summary',
    aiGenerated: true,
  }),
}));

// Import AFTER mocking so the route picks up the mock
import { generateWeeklyReviewPhrasing } from '../services/gemini.js';

describe('Weekly review cache (GET /api/v1/insights/weekly-review)', () => {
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
    vi.restoreAllMocks();
  });

  it('calls generateWeeklyReviewPhrasing on the first request', async () => {
    vi.mocked(generateWeeklyReviewPhrasing).mockClear();

    const res = await request(app)
      .get('/api/v1/insights/weekly-review?week=2026-10-13')
      .set('Cookie', [`token=${authToken}`]);

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('summary', 'Mock weekly summary');
    expect(res.body).toHaveProperty('aiGenerated', true);
    expect(generateWeeklyReviewPhrasing).toHaveBeenCalledTimes(1);
  });

  it('returns cached response without calling Gemini on the second request within TTL', async () => {
    vi.mocked(generateWeeklyReviewPhrasing).mockClear();

    // Second request for the same past week — should hit cache
    const res = await request(app)
      .get('/api/v1/insights/weekly-review?week=2026-10-13')
      .set('Cookie', [`token=${authToken}`]);

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('summary', 'Mock weekly summary');
    // Gemini must NOT have been called again
    expect(generateWeeklyReviewPhrasing).toHaveBeenCalledTimes(0);
  });

  it('calls Gemini again for a different week (separate cache key)', async () => {
    vi.mocked(generateWeeklyReviewPhrasing).mockClear();

    const res = await request(app)
      .get('/api/v1/insights/weekly-review?week=2026-10-20')
      .set('Cookie', [`token=${authToken}`]);

    expect(res.status).toBe(200);
    // Different week → cache miss → Gemini called
    expect(generateWeeklyReviewPhrasing).toHaveBeenCalledTimes(1);
  });

  it('rejects unauthenticated requests with 401', async () => {
    const res = await request(app).get('/api/v1/insights/weekly-review');
    expect(res.status).toBe(401);
  });
});
