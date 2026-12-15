import { randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import * as identity from '../services/recordIdentity.js';
import { app } from '../app.js';
import { connectDb, disconnectDb } from '../db.js';
import { DailyLog } from '../models/DailyLog.js';
import { Session } from '../models/Session.js';
import { SetLog } from '../models/SetLog.js';
import type { SyncResult } from '../routes/sync.js';

const date = '2024-01-01';
const session = { date, planDayKey: 'D1' };
const set = { exercise: 'db-fly', setIndex: 1, reps: 8 };
let cookie: string;
let mongod: MongoMemoryServer;
let timestamp: string;

beforeAll(async () => {
  process.env.JWT_SECRET = randomBytes(32).toString('hex');
  cookie = 'token=' + jwt.sign({ sub: 'single-user' }, process.env.JWT_SECRET);
  mongod = await MongoMemoryServer.create();
  await connectDb(mongod.getUri());
  await Promise.all([Session.init(), SetLog.init(), DailyLog.init()]);
  timestamp = new Date(Date.now() + 60_000).toISOString();
});

afterEach(() => {
  vi.restoreAllMocks();
});
afterAll(async () => {
  await disconnectDb();
  await mongod?.stop();
});

function op(entity: string, clientId: string, payload: Record<string, unknown>, action = 'upsert') {
  return { id: 'op-' + clientId, entity, clientId, payload, action, updatedAt: timestamp };
}

function post(path: string, body: object, server = app) {
  return request(server)
    .post('/api/v1/' + path)
    .set('Cookie', cookie)
    .send(body);
}

async function sync(...operations: ReturnType<typeof op>[]): Promise<SyncResult[]> {
  const result = await post('sync', { operations }).expect(200);
  return result.body.results;
}

function ordered(
  entity: string,
  clientId: string,
  offset: number,
  payload: Record<string, unknown>,
  action = 'upsert',
) {
  return {
    ...op(entity, clientId, payload, action),
    id: clientId + '-' + offset,
    updatedAt: new Date(Date.parse(timestamp) + offset).toISOString(),
  };
}

it('persists newer set, notes and steps when the older batch arrives last', async () => {
  const parent = ordered('session', 'order-parent', 0, session);
  const child = ordered('set', 'order-child', 1, { ...set, sessionId: parent.clientId });
  await sync(parent, child);
  const saved = await Session.findOne({ clientId: parent.clientId }).orFail();
  const row = await SetLog.findOne({ clientId: child.clientId }).orFail();
  const edits = (n: number, reps: number, notes: string, steps: number) => [
    ordered('session', String(saved._id), n, { notes }),
    ordered('set', String(row._id), n, { sessionId: String(saved._id), reps }),
    ordered('daily', 'daily-' + date, n, { date, steps }),
  ];
  const older = edits(2, 9, 'older', 100);
  expect((await sync(...edits(3, 15, 'newer', 300))).map((r) => r.status)).toEqual([
    'applied',
    'applied',
    'applied',
  ]);
  expect((await sync(...older)).map((r) => r.status)).toEqual(['skipped', 'skipped', 'skipped']);
  expect((await SetLog.findById(row._id))?.reps).toBe(15);
  expect((await Session.findById(saved._id))?.notes).toBe('newer');
  expect((await DailyLog.findOne({ date }))?.steps).toBe(300);
});

it('keeps historical defaults, parent, append order and later edits across lost prefill responses', async () => {
  const create = ordered('session', 'prefill-parent', 0, {
    ...session,
    status: 'in_progress',
    startedAt: timestamp,
  });
  const children = [1, 2].map((i) =>
    ordered('set', 'prefill-' + i, i, {
      ...set,
      sessionId: create.clientId,
      setIndex: i,
      load: 0,
      rir: 2,
    }),
  );
  expect((await sync(create, ...children)).every((o) => o.status === 'applied')).toBe(true);
  const list = await request(app)
    .get('/api/v1/sessions?from=' + date + '&to=' + date)
    .set('Cookie', cookie)
    .expect(200);
  const matches = list.body.filter((s: { clientId: string }) => s.clientId === create.clientId);
  expect(matches).toEqual([
    expect.objectContaining({
      ...session,
      status: 'in_progress',
      startedAt: timestamp,
      _id: expect.any(String),
    }),
  ]);
  const sessionId = matches[0]._id;
  const original = await SetLog.find({ sessionId }).sort({ setIndex: 1 });
  const id = String(original[0]!._id);
  expect((await sync(ordered('set', id, 5, { sessionId, reps: 15 })))[0]?.status).toBe('applied');
  await sync(create, ...children);
  expect(await Session.countDocuments({ clientId: create.clientId })).toBe(1);
  const rows = await SetLog.find({ sessionId }).sort({ setIndex: 1 });
  expect(rows.map((s) => String(s._id))).toEqual(original.map((s) => String(s._id)));
  expect(rows.map((s) => [s.reps, s.order])).toEqual([
    [15, 0],
    [8, 1],
  ]);
});

it.each([true, false])(
  'handles reversed lifecycle delivery, latest restore = %s',
  async (restore) => {
    const id = 'life-' + restore;
    const create = ordered('session', id, 0, session);
    const children = ['active', 'removed'].map((key) =>
      ordered('set', id + key, 1, { ...set, sessionId: id }),
    );
    await sync(create, ...children);
    const remove = ordered('session', id, 3, {}, 'delete');
    const undo = ordered('session', id, 4, { deletedAt: null });
    await sync(ordered('set', id + 'removed', 2, {}, 'delete'), remove);
    const latest = restore ? undo : ordered('session', id, 5, {}, 'delete');
    expect((await sync(latest))[0]?.status).toBe('applied');
    expect((await sync(restore ? remove : undo))[0]?.status).toBe('skipped');
    const parent = await Session.findOne({ clientId: id }).orFail();
    const child = await SetLog.findOne({ clientId: id + 'active' }).orFail();
    expect(String(child.sessionId)).toBe(String(parent._id));
    expect(Boolean(parent.deletedAt)).toBe(!restore);
    expect(child.deletedAt).toEqual(parent.deletedAt);
    expect((await SetLog.findOne({ clientId: id + 'removed' }))?.deletedAt?.toISOString()).toBe(
      ordered('set', id, 2, {}).updatedAt,
    );
  },
);

it('isolates invalid edits without losing a valid independent operation', async () => {
  const valid = ordered('session', 'valid', 0, session);
  expect(
    (await sync(ordered('daily', 'daily-' + date, 10, { steps: 100001 }), valid)).map(
      (r) => r.status,
    ),
  ).toEqual(['conflict', 'applied']);
  expect(await Session.countDocuments({ clientId: 'valid' })).toBe(1);
  expect(await DailyLog.countDocuments({ steps: 100001 })).toBe(0);
});

it('writes explicit values even when they matched the initial read before an older writer committed', async () => {
  const key = 'repeat-value';
  const day = '2024-01-02';
  await sync(
    ordered('session', key, 0, { ...session, notes: 'latest' }),
    ordered('set', 'same-set', 1, { ...set, sessionId: key, reps: 15 }),
    ordered('daily', 'daily-' + day, 1, { date: day, steps: 300 }),
  );
  const earlier = new Date(Date.parse(timestamp) + 2);
  const saveSession = Session.collection.updateOne.bind(Session.collection);
  const saveSet = SetLog.collection.updateOne.bind(SetLog.collection);
  const saveDay = DailyLog.collection.updateOne.bind(DailyLog.collection);
  vi.spyOn(Session.collection, 'updateOne').mockImplementationOnce(async (...args) => {
    await saveSession({ clientId: key }, { $set: { notes: 'older', updatedAt: earlier } });
    return saveSession(...args);
  });
  vi.spyOn(SetLog.collection, 'updateOne').mockImplementationOnce(async (...args) => {
    await saveSet({ clientId: 'same-set' }, { $set: { reps: 9, updatedAt: earlier } });
    return saveSet(...args);
  });
  vi.spyOn(DailyLog.collection, 'updateOne').mockImplementationOnce(async (...args) => {
    await saveDay({ date: day }, { $set: { steps: 100, updatedAt: earlier } });
    return saveDay(...args);
  });
  const result = await sync(
    ordered('session', key, 3, { notes: 'latest' }),
    ordered('set', 'same-set', 3, { reps: 15 }),
    ordered('daily', 'daily-' + day, 3, { date: day, steps: 300 }),
  );
  expect(result.map((r) => r.status)).toEqual(['applied', 'applied', 'applied']);
  expect([
    (await Session.findOne({ clientId: key }))?.notes,
    (await SetLog.findOne({ clientId: 'same-set' }))?.reps,
    (await DailyLog.findOne({ date: day }))?.steps,
  ]).toEqual(['latest', 15, 300]);
});

function barrier() {
  let signal!: () => void;
  const reached = new Promise<void>((resolve) => {
    signal = resolve;
  });
  return { signal, reached };
}

it('serializes a restore that read the parent before an overlapping delete committed', async () => {
  const key = 'race-parent';
  await sync(
    ordered('session', key, 0, session),
    ordered('set', 'race-child', 1, { ...set, sessionId: key }),
  );
  const parent = await Session.findOne({ clientId: key }).orFail();
  const started = barrier(),
    read = barrier(),
    deleted = barrier();
  const save = Session.collection.updateOne.bind(Session.collection);
  // Hold the older write until the restore resolves the other ID alias.
  vi.spyOn(Session.collection, 'updateOne')
    .mockImplementationOnce(async (...args) => {
      started.signal();
      await read.reached;
      return save(...args);
    })
    .mockImplementationOnce(async (...args) => {
      await deleted.reached;
      return save(...args);
    });
  const remove = sync(ordered('session', key, 2, {}, 'delete')).finally(deleted.signal);
  await started.reached;
  const lookup = identity.resolveSession;
  vi.spyOn(identity, 'resolveSession').mockImplementationOnce(async (id) => {
    const result = await lookup(id);
    read.signal();
    return result;
  });
  const restore = sync(ordered('session', String(parent._id), 3, { deletedAt: null }));
  expect((await Promise.all([remove, restore])).flat().map((r) => r.status)).toEqual([
    'applied',
    'applied',
  ]);
  expect((await Session.findById(parent._id))?.deletedAt).toBeUndefined();
  expect((await SetLog.findOne({ clientId: 'race-child' }))?.deletedAt).toBeUndefined();
});

it('keeps a REST set undo newer than the acknowledged deletion on replay', async () => {
  const id = 'set-undo';
  await sync(
    ordered('session', id, 0, session),
    ordered('set', 'undo-child', 1, { ...set, sessionId: id }),
  );
  const child = await SetLog.findOne({ clientId: 'undo-child' }).orFail();
  const key = String(child._id);
  const remove = ordered('set', key, 2, {}, 'delete');
  expect(await sync(remove)).toMatchObject([{ status: 'applied' }]);
  await post('sets/' + key + '/restore', {}).expect(200);
  expect(await sync(remove)).toMatchObject([{ status: 'skipped' }]);
  expect((await SetLog.findById(key))?.deletedAt).toBeUndefined();
  const newer = ordered('set', key, 5, {}, 'delete');
  expect(await sync(newer)).toMatchObject([{ status: 'applied' }]);
  expect((await SetLog.findById(key))?.deletedAt?.toISOString()).toBe(newer.updatedAt);
});

it('invalidates rollback evidence across REST and sync without consuming unsupported confirmations', async () => {
  const date = '2024-03-22';
  const daily = (n: number, data: Record<string, unknown>) =>
    ordered('daily', 'daily-' + date, n, { date, ...data });
  const confirmation = { confirmedCalories: 2500, caloriesComplete: true };
  const original = await DailyLog.create({
    date,
    calories: 2500,
    ...confirmation,
    confirmationAt: new Date(),
    calorieRevision: 'legacy',
  });
  const put = (data: object) =>
    request(app)
      .put('/api/v1/daily/' + date)
      .set('Cookie', cookie)
      .send(data);
  await put(confirmation).expect(409);
  expect((await put({ steps: 123 }).expect(200)).body).toMatchObject({
    ...confirmation,
    calorieRevision: 'legacy',
  });
  const changed = (await put({ calories: 2400 }).expect(200)).body;
  expect(changed.calorieRevision).not.toBe('legacy');
  expect(
    (
      await sync(
        daily(1, { calories: 2500 }),
        daily(2, confirmation),
        daily(3, { ...confirmation, calories: 2000 }),
      )
    ).map((r) => r.status),
  ).toEqual(['applied', 'conflict', 'conflict']);
  const saved = await DailyLog.findById(original._id).lean();
  expect(saved).toMatchObject({ calories: 2500, steps: 123, calorieRevision: expect.any(String) });
  expect(saved?.calorieRevision).not.toBe(changed.calorieRevision);
  for (const field of ['caloriesComplete', 'confirmedCalories', 'confirmationAt'])
    expect(saved).not.toHaveProperty(field);
  expect(await sync(daily(4, { calories: null }))).toMatchObject([{ status: 'applied' }]);
  expect((await DailyLog.findById(original._id))?.calorieRevision).not.toBe(saved?.calorieRevision);
});
