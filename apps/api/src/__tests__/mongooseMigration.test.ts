import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { type Schema, Types } from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { app } from '../app.js';
import { connectDb, disconnectDb, mongoose } from '../db.js';
import { DailyLog, Exercise, PlanDay, Session, SetLog } from '../models/index.js';
import { initializePlan } from '../seed/seedPlan.js';
import { duplicateKey, resolveSession, resolveSet } from '../services/recordIdentity.js';

// Synthetic BSON captured with Mongoose 8.24.10 and mongod 7.0.24. Load it
// through the native collection so the new ODM cannot recast the input.
const fixture: Record<
  string,
  {
    collection: string;
    paths: Record<string, string>;
    indexes: unknown[];
    records: Record<string, unknown>[];
  }
> = JSON.parse(readFileSync(new URL('./mongoose8.json', import.meta.url), 'utf8'));
const { EJSON } = mongoose.mongo.BSON;
const id = (n: number) => new Types.ObjectId(String(n).padStart(24, '0'));
let server: MongoMemoryServer;
let cookie: string;

beforeAll(async () => {
  const secret = randomBytes(32).toString('hex');
  vi.stubEnv('JWT_SECRET', secret);
  cookie = 'token=' + jwt.sign({ sub: 'single-user' }, secret);
  server = await MongoMemoryServer.create();
  await connectDb(server.getUri());
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await disconnectDb();
  await server?.stop();
});

beforeEach(async () => {
  const db = mongoose.connection.db!;
  for (const { collection, records } of Object.values(fixture)) {
    const target = db.collection(collection);
    await target.deleteMany({});
    await target.insertMany(records.map((record) => EJSON.deserialize(record)));
  }
});

function paths(schema: Schema, prefix = '', result: Record<string, string> = {}) {
  schema.eachPath((name, type) => {
    result[prefix + name] =
      type.instance +
      (type.instance === 'Array' ? '<' + type.getEmbeddedSchemaType()!.instance + '>' : '');
    if (type.schema) paths(type.schema, prefix + name + '.', result);
  });
  return result;
}

it('keeps every collection, nested schema path and ordered index definition', async () => {
  expect(Object.keys(mongoose.models).sort()).toEqual(Object.keys(fixture).sort());
  for (const [name, model] of Object.entries(mongoose.models)) {
    const expected = fixture[name]!;
    expect(model.collection.name).toBe(expected.collection);
    const additions: Record<string, Record<string, string>> = {
      Settings: { nutrition: 'Mixed', block: 'Mixed', training: 'Mixed' },
      Session: {
        prescription: 'Mixed',
        replacements: 'Mixed',
        beforeSkip: 'Embedded',
        'beforeSkip.status': 'String',
        'beforeSkip.finishedAt': 'Date',
      },
      SetLog: { seconds: 'Number', assistance: 'String' },
      DailyLog: {
        weightRevision: 'String',
        calorieRevision: 'String',
        caloriesComplete: 'Boolean',
        confirmedCalories: 'Number',
        confirmationAt: 'Date',
      },
    };
    expect(paths(model.schema), name).toEqual({ ...expected.paths, ...additions[name] });
    for (const path of Object.keys(additions[name] ?? {})) {
      expect(model.schema.path(path).isRequired).toBeFalsy();
      expect(model.schema.path(path).options.default).toBeUndefined();
    }
    const indexes = await model.collection.indexes();
    // The server chooses the index format version. MongoDB ignores the
    // legacy background build flag and Mongoose 9 no longer sends it.
    const definitions = indexes
      .map(({ key, ...options }) => {
        delete options.v;
        delete options.background;
        return { ...options, key: Object.entries(key) };
      })
      .sort((a, b) => a.name!.localeCompare(b.name!, 'en'));
    expect(definitions, name).toEqual(expected.indexes);
  }
});

