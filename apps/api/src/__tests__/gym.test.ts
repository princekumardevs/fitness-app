import jwt from 'jsonwebtoken';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import {
  defaultEquipment,
  gymDays,
  gymExercises,
  gymStart,
  hybridDays,
  hybridTraining,
  type IPlanDay,
  performedPlan,
  scheduledDays,
} from '@fitness-app/shared';
import { app } from '../app.js';
import { connectDb, disconnectDb, mongoose } from '../db.js';
import { Exercise, PlanDay, Session, SetLog, Settings } from '../models/index.js';
import { initializePlan } from '../seed/seedPlan.js';
import { loadAdherence } from '../services/adherence.js';
import { get_plan, get_volume, get_effort_balance } from '../services/coachTools.js';
import { coachReview } from '../services/coachReview.js';
import { loadLifeosSummary } from '../services/lifeosSummary.js';

const auth = 'synthetic-training-tests';
const cookie = 'token=' + jwt.sign({ sub: 'single-user' }, auth);
const path = '/api/v1/settings/training';
const equipment = '/api/v1/settings/equipment';
const get = (url: string) => request(app).get(url).set('Cookie', cookie);
const put = (url: string, data: object) => request(app).put(url).set('Cookie', cookie).send(data);
const choose = (program = 'gym', revision = 0) => put(path, { program, confirm: true, revision });
const post = (url: string, data: object) =>
  request(app)
    .post('/api/v1/' + url)
    .set('Cookie', cookie)
    .send(data);
let db: MongoMemoryReplSet;
beforeAll(async () => {
  db = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  await connectDb(db.getUri());
  await SetLog.init();
});
beforeEach(async () => {
  vi.stubEnv('JWT_SECRET', auth);
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-02T08:00:00Z') });
  for (const model of [Session, SetLog, Settings, PlanDay, Exercise])
    await model.collection.deleteMany({});
  await mongoose.connection.db!.collection('equipment').deleteMany({});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});
afterAll(async () => {
  await disconnectDb();
  await db?.stop();
});
function today(date: string) {
  vi.setSystemTime(new Date(date + 'T06:30:00.000Z'));
}

it('requires authenticated confirmation, preserves earlier dates, custom data and open sessions through switches', async () => {
  await initializePlan();
  const saved = await Settings.create({
    block: { start: '2026-12-28', bars: false, pike: true, diet: { kcal: 2100 } },
    nutrition: { enabled: false, revision: 5 },
  });
  await PlanDay.updateOne({ key: 'D1' }, { $set: { name: 'Personal plan', items: [] } });
  const custom = await Exercise.create({
    name: 'My rack',
    slug: 'incline-smith-press',
    primaryMuscle: 'chest',
    type: 'load',
    increment: 0.5,
  });
  const snapshot = await PlanDay.find().lean();
  const prescription = scheduledDays(saved.block, gymStart)![0]!;
  const open = await Session.create({
    date: gymStart,
    planDayKey: 'D1',
    prescription,
    status: 'in_progress',
  });
  await request(app).get(path).expect(401);
  await request(app).put(path).send({ program: 'gym', revision: 0, confirm: true }).expect(401);
  await put(path, { program: 'gym', revision: 0 }).expect(400);
  await put(path, { program: 'gym', revision: 0, confirm: true, choices: [] }).expect(400);
  expect(await Settings.findById(saved._id).lean()).not.toHaveProperty('training');
  await get(path).expect(200, { revision: 0, choices: [] });
  expect((await get('/api/v1/today?date=' + gymStart)).body.planDays[0]).toEqual(prescription);
  await choose().expect(200, { revision: 1, choices: [{ from: gymStart, program: 'gym' }] });
  await choose('previous', 0).expect(409);
  const catalog = await Exercise.find().sort({ slug: 1 }).lean();
  await initializePlan();
  expect(await Exercise.find().sort({ slug: 1 }).lean()).toEqual(catalog);
  expect(await Exercise.findById(custom._id).lean()).toEqual(custom.toObject());
  expect(await Exercise.countDocuments({ slug: { $in: gymExercises.map((e) => e.slug) } })).toBe(
    gymExercises.length,
  );
  expect(await PlanDay.find().lean()).toEqual(snapshot);
  expect(await Settings.findById(saved._id).lean()).toMatchObject({
    block: saved.block,
    nutrition: saved.nutrition,
  });
  const before = await get('/api/v1/today?date=2027-01-03');
  expect(before.body.planDays).toEqual(scheduledDays(saved.block, '2027-01-03'));
  const result = await get('/api/v1/today?date=' + gymStart);
  expect(result.body.planDays[0]).toEqual(prescription);
  expect(result.body.activeSession.prescription).toEqual(prescription);
  expect(result.body.planDays[2]).toEqual(gymDays(1)[2]);
  today('2027-01-11');
  await choose('previous', 1).expect(200);
  expect((await get('/api/v1/today?date=2027-01-08')).body.planDays).toEqual(gymDays(1));
  expect((await get('/api/v1/today')).body.planDays).toEqual(
    scheduledDays(saved.block, '2027-01-11'),
  );
  await choose('original', 2).expect(200);
  expect((await get('/api/v1/today')).body.planDays[0].name).toBe('Personal plan');
  expect(await Session.findById(open._id).lean()).toEqual(open.toObject());
  today('2027-03-29');
  await choose('gym', 3).expect(400);
});

