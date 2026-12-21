import { afterAll, beforeAll, expect, it } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { app } from '../app.js';
import { connectDb, disconnectDb } from '../db.js';
import { Session } from '../models/Session.js';
import { SetLog } from '../models/SetLog.js';
import { Settings } from '../models/Settings.js';
import { Exercise } from '../models/Exercise.js';

let server: MongoMemoryServer;
let token: string;
const path = '/api/v1/insights/activity';
const range = { scope: 'range', from: '2024-02-01', to: '2024-02-29' };
const get = (query: object) => request(app).get(path).set('Cookie', `token=${token}`).query(query);

beforeAll(async () => {
  process.env.JWT_SECRET = 'test-secret-key-32-characters-long!';
  token = jwt.sign({ sub: 'single-user' }, process.env.JWT_SECRET);
  server = await MongoMemoryServer.create();
  await connectDb(server.getUri());
});
afterAll(async () => {
  await disconnectDb();
  await server?.stop();
});

it('authenticates and rejects invalid ranges and cursors', async () => {
  await request(app).get(path).query(range).expect(401);
  for (const params of [
    { from: '2024-03-01' },
    { to: '2023-02-29' },
    { cursor: 'oops' },
    { scope: 'wrong' },
  ])
    await get({ ...range, ...params }).expect(400);
});

it('paginates by ID with private projections and distinguishes deleted, restored and skill work', async () => {
  const base = { date: '2024-02-29', planDayKey: 'D1', status: 'completed' as const };
  await Session.insertMany(Array.from({ length: 50 }, () => base));
  await Session.create({ ...base, date: '2024-03-01' });
  const workout = await Session.create({
    ...base,
    notes: 'private',
    prescription: {
      kind: 'training',
      items: [{ exercise: 'assisted-pistol-squat', perSide: true, notes: 'private' }],
    },
  });
  const set = {
    sessionId: workout._id,
    exercise: 'assisted-pistol-squat',
    assistance: 'rail',
    reps: 5,
    setIndex: 1,
    clientId: 'pistol',
    updatedAt: new Date(),
    skipNote: 'private',
  };
  await SetLog.create(
    set,
    { ...set, clientId: 'gone', deletedAt: new Date() },
    { ...set, clientId: 'row', exercise: 'row', rir: 2 },
  );
  await Exercise.create({
    name: 'Row',
    slug: 'row',
    primaryMuscle: 'lats',
    secondaryMuscles: [],
    type: 'load',
    increment: 1,
  });
  await Settings.create({ targets: { lats: { min: 1, max: 4 } } });
  const first = await get(range).expect(200);
  expect(first.headers['cache-control']).toContain('no-store');
  expect(first.text).not.toContain('private');
  expect(first.body.sessions).toHaveLength(50);
  expect(first.body.muscles).toMatchObject({ row: 'lats', 'straight-bar-dip': 'triceps' });
  expect(first.body.targets).toEqual({ lats: { min: 1, max: 4 } });
  expect(first.body.sessions[0].sets).toHaveLength(2);
  const last = await get({ ...range, cursor: first.body.nextCursor }).expect(200);
  expect(last.body.sessions).toHaveLength(1);
  expect(last.body.nextCursor).toBeNull();
  expect(first.text).not.toContain(last.body.sessions[0]._id);
  await Session.updateOne({ _id: workout._id }, { $set: { deletedAt: new Date() } });
  expect((await get(range)).body.nextCursor).toBeNull();
  await Session.updateOne({ _id: workout._id }, { $unset: { deletedAt: 1 } });
  const restored = await get({ scope: 'skills', to: range.to }).expect(200);
  expect(restored.body.sessions[0]).toMatchObject({
    prescription: { items: [{ exercise: 'assisted-pistol-squat', perSide: true }] },
    sets: [{ assistance: 'rail', reps: 5, clientId: 'pistol' }],
  });
});
