import { createHash, randomBytes, randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { app } from '../app.js';
import { connectDb, disconnectDb, mongoose } from '../db.js';
import { Conversation } from '../models/Conversation.js';
import { DailyLog } from '../models/DailyLog.js';
import { PlanDay } from '../models/PlanDay.js';
import { Session } from '../models/Session.js';
import { SetLog } from '../models/SetLog.js';
import { Settings } from '../models/Settings.js';

const path = '/api/v1/integrations/lifeos/summary';
const key = 'LIFEOS_INTEGRATION_TOKEN_SHA256';
const token = randomBytes(32).toString('hex');
const digest = createHash('sha256').update(token).digest('hex');
const auth = `Bearer ${token}`;
const secret = randomBytes(32).toString('hex');
const login = jwt.sign({ sub: 'single-user' }, secret);
const now = '2026-12-28T04:30:00.000Z';
const date = '2026-12-28';
const base = { date, planDayKey: 'D1', status: 'completed' as const };
let server: MongoMemoryServer;
let ip = 0;
const get = () => request(app).get(path).set('X-Forwarded-For', `192.0.2.${ip}`);
const read = () =>
  get().set('Authorization', auth).expect('Cache-Control', 'private, no-store').expect(200);

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  await connectDb(server.getUri());
});
beforeEach(async () => {
  ip++;
  vi.stubEnv(key, digest);
  vi.stubEnv('JWT_SECRET', secret);
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(now) });
  await Promise.all(Object.values(mongoose.connection.collections).map((c) => c.deleteMany({})));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});
afterAll(async () => {
  await disconnectDb();
  await server?.stop();
});

async function work(sessionId: mongoose.Types.ObjectId, fields: object = {}) {
  return SetLog.create({
    sessionId,
    clientId: randomUUID(),
    exercise: 'press',
    setIndex: 1,
    updatedAt: new Date(),
    reps: 5,
    ...fields,
  });
}

it('fails closed before any read on invalid configuration and rejects revoked credentials', async () => {
  const query = vi.spyOn(Settings, 'findOne');
  for (const config of [undefined, '', 'z'.repeat(64), digest.slice(2), digest + '00']) {
    vi.stubEnv(key, config);
    await get()
      .set('Authorization', auth)
      .expect('Cache-Control', 'private, no-store')
      .expect(503, { error: 'Summary unavailable' });
  }
  vi.stubEnv(key, createHash('sha256').update(randomBytes(32)).digest('hex'));
  await get().set('Authorization', auth).expect(401);
  expect(query).not.toHaveBeenCalled();
});

it('requires exactly one dedicated bearer, never a cookie, digest, passcode or JWT', async () => {
  const query = vi.spyOn(Session, 'find');
  for (const value of [
    '',
    `Basic ${token}`,
    `Bearer ${token} x`,
    'Bearer 48261937',
    `Bearer ${digest}`,
    `Bearer ${login}`,
    `Bearer ${secret}`,
    `Bearer ${randomBytes(32).toString('hex')}`,
  ]) {
    const req = get().set('Cookie', `token=${login}`);
    if (value) req.set('Authorization', value);
    await req.expect('Cache-Control', 'private, no-store').expect(401, { error: 'Unauthorized' });
  }
  await get().set('Cookie', `token=${token}`).expect(401);
  await get()
    .set({ Authorization: [auth, auth] })
    .expect(401);
  expect(query).not.toHaveBeenCalled();
});

it('leaves normal cookie and bearer authentication intact and denies integration reads and writes elsewhere', async () => {
  await request(app).get('/api/v1/plan').set('Cookie', `token=${login}`).expect(200);
  await request(app).get('/api/v1/plan').set('Authorization', `Bearer ${login}`).expect(200);
  for (const req of [
    request(app).get('/api/v1/plan'),
    request(app).get('/api/v1/export?format=json'),
    request(app).post('/api/v1/sync'),
    request(app).post('/api/v1/sessions'),
    request(app).put(`/api/v1/daily/${date}`),
  ])
    await req.set('Authorization', auth).expect(401);
  await request(app).get('/api/v1/today').set('Cookie', `token=${token}`).expect(401);
});

it('rejects parameters, bodies and other methods, including Express implicit HEAD, without CORS', async () => {
  await get()
    .set('Authorization', auth)
    .query({ date })
    .expect('Cache-Control', 'private, no-store')
    .expect(400);
  await get()
    .set('Authorization', auth)
    .type('json')
    .send('{')
    .expect('Cache-Control', 'private, no-store')
    .expect(400);
  for (const req of [
    request(app).post(path),
    request(app).head(path),
    request(app).options(path),
    request(app).delete(path),
  ]) {
    const res = await req
      .set('Origin', 'http://localhost:5173')
      .set('Authorization', auth)
      .expect('Cache-Control', 'private, no-store')
      .expect('Allow', 'GET')
      .expect(405);
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  }
});