it('starts Jan 4 IST with ten Upper A working sets and credits the prescribed lighter effort', async () => {
  await choose().expect(200);
  vi.setSystemTime(new Date('2027-01-03T18:30:00Z'));
  const { body } = await get('/api/v1/today').expect(200);
  expect(body).toMatchObject({ date: gymStart, planKey: 'D1' });
  const day: IPlanDay = body.planDays[0];
  expect(day).toMatchObject({ key: 'D1', program: 'gym', name: 'Upper A' });
  expect(day.items.map((i) => i.sets)).toEqual([2, 2, 1, 1, 2, 1, 1]);
  expect(day.items[0]?.exercise).toBe('incline-smith-press');
  expect(day.items.every((i) => i.rir === '3–4')).toBe(true);
  const rows = day.items.flatMap(({ exercise, sets, repMin }) =>
    Array.from({ length: sets }, (_, i) => ({
      exercise,
      setIndex: i + 1,
      reps: repMin,
      rir: 3 + i,
      clientId: `${exercise}-${i}`,
    })),
  );
  expect(rows).toHaveLength(10);
  expect(await Session.countDocuments()).toBe(0);
  const { body: session } = await post('sessions', {
    date: gymStart,
    planDayKey: 'D1',
    prescription: day,
    status: 'in_progress',
  }).expect(201);
  const sets = `sessions/${session._id}/sets`;
  for (const row of rows) await post(sets, row).expect(201);
  await post(sets, { ...rows[0], clientId: 'warm', setIndex: 3, isWarmup: true, rir: 1 }).expect(
    201,
  );
  const volume = await get_volume();
  expect(volume).toMatchObject({ totalWorkingSets: 10, totalHardSets: 0 });
  expect(volume.muscles.some((m) => m.status === 'below')).toBe(false);
  const review = await coachReview('Weekly training review', gymStart);
  expect(review?.text).toContain('10 working sets logged');
  expect(review?.text).toContain('46 working sets planned at RIR 3–4');
  expect(review?.text).toContain('Zero hard sets');
  expect((await get_effort_balance()).balanceRatios.pushPull.suggestion).not.toMatch(
    /log at least/i,
  );
  await post(sets, { ...rows[0], clientId: 'hard', setIndex: 4, rir: 2 }).expect(201);
  expect(await get_volume()).toMatchObject({ totalWorkingSets: 11, totalHardSets: 1 });
  today('2027-01-25');
  expect((await get_volume()).muscles.some((m) => m.status === 'below')).toBe(true);
  const rolling = (await get_effort_balance()).fourWeekVolume;
  expect(rolling.includesGymIntro).toBe(true);
  expect(rolling.muscles.every((m) => m.status === 'unrated')).toBe(true);
  today('2027-02-15');
  expect((await get_effort_balance()).fourWeekVolume.includesGymIntro).toBeUndefined();
});

