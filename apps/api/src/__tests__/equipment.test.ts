import { beforeAll, afterAll, it, expect } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { defaultEquipment, hybridDays, hybridTraining } from '@fitness-app/shared';
import { app } from '../app.js';
import { connectDb, disconnectDb, mongoose } from '../db.js';
import { Session } from '../models/Session.js';
import { SetLog } from '../models/SetLog.js';
import { Settings } from '../models/Settings.js';
import { Exercise } from '../models/Exercise.js';
import { computeLastSetsByExercise } from '../services/sessionHelper.js';

const path = '/api/v1/settings/equipment';
const profile = {
  perHand: [10, 5.6, 5, 5],
  total: [],
  added: [5],
  bench: true,
  pullUpBar: false,
  parallelBars: false,
};
const settings = { ...defaultEquipment, active: 'Home', Home: profile };
let db: MongoMemoryServer;
let cookie: string;
beforeAll(async () => {
  process.env['JWT_SECRET'] = 'test-secret-key-for-equipment-only';
  cookie = 'token=' + jwt.sign({ sub: 'single-user' }, process.env['JWT_SECRET']);
  db = await MongoMemoryServer.create();
  await connectDb(db.getUri());
});
afterAll(async () => {
  await disconnectDb();
  await db?.stop();
});

it('keeps ordinary logging available on standalone MongoDB with replacement writes disabled', async () => {
  const session = await Session.create({
    date: '2026-12-19',
    planDayKey: 'D1',
    status: 'in_progress',
    prescription: hybridDays(hybridTraining, hybridTraining.start)[0],
  });
  const id = String(session._id);
  const detail = await request(app)
    .get('/api/v1/sessions/' + id)
    .set('Cookie', cookie)
    .expect(200);
  expect(detail.body.replacementAccess.enabled).toBe(false);
  const reply = await request(app)
    .post('/api/v1/sync')
    .set('Cookie', cookie)
    .send({
      operations: [
        {
          entity: 'replacement',
          action: 'upsert',
          id: 'x',
          clientId: id,
          updatedAt: new Date().toISOString(),
          payload: { index: 1, original: 'weighted-pull-up', target: 'db-pullover' },
        },
      ],
    })
    .expect(200);
  expect(reply.body.results[0].status).toBe('conflict');
  await request(app)
    .post(`/api/v1/sessions/${id}/sets`)
    .set('Cookie', cookie)
    .send({ clientId: 'standalone-pull', exercise: 'weighted-pull-up', setIndex: 1 })
    .expect(201);
});

it('protects both endpoints and rejects invalid or unconfirmed inventories', async () => {
  await request(app).get(path).expect(401);
  await request(app).put(path).send({ revision: 0, settings }).expect(401);
  for (const invalid of [
    { ...settings, active: 'Park' },
    { ...settings, Home: { ...profile, added: [0] } },
    { ...settings, Home: { ...profile, perHand: [-1] } },
    { ...settings, Home: { ...profile, total: ['5'] } },
    { ...settings, Home: { ...profile, total: [201] } },
    { ...settings, block: { bars: false } },
  ]) {
    await request(app)
      .put(path)
      .set('Cookie', cookie)
      .send({ revision: 0, settings: invalid })
      .expect(400);
  }
  await request(app)
    .get(path)
    .set('Cookie', cookie)
    .expect('Cache-Control', 'no-store')
    .expect(200, { revision: 0, settings: defaultEquipment });
});

it('accepts one concurrent first save, normalizes lists, detects stale revisions and syncs reset', async () => {
  const put = (revision: number, value: unknown) =>
    request(app).put(path).set('Cookie', cookie).send({ revision, settings: value });
  const results = await Promise.all([put(0, settings), put(0, settings)]);
  expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  const saved = await request(app).get(path).set('Cookie', cookie).expect(200);
  expect(saved.body).toEqual({
    revision: 1,
    settings: { ...settings, Home: { ...profile, perHand: [5, 5.6, 10] } },
  });
  const collection = mongoose.connection.db!.collection('equipment');
  expect(await collection.find().toArray()).toEqual([{ _id: 'profiles', ...saved.body }]);
  expect((await collection.indexes()).map((i) => i.key)).toEqual([{ _id: 1 }]);
  await put(1, defaultEquipment).expect(200, { revision: 2, settings: defaultEquipment });
  await put(1, settings).expect(409);
  expect(await Settings.countDocuments()).toBe(0);
});

it('keeps skips out of the display while withholding readiness for incomplete work', async () => {
  const exercise = 'incline-db-press';
  await Exercise.create({
    slug: exercise,
    name: 'Press',
    type: 'load',
    primaryMuscle: 'chest',
    increment: 1.25,
  });
  const session = await Session.create({
    date: '2026-12-10',
    planDayKey: 'D1',
    status: 'in_progress',
    prescription: { items: [{ exercise, sets: 2 }] },
  });
  const set = {
    exercise,
    sessionId: session._id,
    load: 10,
    reps: 15,
    rir: 2,
    updatedAt: new Date(),
  };
  const prior = async () => (await computeLastSetsByExercise(null, [exercise]))[exercise]!;
  await SetLog.create({ ...set, clientId: 'first', setIndex: 1 });
  expect((await prior()).completeForProgression).toBe(false);
  await Session.updateOne({ _id: session._id }, { status: 'completed', finishedAt: new Date() });
  expect((await prior()).completeForProgression).toBe(false);
  await SetLog.create({ ...set, clientId: 'second', setIndex: 2 });
  await SetLog.create({ ...set, clientId: 'light', setIndex: 3, isWarmup: true, rir: undefined });
  expect(await prior()).toMatchObject({ completeForProgression: true, increment: 1.25 });
  await SetLog.create({ ...set, clientId: 'skip', setIndex: 4, status: 'skipped' });
  expect((await prior()).completeForProgression).toBe(false);
  expect((await prior()).sets).toHaveLength(3);
  await SetLog.updateOne({ clientId: 'skip' }, { deletedAt: new Date() });
  expect((await prior()).completeForProgression).toBe(true);
  await Session.updateOne({ _id: session._id }, { exercises: [{ exercise, status: 'skipped' }] });
  expect((await prior()).completeForProgression).toBe(false);
});