it('rate limits unauthorized requests and returns a private error', async () => {
  for (let i = 0; i < 30; i++) await get().expect(401);
  await get()
    .set('Authorization', auth)
    .expect('Cache-Control', 'private, no-store')
    .expect(429, { error: 'Too many requests' });
});

it('returns the exact empty Monday contract with the default Hybrid block', async () => {
  const response = await read();
  expect(response.body).toEqual({
    schemaVersion: 1,
    source: 'fittrack',
    scope: 'server_only',
    generatedAt: now,
    date,
    block: { program: 'hybrid', start: '2026-12-21', week: 2 },
    workout: {
      plan: { key: 'D1', name: 'Upper A', program: 'hybrid', kind: 'training' },
      state: 'scheduled',
      reason: null,
    },
    week: { start: date, end: '2027-01-03', completedSessions: 0, trainingDays: 0 },
    latestWeight: null,
    daily: null,
  });
});

it('rolls Sunday rest, week counts and daily values over at IST midnight', async () => {
  const previous = await Session.create({ ...base, date: '2026-12-26' });
  await work(previous._id);
  await DailyLog.create({ date: '2026-12-27', steps: 300 }, { date, steps: 0, weightKg: 63 });
  vi.setSystemTime(new Date('2026-12-27T18:29:59.999Z'));
  expect((await read()).body).toMatchObject({
    date: '2026-12-27',
    workout: { state: 'rest', plan: { key: 'D7' } },
    week: { start: '2026-12-21', completedSessions: 1, trainingDays: 1 },
    daily: { steps: 300 },
    latestWeight: null,
  });
  vi.setSystemTime(new Date('2026-12-27T18:30:00.000Z'));
  expect((await read()).body).toMatchObject({
    date,
    workout: { state: 'scheduled' },
    week: { start: date, completedSessions: 0, trainingDays: 0 },
    daily: { steps: 0 },
    latestWeight: { date, kg: 63 },
  });
});

it('honors dated prescriptions, active sessions and skips on a recovery day', async () => {
  vi.setSystemTime(new Date('2026-12-30T04:30:00Z'));
  const plan = { key: 'D2', program: 'hybrid', name: 'Shifted lower', kind: 'training' } as const;
  const row = await Session.create({
    date: '2026-12-30',
    planDayKey: 'D2',
    status: 'planned',
    prescription: { ...plan, items: [] },
  });
  expect((await read()).body.workout).toEqual({ plan, state: 'scheduled', reason: null });
  await Session.updateOne({ _id: row._id }, { status: 'in_progress', startedAt: new Date() });
  await work(row._id);
  expect((await read()).body).toMatchObject({
    workout: { plan, state: 'in_progress' },
    week: { completedSessions: 0 },
  });
  await Session.updateOne({ _id: row._id }, { status: 'skipped' });
  expect((await read()).body.workout).toEqual({ plan, state: 'unknown', reason: 'skipped' });
});

it('distinguishes unknown schedules, saved legacy plans and post-block review from rest', async () => {
  vi.setSystemTime(new Date('2026-12-14T05:00:00Z'));
  expect((await read()).body).toMatchObject({
    block: null,
    workout: { plan: null, state: 'unknown' },
  });
  await PlanDay.create({ key: 'D1', name: 'Legacy', kind: 'training' });
  expect((await read()).body.workout).toMatchObject({
    state: 'scheduled',
    plan: { name: 'Legacy', program: null },
  });
  vi.setSystemTime(new Date('2027-03-15T05:00:00Z'));
  expect((await read()).body).toMatchObject({
    block: null,
    workout: { plan: null, state: 'unknown' },
  });
});

it('excludes empty finishes, warmups, skips, zero work and deleted evidence', async () => {
  const row = await Session.create(base);
  for (const fields of [
    { isWarmup: true },
    { status: 'skipped' },
    { reps: 0 },
    { deletedAt: new Date() },
  ])
    await work(row._id, fields);
  const deleted = await Session.create({ ...base, deletedAt: new Date() });
  await work(deleted._id);
  expect((await read()).body).toMatchObject({
    workout: { state: 'unknown', reason: 'no_recorded_work' },
    week: { completedSessions: 0, trainingDays: 0 },
  });
});