it('keeps Gym equipment separate, validates increments and merges an older profile write by revision', async () => {
  const Gym = { 'incline-smith-press': { increment: 1.25, note: 'Seat 4' } };
  const settings = { ...defaultEquipment, active: 'Gym', Gym };
  for (const increment of [0, -1, 0.001, 201])
    await put(equipment, {
      revision: 0,
      settings: { ...settings, Gym: { 'incline-smith-press': { increment } } },
    }).expect(400);
  await put(equipment, { revision: 0, settings }).expect(200, { revision: 1, settings });
  await put(equipment, { revision: 0, settings: defaultEquipment }).expect(409);
  await put(equipment, { revision: 1, settings: defaultEquipment }).expect(200, {
    revision: 2,
    settings: { ...defaultEquipment, Gym },
  });
  await put(equipment, { revision: 2, settings: { ...defaultEquipment, Gym: null } }).expect(200);
  expect((await get(equipment)).body.settings.Gym).toBeNull();
  expect(await Settings.countDocuments()).toBe(0);
});

it('keeps the v1 summary nullable and uses the Gym calendar in Coach, adherence and weekly totals', async () => {
  await choose().expect(200);
  today('2027-01-09');
  const prescription = gymDays(1)[5]!;
  const { body: workout } = await post('sessions', {
    date: '2027-01-09',
    planDayKey: 'D6',
    prescription,
  }).expect(201);
  await post('sessions/' + workout._id + '/sets', {
    exercise: 'smith-rdl',
    loadUnit: 'total',
    load: 35,
    reps: 10,
    rir: 4,
    clientId: 'working',
    setIndex: 1,
  }).expect(201);
  await request(app)
    .patch('/api/v1/sessions/' + workout._id)
    .set('Cookie', cookie)
    .send({ status: 'completed', finishedAt: new Date().toISOString() })
    .expect(200);
  expect((await loadAdherence(1, '2027-01-10')).adherence).toMatchObject({
    plannedSessions: 5,
    completedSessions: 1,
  });
  expect((await get_plan({ todayOnly: true })).days[0]?.items[0]).toMatchObject({
    exerciseSlug: 'smith-rdl',
    targetRir: '3–4',
    targetSets: 2,
    restSec: 180,
  });
  expect(await loadLifeosSummary()).toMatchObject({
    schemaVersion: 1,
    block: null,
    workout: { state: 'completed', plan: { key: 'D6', program: null, name: 'Lower B' } },
    week: { trainingDays: 1, completedSessions: 1 },
  });
  const review = await get('/api/v1/insights/weekly-review?week=' + gymStart).expect(200);
  expect(review.body.metrics).toMatchObject({ totalWorkouts: 1, totalHardSets: 0 });
  expect(review.body.summary).toContain('46 working sets planned at RIR 3–4');
  const week = await get('/api/v1/insights/planned-vs-completed-sets?week=' + gymStart).expect(200);
  expect(week.body.muscles.reduce((n: number, m: { planned: number }) => n + m.planned, 0)).toBe(
    46,
  );
  today('2027-03-03');
  expect((await get('/api/v1/today')).body.planDays).toEqual(gymDays(9));
  today('2027-03-04');
  expect(await loadLifeosSummary()).toMatchObject({
    block: null,
    workout: { state: 'rest', plan: { key: 'D4', program: null } },
  });
  today('2027-03-29');
  expect(await loadLifeosSummary()).toMatchObject({ block: null, workout: { plan: null } });
});

