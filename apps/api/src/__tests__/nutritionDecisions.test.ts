import { randomBytes } from 'node:crypto';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { beforeAll, beforeEach, afterAll, afterEach, expect, it, vi } from 'vitest';
import {
  getWeekRange,
  shiftDateIST,
  defaultLeanBulk,
  type NutritionReview,
} from '@fitness-app/shared';
import { app } from '../app.js';
import { Session, SetLog } from '../models/index.js';
import { Measurement } from '../models/Measurement.js';
import { loadAdherence } from '../services/adherence.js';
import { executeCoachTool } from '../services/coachTools.js';
import { connectDb, disconnectDb, mongoose } from '../db.js';
import { DailyLog, Settings } from '../models/index.js';

let server: MongoMemoryReplSet;
let cookie: string;
const base = '/api/v1/nutrition/';
const settings = '/api/v1/settings/nutrition';
const config = {
  acceptedKcal: 2500,
  bounds: { minKcal: 1900, maxKcal: 3000 },
  strategy: defaultLeanBulk,
  macros: { proteinPerKg: 2, fatPerKg: 0.8 },
};
const change = { version: 1, revision: 0, enabled: true, confirmTarget: true, config };
const start = shiftDateIST(getWeekRange().weekStart, -21);
const get = (path: string) => request(app).get(path).set('Cookie', cookie);
const put = (path: string, data: object) => request(app).put(path).set('Cookie', cookie).send(data);
const review = async (): Promise<NutritionReview> =>
  (await get(base + 'recommendation').expect(200)).body;
const history = async () => (await get(base + 'decisions').expect(200)).body;
const post = (data: object) =>
  request(app)
    .post(base + 'decisions')
    .set('Cookie', cookie)
    .send(data);
async function choice() {
  const { result } = await review();
  expect(result.proposedKcal).toBe(2600);
  return {
    revision: result.evidence.snapshot.revision,
    proposedKcal: 2600,
    confirmed: true,
    outcome: 'accepted',
  };
}
beforeAll(async () => {
  const key = randomBytes(32).toString('hex');
  vi.stubEnv('JWT_SECRET', key);
  cookie = 'token=' + jwt.sign({ sub: 'single-user' }, key);
  server = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  await connectDb(server.getUri());
  await Promise.all([DailyLog.init(), Settings.init()]);
}, 30000);
beforeEach(async () => {
  await Settings.deleteMany({});
  await DailyLog.deleteMany({});
  await mongoose.connection.db!.collection('nutritiondecisions').deleteMany({});
  await put(settings, change).expect(200);
  await DailyLog.insertMany(
    Array.from({ length: 21 }, (_, i) => ({
      date: shiftDateIST(start, i),
      weightKg: 60,
      calories: 2500,
      caloriesComplete: true,
      confirmedCalories: 2500,
    })),
  );
});
afterEach(() => {
  vi.restoreAllMocks();
});
afterAll(async () => {
  await disconnectDb();
  await server?.stop();
  vi.unstubAllEnvs();
}, 30000);

it('commits one concurrent acceptance, returns its receipt on lost-response retry, and starts cooldown', async () => {
  const input = await choice();
  expect(await choice()).toEqual(input);
  await post({ ...input, confirmed: false }).expect(400);
  await post({ ...input, proposedKcal: 2700 }).expect(409);
  const replies = await Promise.all([post(input).expect(200), post(input).expect(200)]);
  const receipt = replies[0]!.body;
  expect(replies[1]!.body).toEqual(receipt);
  expect((await post(input).expect(200)).body).toEqual(receipt);
  expect(await history()).toEqual([receipt]);
  expect(receipt).toMatchObject({
    previousKcal: 2500,
    proposedKcal: 2600,
    outcome: 'accepted',
    algorithm: 'lean-bulk-v1',
    version: 1,
  });
  expect((await get(settings)).body).toMatchObject({
    revision: 2,
    config: { acceptedKcal: 2600 },
    lastAdjustmentAt: receipt.decidedAt,
  });
  expect((await review()).result.reason).toBe('cooldown');
  await post({ ...input, outcome: 'dismissed' }).expect(409);
  await put(settings, { ...change, revision: 1 }).expect(409);
  const record = await mongoose.connection.db!.collection('nutritiondecisions').findOne();
  expect(record?.days).toHaveLength(21);
  expect(record?.result.evidence.weeks).toHaveLength(3);
});

it('rolls back target and cooldown when history insertion fails and permits retry', async () => {
  const input = await choice();
  vi.spyOn(mongoose.mongo.Collection.prototype, 'insertOne').mockRejectedValueOnce(
    new Error('private details'),
  );
  const res = await post(input).expect(503);
  expect(res.text).not.toContain('private details');
  expect((await get(settings)).body).toEqual({
    version: 1,
    config,
    revision: 1,
    enabled: true,
    effectiveDate: expect.any(String),
  });
  expect(await history()).toEqual([]);
  await post(input).expect(200);
  expect(await history()).toHaveLength(1);
});