it('counts distinct training dates, multiple finishes, timed work and legacy finishes only through today', async () => {
  vi.setSystemTime(new Date('2026-12-30T04:30:00Z'));
  const today = { ...base, date: '2026-12-30' };
  const first = await Session.create(base);
  const second = await Session.create(today);
  const third = await Session.create({ ...today, status: 'in_progress', finishedAt: new Date() });
  const future = await Session.create({ ...base, date: '2026-12-31' });
  await work(first._id);
  await work(second._id);
  await work(second._id);
  await work(third._id, { exercise: 'wall-handstand', reps: undefined, seconds: 8 });
  await work(future._id);
  expect((await read()).body).toMatchObject({
    workout: { state: 'completed' },
    week: { completedSessions: 3, trainingDays: 2 },
  });
  await Session.create({ ...today, status: 'in_progress', startedAt: new Date() });
  expect((await read()).body).toMatchObject({
    workout: { state: 'in_progress' },
    week: { completedSessions: 3 },
  });
});

it('keeps zero and missing distinct, validates confirmation and immediately reflects corrections', async () => {
  await DailyLog.create({ date, steps: 0, sleepHours: 0, proteinG: 0 });
  expect((await read()).body.daily).toEqual({
    date,
    updatedAt: now,
    confirmationAt: null,
    steps: 0,
    sleepHours: 0,
    proteinG: 0,
    calories: null,
    caloriesComplete: null,
  });
  await DailyLog.updateOne(
    { date },
    { calories: 0, caloriesComplete: true, confirmedCalories: 10 },
  );
  expect((await read()).body.daily.caloriesComplete).toBe(false);
  await DailyLog.updateOne({ date }, { confirmedCalories: 0, confirmationAt: new Date() });
  expect((await read()).body.daily).toMatchObject({
    calories: 0,
    caloriesComplete: true,
    confirmationAt: now,
  });
  const correct = (fields: object) =>
    request(app)
      .put(`/api/v1/daily/${date}`)
      .set('Cookie', `token=${login}`)
      .send(fields)
      .expect(200);
  await correct({ steps: 560, weightKg: 64.2 });
  expect((await read()).body.daily).toMatchObject({ steps: 560, caloriesComplete: true });
  await correct({ calories: 1700, proteinG: 90, sleepHours: 7.5, weightKg: 63.4 });
  expect((await read()).body).toMatchObject({
    daily: {
      calories: 1700,
      caloriesComplete: false,
      confirmationAt: null,
      proteinG: 90,
      sleepHours: 7.5,
    },
    latestWeight: { date, kg: 63.4 },
  });
});

it('reads only summary data and leaves all stored documents unchanged', async () => {
  await Settings.create({
    block: { start: date, bars: true, pike: false, diet: { notes: 'private' } },
  });
  await Conversation.create({ title: 'private' });
  await DailyLog.create(
    { date: '2026-10-01', weightKg: 61 },
    { date: '2026-12-23', weightKg: 62 },
    { date, note: 'private', calories: 2000, confirmedCalories: 2000, caloriesComplete: false },
  );
  const row = await Session.create({ ...base, notes: 'private', skipNote: 'private' });
  await work(row._id, { skipNote: 'private' });
  const snapshot = () =>
    Promise.all(
      Object.values(mongoose.connection.collections).map((c) =>
        c.find().sort({ _id: 1 }).toArray(),
      ),
    );
  const before = await snapshot();
  const sets = vi.spyOn(SetLog, 'find');
  const conversations = vi.spyOn(Conversation, 'find');
  const response = await read();
  expect(sets).not.toHaveBeenCalled();
  expect(conversations).not.toHaveBeenCalled();
  expect(response.body.block).toEqual({ program: 'hybrid', start: date, week: 1 });
  expect(response.body.latestWeight).toEqual({ date: '2026-12-23', kg: 62 });
  expect(response.body.daily.caloriesComplete).toBe(false);
  expect(response.text).not.toMatch(
    /private|_id|clientId|sets|notes|confirmedCalories|prescription|diet|token/i,
  );
  expect(await snapshot()).toEqual(before);
});

it('sanitizes database errors and rejects invalid stored output', async () => {
  vi.spyOn(Settings, 'findOne').mockImplementationOnce(() => {
    throw new Error('private database detail');
  });
  const fail = () =>
    get()
      .set('Authorization', auth)
      .expect('Cache-Control', 'private, no-store')
      .expect(503, { error: 'Summary unavailable' });
  await fail();
  await DailyLog.create({ date, steps: -1 });
  await fail();
});

it('refuses to publish truncated weekly counts', async () => {
  await Session.insertMany(Array.from({ length: 201 }, () => base));
  await get()
    .set('Authorization', auth)
    .expect('Cache-Control', 'private, no-store')
    .expect(503, { error: 'Summary unavailable' });
});