it('round-trips the original snapshot, alternate, stale receipt, warm-up lock, edit, delete and restore', async () => {
  await choose().expect(200);
  today('2027-01-05');
  const prescription = gymDays(1)[1]!;
  const parent = {
    date: '2027-01-05',
    planDayKey: 'D2',
    prescription,
    status: 'in_progress',
    startedAt: new Date().toISOString(),
  };
  await post('sessions', { ...parent, prescription: { ...prescription, items: [] } }).expect(400);
  let tick = 0;
  async function sync(
    entity: string,
    clientId: string,
    id: string,
    payload: object,
    action = 'upsert',
  ) {
    vi.setSystemTime(Date.now() + 1000);
    const op = { entity, clientId, id, payload, action, updatedAt: new Date().toISOString() };
    const { body } = await post('sync', { operations: [op] }).expect(200);
    tick++;
    return body.results[0].status;
  }
  expect(await sync('session', 'bad', 'bad', { ...parent, planDayKey: 'D1' })).toBe('conflict');
  expect(await sync('session', 'shift', 'shift', { ...parent, shiftRestOfWeek: true })).toBe(
    'conflict',
  );
  today('2027-03-03');
  expect(
    await sync('session', 'date', 'date', {
      ...parent,
      date: '2027-02-30',
      prescription: gymDays(9)[1],
    }),
  ).toBe('conflict');
  expect(await Session.countDocuments()).toBe(0);
  today('2027-01-05');
  expect(await sync('session', 'parent', 'create', parent)).toBe('applied');
  expect(await sync('session', 'parent', 'create', parent)).toBe('applied');
  const session = await Session.findOne({ clientId: 'parent' }).orFail();
  const id = String(session._id);
  expect(await sync('session', 'parent', 'shift-edit', { shiftRestOfWeek: true })).toBe('conflict');
  const swap = { original: 'hack-squat', index: 0, target: 'smith-squat' };
  expect(await sync('replacement', id, 'swap', swap)).toBe('applied');
  expect(await sync('replacement', id, 'swap', swap)).toBe('applied');
  expect(await sync('replacement', id, 'swap', { ...swap, target: 'leg-press' })).toBe('conflict');
  const row = {
    sessionId: id,
    exercise: 'smith-squat',
    load: 20,
    loadUnit: 'total',
    reps: 10,
    setIndex: 1,
    mapping: '1:swap',
  };
  expect(await sync('set', 'warm', 'warm', { ...row, isWarmup: true })).toBe('applied');
  expect(
    await sync('replacement', id, 'undo', { ...swap, target: 'hack-squat', mapping: '1:swap' }),
  ).toBe('conflict');
  expect(await sync('set', 'wrong', 'wrong', { ...row, exercise: 'leg-press' })).toBe('conflict');
  expect(await sync('set', 'work', 'set', { ...row, load: 21.25, rir: 3, setIndex: 2 })).toBe(
    'applied',
  );
  expect(
    await sync('session', id, 'finish', {
      mapping: '1:swap',
      status: 'completed',
      finishedAt: new Date().toISOString(),
    }),
  ).toBe('applied');
  expect(await sync('set', 'work', 'edit', { sessionId: id, mapping: '1:swap', reps: 12 })).toBe(
    'applied',
  );
  expect(await sync('session', id, 'delete', {}, 'delete')).toBe('applied');
  expect(await sync('session', id, 'restore', { deletedAt: null })).toBe('applied');
  const { body } = await get('/api/v1/sessions/' + id).expect(200);
  expect(body.prescription).toEqual(prescription);
  expect(performedPlan(body)?.items[0]).toEqual({
    ...prescription.items[0],
    exercise: 'smith-squat',
  });
  expect(body.sets).toHaveLength(2);
  expect(body.sets[1]).toMatchObject({ exercise: 'smith-squat', reps: 12, load: 21.25, rir: 3 });
  expect(await Session.countDocuments()).toBe(1);
  expect(tick).toBeGreaterThan(10);
  const duplicate = await post('sessions/' + id + '/duplicate', {}).expect(201);
  expect(duplicate.body.prescription).toMatchObject({
    program: 'template',
    sourceId: id,
    items: performedPlan(body)?.items,
  });
  expect(duplicate.body.sets[1]).toMatchObject({ exercise: 'smith-squat', loadUnit: 'total' });
});

