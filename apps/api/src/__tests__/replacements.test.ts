import { beforeAll, afterAll, it, expect } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { hybridDays, hybridTraining, performedPlan } from '@fitness-app/shared';
import { app } from '../app.js';
import { connectDb, disconnectDb } from '../db.js';
import { Session } from '../models/Session.js';
import { SetLog } from '../models/SetLog.js';

let db: MongoMemoryReplSet;
let cookie: string;
const prescription = hybridDays(hybridTraining, hybridTraining.start)[0]!;
const original = 'weighted-pull-up',
  target = 'db-pullover';
const swap = { index: 1, original, target };
const undo = { index: 1, original, target: original, mapping: '1:swap' };
beforeAll(async () => {
  process.env['JWT_SECRET'] = 'only-for-the-synthetic-replacement-tests';
  cookie = 'token=' + jwt.sign({ sub: 'single-user' }, process.env['JWT_SECRET']);
  db = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  await connectDb(db.getUri());
  await SetLog.init();
});
afterAll(async () => {
  await disconnectDb();
  await db?.stop();
});
async function start() {
  const s = await Session.create({
    date: '2026-12-19',
    planDayKey: 'D1',
    status: 'in_progress',
    prescription,
  });
  return String(s._id);
}
async function sync(
  clientId: string,
  id: string,
  payload: object,
  entity = 'replacement',
  action = 'upsert',
) {
  const result = await request(app)
    .post('/api/v1/sync')
    .set('Cookie', cookie)
    .send({
      operations: [{ entity, action, clientId, id, payload, updatedAt: new Date().toISOString() }],
    })
    .expect(200);
  return result.body.results[0].status;
}
const detail = async (id: string) =>
  (
    await request(app)
      .get('/api/v1/sessions/' + id)
      .set('Cookie', cookie)
      .expect(200)
  ).body;

it('persists canonical snapshots, replays exactly once and fences older clients across undo', async () => {
  const id = await start();
  expect((await detail(id)).replacementAccess).toEqual({ enabled: true, locked: [] });
  expect(await sync(id, 'forged', { ...swap, target: 'hammer-curl' })).toBe('conflict');
  expect(await sync(id, 'swap', swap)).toBe('applied');
  expect(await sync(id, 'swap', swap)).toBe('applied');
  expect(await sync(id, 'swap', { ...swap, index: 2 })).toBe('conflict');
  expect(await sync(id, 'different', swap)).toBe('conflict');
  const current = await detail(id);
  expect(current.prescription).toEqual(prescription);
  expect(performedPlan(current)?.items[1]).toMatchObject({
    exercise: target,
    repMin: 12,
    repMax: 20,
    restSec: 180,
  });
  expect(
    await sync(
      id,
      'finish',
      { status: 'completed', finishedAt: new Date().toISOString() },
      'session',
    ),
  ).toBe('conflict');
  await request(app)
    .patch(`/api/v1/sessions/${id}/exercises/${original}`)
    .set('Cookie', cookie)
    .send({ status: 'skipped' })
    .expect(409);
  await request(app)
    .post(`/api/v1/sessions/${id}/sets`)
    .set('Cookie', cookie)
    .send({ clientId: 'old', exercise: original, setIndex: 1 })
    .expect(400);
  expect(await sync(id, 'undo', undo)).toBe('applied');
  expect(await sync(id, 'swap', swap)).toBe('applied');
  expect(
    await sync(
      'stale',
      'set',
      { sessionId: id, exercise: target, setIndex: 1, mapping: '1:swap' },
      'set',
    ),
  ).toBe('conflict');
  expect(performedPlan(await detail(id))).toEqual(prescription);
  expect((await detail(id)).replacements.revision).toBe(2);
});
it('guards warm-ups, tombstones, History edits, Finish, delete and restore', async () => {
  const id = await start();
  expect(await sync(id, 'swap', swap)).toBe('applied');
  const mapping = '1:swap';
  const row = {
    sessionId: id,
    exercise: target,
    setIndex: 1,
    loadUnit: 'total',
    load: 5,
    reps: 8,
    isWarmup: true,
    mapping,
  };
  expect(await sync('warm', 'log', row, 'set')).toBe('applied');
  expect(await sync(id, 'undo', undo)).toBe('conflict');
  expect(await sync('warm', 'delete', { sessionId: id, mapping }, 'set', 'delete')).toBe('applied');
  expect((await detail(id)).replacementAccess.locked).toEqual([target]);
  expect(await sync(id, 'undo', undo)).toBe('conflict');
  expect(await sync('work', 'log2', { ...row, isWarmup: false, setIndex: 2 }, 'set')).toBe(
    'applied',
  );
  expect(
    await sync(
      id,
      'finish',
      { status: 'completed', finishedAt: new Date().toISOString(), mapping },
      'session',
    ),
  ).toBe('applied');
  const setId = (await detail(id)).sets[0]._id;
  await request(app)
    .patch(`/api/v1/sets/${setId}`)
    .set('Cookie', cookie)
    .send({ exercise: original, mapping })
    .expect(409);
  expect(await sync('work', 'edit', { sessionId: id, reps: 15, mapping }, 'set')).toBe('applied');
  expect(await sync(id, 'delete', {}, 'session', 'delete')).toBe('applied');
  expect(await sync(id, 'restore', { deletedAt: null }, 'session')).toBe('applied');
  expect(await detail(id)).toMatchObject({
    status: 'completed',
    replacements: { revision: 1 },
    sets: [{ _id: setId, exercise: target, reps: 15 }],
  });
  await request(app).delete(`/api/v1/sessions/${id}`).set('Cookie', cookie).expect(200);
  await request(app).post(`/api/v1/sessions/${id}/restore`).set('Cookie', cookie).expect(200);
  expect((await detail(id)).sets.map((s: { _id: string }) => s._id)).toEqual([setId]);
});
it('serializes competing swaps and first sets against the same parent', async () => {
  const id = await start();
  const results = await Promise.all([
    sync(id, 'a', swap),
    sync(id, 'b', swap),
    sync('race', 'set-race', { sessionId: id, setIndex: 1, exercise: original }, 'set'),
  ]);
  expect(results.sort()).toEqual(['applied', 'conflict', 'conflict']);
  const s = await detail(id);
  expect(s.sets.length).toBe(s.replacements ? 0 : 1);
});
it('locks either identity after a skip or an extra set', async () => {
  const id = await start();
  await request(app)
    .patch(`/api/v1/sessions/${id}/exercises/${original}`)
    .set('Cookie', cookie)
    .send({ status: 'skipped', skipReason: 'injury_pain' })
    .expect(200);
  expect(await sync(id, 'pain', swap)).toBe('conflict');
  const other = await start();
  await request(app)
    .post(`/api/v1/sessions/${other}/sets`)
    .set('Cookie', cookie)
    .send({ clientId: 'extra', exercise: target, setIndex: 1 })
    .expect(201);
  expect(await sync(other, 'duplicate', swap)).toBe('conflict');
});