it('rejects stale evidence including A to B to A and stale goal revisions', async () => {
  const input = await choice();
  const day = '/api/v1/daily/' + start;
  await put(day, { weightKg: 61 }).expect(200);
  await post(input).expect(409);
  await put(day, { weightKg: 60 }).expect(200);
  await post(input).expect(409);
  const refreshed = await choice();
  expect(refreshed.revision).not.toBe(input.revision);
  await put(settings, { ...change, revision: 1, config: { ...config, acceptedKcal: 2450 } }).expect(
    200,
  );
  await post(refreshed).expect(409);
  expect(await history()).toEqual([
    expect.objectContaining({ outcome: 'manual', previousKcal: 2500, proposedKcal: 2450 }),
  ]);
});

it('dismisses once without moving the target and reopens on new evidence', async () => {
  const input = { ...(await choice()), outcome: 'dismissed' };
  await post(input).expect(200);
  await post(input).expect(200);
  expect((await review()).dismissed).toBe(true);
  expect((await get(settings)).body.config.acceptedKcal).toBe(2500);
  await post({ ...input, outcome: 'accepted' }).expect(409);
  expect(await history()).toHaveLength(1);
  await put('/api/v1/daily/' + start, { weightKg: 60.1 }).expect(200);
  expect((await review()).dismissed).toBe(false);
  await post({ ...(await choice()), outcome: 'dismissed' }).expect(200);
  await put('/api/v1/daily/' + start, { weightKg: 60 }).expect(200);
  expect((await review()).dismissed).toBe(true);
});

it('rolls back manual targets on insert failure and serializes competing saves', async () => {
  const edit = { ...change, revision: 1, config: { ...config, acceptedKcal: 2600 } };
  vi.spyOn(mongoose.mongo.Collection.prototype, 'insertOne').mockRejectedValueOnce(
    new Error('private'),
  );
  await put(settings, edit).expect(500);
  expect((await get(settings)).body.config.acceptedKcal).toBe(2500);
  expect(await history()).toEqual([]);
  const results = await Promise.all([put(settings, edit), put(settings, edit)]);
  expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  expect(await history()).toEqual([
    expect.objectContaining({
      outcome: 'manual',
      previousKcal: 2500,
      proposedKcal: 2600,
      previousSince: expect.any(String),
    }),
  ]);
  expect((await get(settings)).body).toMatchObject({ revision: 2, config: { acceptedKcal: 2600 } });
});

it('preserves an identical save and keeps manual history separate from accepted cooldown', async () => {
  const original = (await get(settings)).body;
  const input = await choice();
  expect((await put(settings, { ...change, revision: 1 }).expect(200)).body).toEqual(original);
  const accepted = (await post(input).expect(200)).body;
  const updated = { ...config, acceptedKcal: 2450, macros: { proteinPerKg: 1.8, fatPerKg: 1 } };
  const manual = (await put(settings, { ...change, revision: 2, config: updated }).expect(200))
    .body;
  expect(manual).toMatchObject({ revision: 3, config: updated, resetDate: original.effectiveDate });
  expect(manual.lastAdjustmentAt).toBeUndefined();
  await get(base + 'recommendation').expect(409);
  expect((await post(input).expect(200)).body).toEqual(accepted);
  expect((await get(settings)).body).toEqual(manual);
  expect(await history()).toEqual([
    expect.objectContaining({
      outcome: 'manual',
      previousKcal: 2600,
      previousProteinPerKg: 2,
      previousSince: original.effectiveDate,
      proposedKcal: 2450,
    }),
    accepted,
  ]);
  const record = await mongoose.connection.db!.collection('nutritiondecisions').findOne({
    outcome: 'manual',
  });
  expect(record?.goal).toMatchObject({
    config: { ...config, acceptedKcal: 2600 },
    lastAdjustmentAt: accepted.decidedAt,
  });
  expect(record?.nextGoal).toEqual(manual);
});

it('reports comparable sets, sparse context and authoritative evidence without granting coach writes', async () => {
  const earlier = shiftDateIST(start, 7),
    later = shiftDateIST(start, 14);
  const input = await choice();
  await DailyLog.updateOne({ date: later }, { $set: { sleepHours: 7, steps: 5000 } });
  await Measurement.create({ date: later, waist: 80 });
  for (const [i, date] of [earlier, later].entries()) {
    const session = await Session.create({ date, planDayKey: 'D1', status: 'completed' });
    for (const exercise of ['curl', 'press']) {
      await SetLog.create({
        sessionId: session._id,
        exercise,
        setIndex: 1,
        load: 10,
        loadUnit: exercise === 'press' && i ? 'total' : 'perHand',
        reps: 8 + i,
        updatedAt: new Date(),
        clientId: exercise + i,
      });
    }
  }
  const weeks = (await get(base + 'context').expect(200)).body;
  expect(weeks.at(-1)).toMatchObject({
    start: later,
    steps: { days: 1, mean: null },
    sleep: { days: 1, mean: null },
    measurements: [{ site: 'waist', cm: 80 }],
    strength: [{ exercise: 'curl', before: 8, after: 9 }],
  });
  expect(weeks.at(-2).measurements).toEqual([]);
  const tool = await executeCoachTool('get_adaptive_nutrition', { acceptedKcal: 9999 });
  expect(tool.result).toMatchObject({
    goal: { config: { acceptedKcal: 2500 } },
    proposedKcal: 2600,
    action: 'increase',
    context: expect.any(Array),
    weeks: expect.any(Array),
  });
  expect((await executeCoachTool('accept_nutrition', input)).error).toBeTruthy();
  expect(await history()).toEqual([]);
  expect(await choice()).toEqual(input);
});

