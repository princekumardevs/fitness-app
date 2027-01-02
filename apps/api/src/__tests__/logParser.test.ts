import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import jwt from 'jsonwebtoken';
import { app } from '../app.js';
import { connectDb, disconnectDb } from '../db.js';
import { Exercise } from '../models/Exercise.js';
import { parseWorkoutTextWithGemini } from '../services/gemini.js';

// Mock gemini service to test route without hitting external API
vi.mock('../services/gemini.js', () => ({
  parseWorkoutTextWithGemini: vi.fn(async (text: string) => {
    if (text.includes('invalid')) {
      return {
        raw: text,
        sets: [],
        warnings: ['Could not parse any sets'],
      };
    }

    return {
      raw: text,
      matchedExercise: {
        slug: 'incline-db-press',
        name: 'Incline DB Press',
      },
      sets: [
        {
          exerciseSlug: 'incline-db-press',
          load: 15,
          loadUnit: 'perHand',
          reps: 15,
          rir: 1,
          isWarmup: false,
        },
        {
          exerciseSlug: 'incline-db-press',
          load: 15,
          loadUnit: 'perHand',
          reps: 14,
          rir: 1,
          isWarmup: false,
        },
        {
          exerciseSlug: 'incline-db-press',
          load: 15,
          loadUnit: 'perHand',
          reps: 12,
          rir: 2,
          isWarmup: false,
        },
      ],
      warnings: [],
    };
  }),
}));

describe('Gemini Quick-Log Parser API (POST /api/v1/log/parse)', () => {
  let mongod: MongoMemoryServer;
  let authToken: string;

  beforeAll(async () => {
    process.env['JWT_SECRET'] = 'test-secret-key-32-characters-long!';
    process.env['GEMINI_API_KEY'] = 'test-gemini-key';
    authToken = jwt.sign({ sub: 'single-user' }, process.env['JWT_SECRET']);

    mongod = await MongoMemoryServer.create();
    await connectDb(mongod.getUri());

    await Exercise.create([
      {
        slug: 'incline-db-press',
        name: 'Incline DB Press',
        primaryMuscle: 'chest',
        secondaryMuscles: ['front delts', 'triceps'],
        type: 'load',
        increment: 2.5,
      },
      {
        slug: 'pull-up',
        name: 'Pull-up',
        primaryMuscle: 'lats',
        secondaryMuscles: ['biceps'],
        type: 'bodyweight',
        increment: 2.5,
      },
      {
        slug: 'smith-rdl',
        name: 'Smith Romanian Deadlift',
        primaryMuscle: 'hamstrings',
        secondaryMuscles: ['glutes'],
        type: 'load',
        increment: 2.5,
      },
    ]);
  });

  afterAll(async () => {
    await disconnectDb();
    if (mongod) await mongod.stop();
  });

  it('rejects unauthenticated requests with 401', async () => {
    const res = await request(app).post('/api/v1/log/parse').send({ text: 'incline 15kg 15 reps' });

    expect(res.status).toBe(401);
  });

  it('rejects requests with missing or empty text with 400', async () => {
    const res = await request(app)
      .post('/api/v1/log/parse')
      .set('Cookie', `token=${authToken}`)
      .send({ text: '   ' });

    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty('error');
  });

  it('parses valid freeform text into structured sets with 200', async () => {
    const res = await request(app)
      .post('/api/v1/log/parse')
      .set('Cookie', `token=${authToken}`)
      .send({ text: 'incline db press 15kg 15, 14, 12 RIR 1' });

    expect(res.status).toBe(200);
    expect(res.body.matchedExercise.slug).toBe('incline-db-press');
    expect(res.body.sets).toHaveLength(3);
    expect(res.body.sets[0].load).toBe(15);
    expect(res.body.sets[0].reps).toBe(15);
    expect(res.body.sets[0].rir).toBe(1);
    expect(res.body.sets[1].reps).toBe(14);
    expect(res.body.sets[2].reps).toBe(12);
  });

  it('returns warnings when no sets can be parsed', async () => {
    const res = await request(app)
      .post('/api/v1/log/parse')
      .set('Cookie', `token=${authToken}`)
      .send({ text: 'invalid text that cannot be parsed' });

    expect(res.status).toBe(200);
    expect(res.body.sets).toHaveLength(0);
    expect(res.body.warnings.length).toBeGreaterThan(0);
  });

  it('restricts the Gym catalog to requested Gym slugs and enables Gym mode', async () => {
    const parseMock = vi.mocked(parseWorkoutTextWithGemini);
    const post = (body: object) =>
      request(app).post('/api/v1/log/parse').set('Cookie', `token=${authToken}`).send(body);

    const ok = await post({ text: 'x', gymSlugs: ['smith-rdl'] });
    expect(ok.status).toBe(200);
    expect(parseMock).toHaveBeenCalledWith(
      'x',
      [{ slug: 'smith-rdl', name: 'Smith Romanian Deadlift' }],
      true,
    );

    const bad = await post({ text: 'x', gymSlugs: ['not-a-gym-exercise'] });
    expect(bad.status).toBe(400);

    const empty = await post({ text: 'x', gymSlugs: [] });
    expect(empty.status).toBe(400);

    const tooMany = await post({
      text: 'x',
      gymSlugs: Array.from({ length: 8 }, () => 'smith-rdl'),
    });
    expect(tooMany.status).toBe(400);
  });
});