it('keeps recorded units through REST edits and only advises an increase for completed comparable Gym work', async () => {
  await choose().expect(200);
  today('2027-01-25');
  const prescription = gymDays(4)[0]!;
  const { body: workout } = await post('sessions', {
    date: '2027-01-25',
    planDayKey: 'D1',
    prescription,
  }).expect(201);
  const sets = `sessions/${workout._id}/sets`;
  const { body: press } = await post(sets, {
    exercise: 'incline-smith-press',
    setIndex: 1,
    clientId: 'smith',
    load: 41.25,
    reps: 8,
  }).expect(201);
  expect(press.loadUnit).toBe('total');
  const patch = (url: string, data: object) =>
    request(app)
      .patch('/api/v1/' + url)
      .set('Cookie', cookie)
      .send(data);
  await patch('sets/' + press._id, { loadUnit: 'perHand' }).expect(409);
  await patch(`sets/${press._id}/skip`, { skipReason: 'no_time' }).expect(200);
  expect((await patch(`sets/${press._id}/unskip`, {}).expect(200)).body.loadUnit).toBe('total');
  const exercise = 'incline-db-curl';
  const insights = '/api/v1/insights/progression?exercise=' + exercise;
  for (const setIndex of [1, 2]) {
    const row = await post(sets, {
      exercise,
      setIndex,
      clientId: 'curl-' + setIndex,
      load: 20,
      reps: 15,
      rir: 2,
    }).expect(201);
    expect(row.body.loadUnit).toBe('perHand');
  }
  await patch('sessions/' + workout._id, {
    status: 'completed',
    finishedAt: new Date().toISOString(),
  }).expect(200);
  today('2027-02-01');
  expect((await get(insights)).body).toMatchObject({ suggestedLoad: 20, action: 'beat_reps' });
  await put(equipment, {
    revision: 0,
    settings: { ...defaultEquipment, active: 'Gym', Gym: { [exercise]: { increment: 1.25 } } },
  }).expect(200);
  expect((await get(insights)).body).toMatchObject({
    suggestedLoad: 21.25,
    action: 'increase_load',
  });
  expect((await get('/api/v1/today')).body.suggestions).toEqual({});
  expect(await SetLog.countDocuments({ load: 20 })).toBe(2);
});

it('keeps the Gym calendar fixed through multi-day skips and leaves both rest days empty', async () => {
  await choose().expect(200);
  today('2027-01-06');
  const skip = {
    date: '2027-01-06',
    planDayKey: 'D3',
    prescription: gymDays(1)[2],
    status: 'skipped',
    skipReason: 'travel',
  };
  await post('sessions', { ...skip, shiftRestOfWeek: true }).expect(400);
  await post('sessions', { ...skip, multiDayEnd: '2027-01-10' }).expect(201);
  const rows = await Session.find().sort({ date: 1 }).lean();
  expect(rows.map((s) => [s.date, s.prescription?.key, s.status])).toEqual([
    ['2027-01-06', 'D3', 'skipped'],
    ['2027-01-08', 'D5', 'skipped'],
    ['2027-01-09', 'D6', 'skipped'],
  ]);
});

it('keeps template and legacy sessions compatible on a Gym date and rejects mismatched Gym prescriptions', async () => {
  await initializePlan();
  await choose().expect(200);
  const hybridDay = hybridDays(hybridTraining, gymStart)[0]!;
  today(gymStart);
  const template = await post('sessions', {
    date: gymStart,
    planDayKey: 'D1',
    prescription: hybridDay,
  });
  expect(template.status).toBe(201);
  const duplicate = { ...gymDays(1)[0]!, program: 'template', sourceId: template.body._id };
  const copy = await post('sessions', {
    date: gymStart,
    planDayKey: 'D1',
    prescription: duplicate,
  }).expect(201);
  expect(copy.body.prescription).toEqual(duplicate);
  await post('sessions', { date: gymStart, planDayKey: 'D1', status: 'planned' }).expect(201);
  await post('sessions', { date: gymStart, planDayKey: 'D2', prescription: gymDays(1)[0] }).expect(
    400,
  );
  const badDay = { ...gymDays(1)[0]!, name: 'Wrong name' };
  await post('sessions', { date: gymStart, planDayKey: 'D1', prescription: badDay }).expect(400);
});