it('holds outside bounds and never counts legacy calorie entries', async () => {
  await Settings.updateOne({}, { $set: { 'nutrition.config.bounds.maxKcal': 2550 } });
  const { result } = await review();
  expect(result.reason).toBe('outside_bounds');
  await post({
    revision: result.evidence.snapshot.revision,
    proposedKcal: 2600,
    outcome: 'accepted',
    confirmed: true,
  }).expect(409);
  await DailyLog.updateMany({}, { $unset: { caloriesComplete: 1, confirmedCalories: 1 } });
  expect((await review()).result.reason).toBe('insufficient_calories');
  expect(await history()).toEqual([]);
});

it('rejects an old proposal after synced calories change away and back and are reconfirmed', async () => {
  const stale = await choice();
  const write = async (n: number, fields: object) => {
    const res = await request(app)
      .post('/api/v1/sync')
      .set('Cookie', cookie)
      .send({
        operations: [
          {
            entity: 'daily',
            clientId: 'daily-' + start,
            id: 'day-' + n,
            action: 'upsert',
            updatedAt: new Date(Date.now() + n * 1000).toISOString(),
            payload: { date: start, ...fields },
          },
        ],
      })
      .expect(200);
    expect(res.body.results[0].status).toBe('applied');
  };
  await write(1, { calories: 2400 });
  await write(2, { calories: 2500 });
  const daily = await DailyLog.findOne({ date: start }).orFail();
  await write(3, {
    caloriesComplete: true,
    confirmedCalories: 2500,
    calorieRevision: daily.calorieRevision,
  });
  expect((await choice()).revision).not.toBe(stale.revision);
  await post(stale).expect(409);
  expect(await history()).toEqual([]);
});

it('retries the snapshot if a daily write wins during decision lookup', async () => {
  const stale = await choice();
  const original = Settings.collection.findOneAndUpdate.bind(Settings.collection);
  vi.spyOn(Settings.collection, 'findOneAndUpdate').mockImplementationOnce(async (...args) => {
    await put('/api/v1/daily/' + start, { weightKg: 61 }).expect(200);
    return original(...args);
  });
  await post(stale).expect(409);
  expect(await history()).toEqual([]);
  expect((await get(settings)).body.config.acceptedKcal).toBe(2500);
});

it('allows only one outcome when dismissal races acceptance', async () => {
  const accept = await choice();
  const responses = await Promise.all([post(accept), post({ ...accept, outcome: 'dismissed' })]);
  expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
  const ledger = await history();
  expect(ledger).toHaveLength(1);
  expect((await get(settings)).body.config.acceptedKcal).toBe(
    ledger[0].outcome === 'accepted' ? 2600 : 2500,
  );
});

it('schedules once, blocks stale bulk decisions, and preserves saved bulk after the cut', async () => {
  const path = '/api/v1/settings/block';
  const block = {
    start: '2026-12-21',
    bars: false,
    pike: false,
    diet: {
      kcal: 2000,
      protein: 100,
      fat: 50,
      meals: ['a', 'b', 'c', 'd', 'e', 'f'],
      notes: '',
      estimates: ['a', 'b', 'c'],
    },
  };
  const data = { action: 'activate', confirm: true, block };
  const stale = await choice();
  await request(app).get(path).expect(401);
  await put(path, data).expect(200);
  await put(path, data).expect(200);
  vi.useFakeTimers({ toFake: ['Date'] });
  try {
    vi.setSystemTime(new Date('2026-12-21T02:00:00Z'));
    await post(stale).expect(409);
    await put(settings, { ...change, revision: 1, enabled: false }).expect(409);
    await get(base + 'recommendation').expect(409);
    await Session.insertMany(
      [1, 2, 4, 5, 6].map((n) => ({
        date: shiftDateIST(block.start, n - 1),
        planDayKey: 'D' + n,
        clientId: 'training-' + n,
        status: n === 6 ? 'skipped' : 'completed',
        finishedAt: new Date(),
        prescription: { program: 'hybrid' },
      })),
    );
    expect((await loadAdherence(1, '2026-12-27')).adherence).toMatchObject({
      plannedSessions: 4,
      completedSessions: 4,
      unexcusedSkips: 0,
    });
    vi.setSystemTime(new Date('2027-01-18T02:00:00Z'));
    await get(base + 'recommendation').expect(409);
    await put(path, { action: 'maintenance', confirm: true, kcal: 2300 }).expect(200);
    expect((await get(settings)).body.config.acceptedKcal).toBe(2500);
    expect(await history()).toEqual([]);
  } finally {
    vi.useRealTimers();
  }
});
