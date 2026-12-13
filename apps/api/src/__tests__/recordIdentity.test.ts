import { randomBytes } from 'node:crypto';
import express from 'express';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { Types } from 'mongoose';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { app } from '../app.js';
import { connectDb, disconnectDb } from '../db.js';
import { DailyLog } from '../models/DailyLog.js';
import { Measurement } from '../models/Measurement.js';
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
  await Promise.all([Session.init(), SetLog.init(), DailyLog.init(), Measurement.init()]);
  timestamp = new Date(Date.now() + 60_000).toISOString();
});

afterAll(async () => {
  await disconnectDb();
  await mongod?.stop();
});

afterEach(() => {
  vi.restoreAllMocks();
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

// Release all HTTP requests together, after they have reached the test server.
function simultaneous(count: number) {
  const server = express();
  let release!: () => void;
  const ready = new Promise<void>((resolve) => {
    release = resolve;
  });
  server.use(async (_req, _res, next) => {
    if (--count === 0) release();
    await ready;
    next();
  });
  server.use(app);
  return server;
}

describe('record identity and replay', () => {
  it('returns the persisted session on REST retry after a lost response', async () => {
    const body = { ...session, clientId: 'rest-retry' };
    await post('sessions', body).expect(201);
    const saved = await Session.findOne({ clientId: body.clientId }).lean();
    const replay = await post('sessions', body).expect(200);
    expect(replay.body._id).toBe(String(saved!._id));
    expect(await Session.find({ clientId: body.clientId }).lean()).toEqual([saved]);
  });

  it.each(['REST', 'sync', 'mixed'])('concurrent %s session creates converge', async (route) => {
    const server = simultaneous(6);
    const clientId = 'create-' + route;
    const results = await Promise.all(
      Array.from({ length: 6 }, (_, index) =>
        route === 'REST' || (route === 'mixed' && index % 2)
          ? post('sessions', { ...session, clientId }, server)
          : post('sync', { operations: [op('session', clientId, session)] }, server),
      ),
    );
    const rows = await Session.find({ clientId });
    expect(rows).toHaveLength(1);
    for (const result of results) {
      expect([200, 201]).toContain(result.status);
      if (result.body.results) expect(result.body.results[0].status).toBe('applied');
      else expect(result.body._id).toBe(String(rows[0]!._id));
    }
  });

  it.each(['REST', 'sync'])(
    'concurrent %s set creates and a retry keep one child',
    async (route) => {
      const parent = await Session.create(session);
      const sessionId = String(parent._id);
      const clientId = 'set-create-' + route;
      const server = simultaneous(6);
      const send = (target: typeof app) =>
        route === 'REST'
          ? post(
              'sessions/' + sessionId + '/sets',
              { ...set, clientId, updatedAt: timestamp },
              target,
            )
          : post('sync', { operations: [op('set', clientId, { ...set, sessionId })] }, target);
      const responses = await Promise.all(Array.from({ length: 6 }, () => send(server)));
      responses.push(await send(app));
      const rows = await SetLog.find({ clientId });
      expect(rows).toHaveLength(1);
      expect(String(rows[0]!.sessionId)).toBe(sessionId);
      for (const res of responses) {
        expect([200, 201]).toContain(res.status);
        if (route === 'sync') expect(res.body.results[0].status).toBe('applied');
        else expect(res.body._id).toBe(String(rows[0]!._id));
      }
    },
  );

  it.each([true, false])('targets the REST session by _id, with client ID = %s', async (hasId) => {
    const body = hasId ? { ...session, clientId: 'history' } : session;
    const created = await post('sessions', body).expect(201);
    const id = created.body._id;
    const before = await Session.countDocuments();
    const update = op('session', id, { ...session, notes: 'edited' });
    await sync(update);
    expect(await sync(update)).toMatchObject([{ status: 'applied' }]);
    expect(await Session.countDocuments()).toBe(before);
    const saved = await Session.findById(id);
    expect(saved?.notes).toBe('edited');
    expect(saved?.clientId).toBe(hasId ? 'history' : undefined);
  });

  it('edits a persisted set by _id without resending its parent or changing siblings', async () => {
    const parent = await Session.create(session);
    const path = 'sessions/' + parent._id + '/sets';
    const first = await post(path, { ...set, clientId: 'one' }).expect(201);
    const second = await post(path, { ...set, clientId: 'two' }).expect(201);
    const update = op('set', first.body._id, { reps: 12 });
    expect(await sync(update)).toMatchObject([{ status: 'applied' }]);
    expect(await SetLog.findById(first.body._id)).toMatchObject({
      reps: 12,
      clientId: 'one',
      sessionId: parent._id,
    });
    expect((await SetLog.findById(second.body._id))?.reps).toBe(8);
  });

  it('can edit a legacy set with no client ID without backfilling it', async () => {
    const parent = await Session.create(session);
    const legacy = await SetLog.collection.insertOne({
      ...set,
      sessionId: parent._id,
      updatedAt: new Date(date),
    });
    expect(await sync(op('set', String(legacy.insertedId), { reps: 9 }))).toMatchObject([
      { status: 'applied' },
    ]);
    const saved = await SetLog.findById(legacy.insertedId).lean();
    expect(saved?.reps).toBe(9);
    expect(saved?.clientId).toBeUndefined();
  });

  it('resolves a queued parent client ID on initial sync and replay', async () => {
    const create = op('session', 'local-session', session);
    const child = op('set', 'local-child', { ...set, sessionId: 'local-session' });
    for (let i = 0; i < 2; i++) {
      expect(await sync(create, child)).toMatchObject([
        { status: 'applied' },
        { status: 'applied' },
      ]);
    }
    const parent = await Session.findOne({ clientId: create.clientId });
    const sets = await SetLog.find({ clientId: child.clientId });
    expect(sets).toHaveLength(1);
    expect(sets[0]?.sessionId).toEqual(parent?._id);
  });

  it.each(['session', 'set'])(
    'deletes a %s by persisted ID exactly where intended',
    async (entity) => {
      const parent = await Session.create({ ...session, clientId: 'delete-parent-' + entity });
      const child = await SetLog.create({
        ...set,
        sessionId: parent._id,
        updatedAt: new Date(date),
        clientId: 'delete-child-' + entity,
      });
      const unrelated = await Session.create(session);
      const deletion = op(
        entity,
        String(entity === 'session' ? parent._id : child._id),
        {},
        'delete',
      );
      await sync(deletion);
      expect((await SetLog.findById(child._id))?.deletedAt).toEqual(new Date(timestamp));
      expect((await Session.findById(unrelated._id))?.deletedAt).toBeUndefined();
      const saved = await Session.findById(parent._id);
      if (entity === 'session') expect(saved?.deletedAt).toEqual(new Date(timestamp));
      else expect(saved?.deletedAt).toBeUndefined();
    },
  );

  it('restores only children deleted with the addressed session', async () => {
    const deletedAt = new Date(Date.now() - 3600000);
    const parent = await Session.create({ ...session, deletedAt });
    const child = { ...set, sessionId: parent._id, updatedAt: deletedAt };
    const linked = await SetLog.create({ ...child, clientId: 'restore-with-parent', deletedAt });
    const other = await SetLog.create({
      ...child,
      clientId: 'keep-deleted',
      deletedAt: new Date(date),
    });
    const restore = op('session', String(parent._id), { deletedAt: null });
    expect(await sync(restore)).toMatchObject([{ status: 'applied' }]);
    expect((await Session.findById(parent._id))?.deletedAt).toBeUndefined();
    expect((await SetLog.findById(linked._id))?.deletedAt).toBeUndefined();
    expect((await SetLog.findById(other._id))?.deletedAt).toEqual(new Date(date));
  });

  it('does not bypass retention on a queued restore', async () => {
    const parent = await Session.create({
      ...session,
      clientId: 'expired',
      deletedAt: new Date(date),
    });
    expect(await sync(op('session', 'expired', { deletedAt: null }))).toMatchObject([
      { status: 'conflict' },
    ]);
    expect((await Session.findById(parent._id))?.deletedAt).toEqual(new Date(date));
  });

  it('rejects a duplicate client ID for edits, deletes, children and REST replay', async () => {
    const clientId = 'ambiguous';
    await Session.create([
      { ...session, clientId },
      { ...session, clientId },
    ]);
    const before = await Session.find({ clientId }).lean();
    const results = await sync(
      op('session', clientId, { notes: 'wrong' }),
      { ...op('session', clientId, {}, 'delete'), id: 'delete-duplicate' },
      op('set', 'bad-child', { ...set, sessionId: clientId }),
    );
    expect(results.map((r) => r.status)).toEqual(['conflict', 'conflict', 'conflict']);
    expect(await Session.find({ clientId }).lean()).toEqual(before);
    expect(await SetLog.countDocuments({ clientId: 'bad-child' })).toBe(0);
    await post('sessions', { ...session, clientId }).expect(400);
  });

  it('refuses a value identifying one document by _id and another by clientId', async () => {
    const first = await Session.create(session);
    const id = String(first._id);
    const second = await Session.create({ ...session, clientId: id });
    expect(await sync(op('session', id, {}, 'delete'))).toMatchObject([{ status: 'conflict' }]);
    expect(
      await Session.countDocuments({
        _id: { $in: [first._id, second._id] },
        deletedAt: { $exists: true },
      }),
    ).toBe(0);
  });

  it('rejects missing Mongo IDs and blank identifiers without phantom inserts', async () => {
    const missing = new Types.ObjectId().toString();
    const count = await Session.countDocuments();
    const results = await sync(
      op('session', missing, session),
      op('session', ' ', session),
      op('set', 'orphan', { ...set, sessionId: missing }),
    );
    expect(results.map((r) => r.status)).toEqual(['conflict', 'conflict', 'conflict']);
    expect(await Session.countDocuments()).toBe(count);
    expect(await SetLog.countDocuments({ clientId: 'orphan' })).toBe(0);
    await post('sessions/' + missing + '/sets', { ...set, clientId: 'rest-orphan' }).expect(400);
  });

  it.each(['REST', 'sync'])('rejects reparenting through %s', async (route) => {
    const first = await Session.create(session);
    const other = await Session.create(session);
    const clientId = 'bound-' + route;
    const child = await SetLog.create({
      ...set,
      sessionId: first._id,
      clientId,
      updatedAt: new Date(date),
    });
    if (route === 'REST') {
      await post('sessions/' + other._id + '/sets', { ...set, clientId }).expect(400);
    } else {
      expect(
        await sync(op('set', clientId, { ...set, sessionId: String(other._id) })),
      ).toMatchObject([{ status: 'conflict' }]);
    }
    expect((await SetLog.findById(child._id))?.sessionId).toEqual(first._id);
  });

  it('does not reorder sets belonging to another session', async () => {
    const first = await Session.create(session);
    const other = await Session.create(session);
    const child = await SetLog.create({
      ...set,
      sessionId: first._id,
      clientId: 'ordered',
      order: 7,
      updatedAt: new Date(date),
    });
    await request(app)
      .patch('/api/v1/sessions/' + other._id + '/reorder')
      .set('Cookie', cookie)
      .send({ exercise: set.exercise, order: [String(child._id)] });
    expect((await SetLog.findById(child._id))?.order).toBe(7);
  });

  it('rejects duplicate operation IDs within a batch and still processes independent records', async () => {
    const a = op('session', 'duplicate-op', session);
    const b = { ...a, payload: { ...session, notes: 'different' } };
    expect((await sync(a, b, op('session', 'independent', session))).map((r) => r.status)).toEqual([
      'conflict',
      'conflict',
      'applied',
    ]);
    expect(await Session.countDocuments({ clientId: a.clientId })).toBe(0);
  });

  it('preserves equal-time updates and skips older writes across requests, even with a reused operation ID', async () => {
    const a = op('session', 'tie', { ...session, notes: 'original' });
    await sync(a);
    expect(await sync({ ...a, payload: { notes: 'last' } })).toMatchObject([{ status: 'applied' }]);
    expect(await sync({ ...a, updatedAt: new Date(date).toISOString() })).toMatchObject([
      { status: 'skipped' },
    ]);
    expect((await Session.findOne({ clientId: 'tie' }))?.notes).toBe('last');
  });

  it('rechecks last-write-wins if a second writer wins between lookup and update', async () => {
    const parent = await Session.create({ ...session, clientId: 'lost-update' });
    const newer = new Date(Date.parse(timestamp) + 1000);
    const write = Session.collection.updateOne.bind(Session.collection);
    vi.spyOn(Session.collection, 'updateOne').mockImplementationOnce(async (...args) => {
      await write({ _id: parent._id }, { $set: { notes: 'newer', updatedAt: newer } });
      return write(...args);
    });
    expect(await sync(op('session', 'lost-update', { notes: 'older' }))).toMatchObject([
      { status: 'skipped' },
    ]);
    expect((await Session.findById(parent._id))?.notes).toBe('newer');
  });

  it('re-reads the actual winner on a duplicate-key race and checks the parent', async () => {
    const parent = await Session.create(session);
    const other = await Session.create(session);
    const clientId = 'other-winner';
    vi.spyOn(SetLog.collection, 'updateOne').mockImplementationOnce(async () => {
      const body = { ...set, sessionId: other._id, clientId, updatedAt: new Date(date) };
      await SetLog.create(body);
      // Force a real E11000 from the existing unique index.
      await SetLog.create({ ...body, sessionId: parent._id });
      throw new Error('Expected duplicate client ID');
    });
    const result = await sync(op('set', clientId, { ...set, sessionId: String(parent._id) }));
    expect(result).toMatchObject([
      { status: 'conflict', error: 'Set identity or parent mismatch' },
    ]);
    expect((await SetLog.findOne({ clientId }))?.sessionId).toEqual(other._id);
  });

  it('does not overwrite an existing REST set on delayed replay of its original creation', async () => {
    const parent = await Session.create(session);
    const path = 'sessions/' + parent._id + '/sets';
    const original = {
      ...set,
      clientId: 'delayed-create',
      updatedAt: new Date(date).toISOString(),
    };
    await post(path, original).expect(201);
    await post(path, { ...original, reps: 20, updatedAt: timestamp }).expect(200);
    const replay = await post(path, original).expect(200);
    expect(replay.body.reps).toBe(20);
  });

  it('preserves a date-keyed daily log on stale delete or mismatched identity', async () => {
    const a = op('daily', 'daily-' + date, { date, steps: 111 });
    await sync(a);
    const stale = { ...a, action: 'delete', updatedAt: new Date(date).toISOString() };
    const wrong = op('daily', 'daily-2024-01-02', { date, steps: 222 });
    expect((await sync(stale, wrong)).map((r) => r.status)).toEqual(['skipped', 'conflict']);
    expect((await DailyLog.findOne({ date }))?.steps).toBe(111);
  });

  it('concurrent date-keyed creates and REST measurement retries keep one document', async () => {
    const day = '2024-02-02';
    const server = simultaneous(5);
    const a = op('daily', 'daily-' + day, { date: day, steps: 444 });
    const responses = await Promise.all(
      Array.from({ length: 5 }, () => post('sync', { operations: [a] }, server)),
    );
    expect(responses.map((res) => res.body.results[0].status)).toEqual(Array(5).fill('applied'));
    expect(await DailyLog.countDocuments({ date: day })).toBe(1);
    for (let i = 0; i < 2; i++)
      await request(app)
        .put('/api/v1/measurements/' + day)
        .set('Cookie', cookie)
        .send({ waist: 80 })
        .expect(200);
    expect(await Measurement.countDocuments({ date: day })).toBe(1);
  });
});