it('reads every v8 record with its BSON types, IDs, timestamps, defaults and optional fields', async () => {
  for (const [name, model] of Object.entries(mongoose.models)) {
    const expected = fixture[name]!.records;
    expect(EJSON.serialize(await model.find().sort({ _id: 1 }).lean()), name).toEqual(expected);
    const hydrated = await model.find().sort({ _id: 1 });
    expect(EJSON.serialize(hydrated.map((doc) => doc.toObject())), name).toEqual(expected);
  }
  expect((await resolveSession(String(id(3))))?.clientId).toBeUndefined();
  expect((await resolveSet('old-set'))?.sessionId).toEqual(id(3));
  expect(await DailyLog.findById(id(7))).toMatchObject({ weightKg: null });
  expect((await DailyLog.findById(id(7)).lean())?.note).toBeUndefined();
});

it('fills missing defaults without rewriting the v8 custom day or exercise', async () => {
  await Promise.all([initializePlan(), initializePlan()]);
  expect(await PlanDay.countDocuments()).toBe(7);
  expect(await Exercise.countDocuments({ slug: 'incline-db-press' })).toBe(1);
  expect(EJSON.serialize(await Exercise.findById(id(1)).lean())).toEqual(
    fixture.Exercise!.records[0],
  );
  expect(EJSON.serialize(await PlanDay.findById(id(2)).lean())).toEqual(
    fixture.PlanDay!.records[0],
  );
});

it('keeps v8 authenticated history and daily responses', async () => {
  const path = '/api/v1/sessions/' + id(3);
  await request(app).get(path).expect(401);
  const get = (url: string) => request(app).get(url).set('Cookie', cookie);
  expect((await get(path).expect(200)).body).toMatchSnapshot();
  expect((await get('/api/v1/daily').expect(200)).body).toMatchSnapshot();
  await get('/api/v1/sessions/' + id(4)).expect(404);
});

it('keeps duplicate-key metadata and refuses ambiguous legacy aliases', async () => {
  const original = await SetLog.findById(id(5)).orFail();
  const failure = await SetLog.create({ ...original.toObject(), _id: id(15) }).catch(
    (err: unknown) => err,
  );
  expect(duplicateKey(failure, 'clientId')).toBe(true);
  expect(duplicateKey(failure, 'sessionId')).toBe(false);
  await Session.create({ date: '2024-02-01', planDayKey: 'D1', clientId: String(id(3)) });
  await expect(resolveSession(String(id(3)))).rejects.toThrow('Ambiguous record identifier');
  expect((await Session.findById(id(3)))?.notes).toBe('legacy');
});

it('restores only the matching v8 children and rejects stale sync edits', async () => {
  const at = Date.parse('2024-02-02T00:00:00Z');
  const clock = vi.spyOn(Date, 'now').mockReturnValue(at);
  try {
    const operations = [
      {
        id: 'restore',
        clientId: 'archived-session',
        updatedAt: new Date(at),
        payload: { deletedAt: null, notes: 'restored' },
      },
      {
        id: 'stale',
        clientId: String(id(4)),
        updatedAt: new Date(at - 1000),
        payload: { notes: 'older' },
      },
    ].map((op) => ({ ...op, entity: 'session', action: 'upsert' }));
    const response = await request(app)
      .post('/api/v1/sync')
      .set('Cookie', cookie)
      .send({ operations })
      .expect(200);
    expect(response.body.results).toEqual([
      { id: 'restore', status: 'applied' },
      { id: 'stale', status: 'skipped' },
    ]);
    const restored = await Session.findById(id(4)).lean().orFail();
    expect(restored).toMatchObject({ notes: 'restored', updatedAt: new Date(at) });
    expect(restored.deletedAt).toBeUndefined();
    const child = await SetLog.findById(id(6)).lean().orFail();
    expect(child).toMatchObject({
      sessionId: id(4),
      clientId: 'archived-set',
      updatedAt: new Date(at),
    });
    expect(child.deletedAt).toBeUndefined();
    expect(EJSON.serialize(await SetLog.findById(id(5)).lean())).toEqual(
      fixture.SetLog!.records[0],
    );
  } finally {
    clock.mockRestore();
  }
});
