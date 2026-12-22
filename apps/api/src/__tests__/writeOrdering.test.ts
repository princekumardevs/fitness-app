import { randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import * as identity from '../services/recordIdentity.js';
import { app } from '../app.js';
import { connectDb, disconnectDb } from '../db.js';
import { Settings } from '../models/Settings.js';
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

it('rejects offline confirmation after A to B to A even with an ahead device clock', async () => {
  const date = '2023-04-01';
  const daily = (n: number, payload: Record<string, unknown>) =>
    ordered('daily', 'daily-' + date, n, { date, ...payload });
  await DailyLog.create({ date, calories: 2300 });
  const offline = daily(100, { confirmedCalories: 2300, caloriesComplete: true });
  expect(await sync(daily(1, { calories: 2200 }), daily(2, { calories: 2300 }))).toMatchObject([
    { status: 'applied' },
    { status: 'applied' },
  ]);
  expect(await sync(offline)).toMatchObject([{ status: 'conflict' }]);
  const log = await DailyLog.findOne({ date }).orFail();
  expect(log.calories).toBe(2300);
  expect(log.caloriesComplete).toBeUndefined();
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

it('preserves omitted skip fields and clears explicit nulls on both sessions and sets', async () => {
  const key = 'skip-fields';
  const child = 'skip-fields-set';
  const skip = { skipReason: 'injury_pain', skipNote: 'rest', bodyArea: 'wrist', severity: 3 };
  await sync(
    ordered('session', key, 0, session),
    ordered('set', child, 1, { ...set, sessionId: key }),
    ordered('session', key, 2, skip),
    ordered('set', child, 3, skip),
  );
  const read = () =>
    Promise.all([
      Session.findOne({ clientId: key }).lean().orFail(),
      SetLog.findOne({ clientId: child }).lean().orFail(),
    ]);
  expect(await read()).toMatchObject([skip, skip]);
  const clear = { skipNote: null, severity: null };
  await sync(ordered('session', key, 4, clear), ordered('set', child, 5, clear));
  for (const row of await read()) {
    expect(row).toMatchObject({ skipReason: 'injury_pain', bodyArea: 'wrist' });
    expect(row.skipNote).toBeUndefined();
    expect(row.severity).toBeUndefined();
  }
});

it('releases the session lock after a rejected restore and continues with its child', async () => {
  const key = 'restore-after-conflict';
  const child = 'restored-child';
  await sync(
    ordered('session', key, 0, session),
    ordered('set', child, 1, { ...set, sessionId: key }),
    ordered('session', key, 2, {}, 'delete'),
  );
  const invalid = ordered('session', key, 3, { deletedAt: null, fatigue: 6 });
  const restore = ordered('session', key, 4, { deletedAt: null });
  const edit = ordered('set', child, 5, { sessionId: key, reps: 12 });
  expect(await sync(invalid, restore, edit)).toMatchObject([
    { id: invalid.id, status: 'conflict' },
    { id: restore.id, status: 'applied' },
    { id: edit.id, status: 'applied' },
  ]);
  const saved = await SetLog.findOne({ clientId: child }).orFail();
  expect(saved.deletedAt).toBeUndefined();
  expect(saved.reps).toBe(12);
});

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

it('keeps daily results ordered across invalid edits, stale deletes and delete replay', async () => {
  const date = '2023-03-19';
  const id = 'daily-' + date;
  const newer = ordered('daily', id, 2, { date, steps: 300 });
  const stale = ordered('daily', id, 1, {}, 'delete');
  const invalid = ordered('daily', id, 3, { date, steps: -1 });
  const remove = ordered('daily', id, 4, {}, 'delete');
  expect(await sync(newer, stale, invalid, remove)).toMatchObject([
    { id: newer.id, status: 'applied' },
    { id: stale.id, status: 'skipped' },
    { id: invalid.id, status: 'conflict' },
    { id: remove.id, status: 'applied' },
  ]);
  expect(await DailyLog.exists({ date })).toBeNull();
  expect(await sync(remove)).toEqual([{ id: remove.id, status: 'applied' }]);
});

it('binds confirmation to saved intake without replaying other fields or blocking concurrent edits', async () => {
  const date = '2023-03-20';
  const legacy = await DailyLog.create({ date, steps: 123, calories: 2400 });
  const daily = (n: number, payload: Record<string, unknown>) =>
    ordered('daily', 'daily-' + date, n, { date, ...payload });
  const confirm = (n: number, confirmedCalories = 2400, caloriesComplete = true) =>
    daily(n, { confirmedCalories, caloriesComplete });
  const read = () => DailyLog.findById(legacy._id).lean().orFail();
  expect((await read()).caloriesComplete).toBeUndefined();
  expect(await sync(confirm(1), confirm(2, 2400, false))).toMatchObject([
    { status: 'applied' },
    { status: 'applied' },
  ]);
  expect(await sync(confirm(1))).toMatchObject([{ status: 'conflict' }]);
  expect((await read()).caloriesComplete).toBe(false);
  expect(await sync(confirm(3), daily(4, { steps: 321 }))).toMatchObject([
    { status: 'applied' },
    { status: 'applied' },
  ]);
  expect(await read()).toMatchObject({
    caloriesComplete: true,
    confirmedCalories: 2400,
    steps: 321,
  });
  await Promise.all([sync(confirm(6)), sync(daily(5, { calories: 2300 }))]);
  expect(await read()).toMatchObject({ calories: 2300, steps: 321 });
  expect((await read()).caloriesComplete).toBeUndefined();
  expect(
    await sync(
      confirm(7),
      daily(8, { calories: 2400, caloriesComplete: true, confirmedCalories: 2400 }),
      daily(9, { caloriesComplete: true }),
    ),
  ).toMatchObject([{ status: 'conflict' }, { status: 'conflict' }, { status: 'conflict' }]);
  expect(
    await sync(
      {
        ...confirm(10, 2300),
        payload: { ...confirm(10, 2300).payload, calorieRevision: (await read()).calorieRevision },
      },
      daily(11, { calories: null }),
    ),
  ).toMatchObject([{ status: 'applied' }, { status: 'applied' }]);
  expect((await read()).calories).toBeNull();
  expect((await read()).confirmedCalories).toBeUndefined();
  await sync(daily(12, { calories: 0 }));
  await sync(
    daily(13, {
      caloriesComplete: true,
      confirmedCalories: 0,
      calorieRevision: (await read()).calorieRevision,
    }),
  );
  expect((await read()).caloriesComplete).toBe(true);
  await request(app)
    .put('/api/v1/daily/' + date)
    .set('Cookie', cookie)
    .send({ calories: 100 })
    .expect(200);
  expect((await read()).caloriesComplete).toBeUndefined();
  expect(await DailyLog.countDocuments({ date })).toBe(1);
});

it('requires confirmed valid goals and serializes concurrent opt-in and edits', async () => {
  const path = '/api/v1/settings/nutrition';
  const get = async () => (await request(app).get(path).set('Cookie', cookie).expect(200)).body;
  const put = (body: object) => request(app).put(path).set('Cookie', cookie).send(body);
  const config = {
    acceptedKcal: 2500,
    bounds: { minKcal: 2000, maxKcal: 3000 },
    strategy: { kind: 'lean_bulk', targetPct: 0.25, minPct: 0.15, maxPct: 0.4 },
    macros: { proteinPerKg: 2, fatPerKg: 0.8 },
  };
  const change = { version: 1, revision: 0, enabled: true, config, confirmTarget: true };
  expect(await get()).toMatchObject({ enabled: false, config: null, revision: 0 });
  for (const patch of [
    { acceptedKcal: 3001 },
    { acceptedKcal: 2000.1 },
    { macros: { proteinPerKg: 0, fatPerKg: 1 } },
    { strategy: { ...config.strategy, targetPct: 0.6 } },
    { bounds: { minKcal: 2500, maxKcal: 2500 } },
  ]) {
    await put({ ...change, config: { ...config, ...patch } }).expect(400);
  }
  await put({ ...change, confirmTarget: false }).expect(400);
  await put({ ...change, version: 2 }).expect(400);
  expect(await Settings.countDocuments()).toBe(0);
  const results = await Promise.all([put(change), put(change)]);
  expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  expect(await Settings.countDocuments()).toBe(1);
  const settings = await Settings.findOne().lean().orFail();
  expect(await get()).toEqual({
    version: 1,
    enabled: true,
    revision: 1,
    config,
    effectiveDate: expect.any(String),
  });
  await put({ ...change, revision: 1, config: { ...config, acceptedKcal: 2600 } }).expect(503);
  await put({
    ...change,
    revision: 1,
    config: { ...config, macros: { ...config.macros, proteinPerKg: 1.9 } },
  }).expect(200);
  expect(await get()).toMatchObject({
    revision: 2,
    resetDate: expect.any(String),
    config: { acceptedKcal: 2500, macros: { proteinPerKg: 1.9 } },
  });
  await put({ ...change, revision: 1 }).expect(409);
  await put({ ...change, revision: 2, enabled: false }).expect(200);
  expect((await get()).enabled).toBe(false);
  expect((await Settings.findById(settings._id).lean().orFail()).targets).toEqual(settings.targets);
});

it('fails closed for decisions on standalone MongoDB', async () => {
  await request(app).get('/api/v1/nutrition/recommendation').set('Cookie', cookie).expect(503);
  await post('nutrition/decisions', {
    outcome: 'accepted',
    confirmed: true,
    revision: 'a'.repeat(64),
    proposedKcal: 2600,
  }).expect(503);
});
