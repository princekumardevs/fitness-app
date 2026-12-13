import { randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { app } from '../app.js';
import { connectDb, disconnectDb } from '../db.js';
import { DailyLog } from '../models/DailyLog.js';
import { historyQuerySchema } from '../routes/sessions.js';
import { GeminiProvider } from '../services/llm/gemini.js';

let server: MongoMemoryServer;
let cookie: string;

beforeAll(async () => {
  const secret = randomBytes(32).toString('hex');
  vi.stubEnv('JWT_SECRET', secret);
  cookie = 'token=' + jwt.sign({ sub: 'single-user' }, secret);
  server = await MongoMemoryServer.create();
  await connectDb(server.getUri());
  await DailyLog.init();
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await disconnectDb();
  await server?.stop();
});

it('preserves the daily document and omitted fields while accepting explicit nulls', async () => {
  const date = '2024-02-04';
  const original = await DailyLog.create({ date, steps: 500, note: 'preserve' });
  const result = await request(app)
    .put('/api/v1/daily/' + date)
    .set('Cookie', cookie)
    .send({ steps: null, date: '2024-02-05', _id: 'ignored', unexpected: true })
    .expect(200);
  expect(result.body).toMatchObject({
    _id: String(original._id),
    date,
    steps: null,
    note: 'preserve',
  });
  expect(result.body).not.toHaveProperty('unexpected');
  expect(await DailyLog.findById(original._id).lean()).toMatchObject({
    date,
    steps: null,
    note: 'preserve',
  });
  expect(await DailyLog.countDocuments({ date: '2024-02-05' })).toBe(0);
});

it('rejects non-numeric steps without accepting other fields from the invalid update', async () => {
  const date = '2024-02-06';
  const result = await request(app)
    .put('/api/v1/daily/' + date)
    .set('Cookie', cookie)
    .send({ steps: { value: 300 }, note: 'invalid' })
    .expect(400);
  expect(result.body.error).toEqual(expect.any(String));
  expect(await DailyLog.exists({ date })).toBeNull();
});

it('keeps history limit coercion, defaults and bounds', () => {
  expect(historyQuerySchema.parse({}).limit).toBe(20);
  expect(historyQuerySchema.parse({ limit: '50' }).limit).toBe(50);
  expect(historyQuerySchema.safeParse({ limit: '51' }).success).toBe(false);
});

it('requires authentication and returns a structured error for malformed sync entries', async () => {
  const body = { operations: [null] };
  await request(app).post('/api/v1/sync').send(body).expect(401);
  const result = await request(app)
    .post('/api/v1/sync')
    .set('Cookie', cookie)
    .send(body)
    .expect(400);
  expect(result.body.error.fieldErrors.operations).toEqual([expect.any(String)]);
});

it('enforces the 50 KiB JSON limit on the actual UTF-8 sync envelope', async () => {
  const body = { operations: [], extra: '測' };
  body.extra += 'x'.repeat(50 * 1024 - Buffer.byteLength(JSON.stringify(body)));
  const post = () => request(app).post('/api/v1/sync').set('Cookie', cookie).send(body);
  await post().expect(200, { results: [] });
  body.extra += 'x';
  await post().expect(413);
});

it('uses the Gemini SDK over mocked HTTP for single-chunk streaming and JSON output', async () => {
  const response = (text: string) =>
    Response.json({ candidates: [{ content: { role: 'model', parts: [{ text }] } }] });
  const transport = vi
    .fn()
    .mockResolvedValueOnce(response('training summary'))
    .mockResolvedValueOnce(response('{"sets":[]}'));
  vi.stubGlobal('fetch', transport);
  try {
    const provider = new GeminiProvider('synthetic', 'test-model');
    const chunks: string[] = [];
    const result = await provider.stream(
      { systemPrompt: 'Test', messages: [{ role: 'user', content: 'Summary' }] },
      (chunk) => chunks.push(chunk),
    );
    expect(chunks).toEqual(['training summary']);
    expect(result.text).toBe(chunks[0]);
    const json = await provider.jsonOutput({ systemPrompt: 'Test', userPrompt: 'Sets' });
    expect(JSON.parse(json)).toEqual({ sets: [] });
    expect(transport).toHaveBeenCalledTimes(2);
  } finally {
    vi.unstubAllGlobals();
  }
});
