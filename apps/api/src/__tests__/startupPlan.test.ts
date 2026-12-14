import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDb, disconnectDb } from '../db.js';
import { Exercise } from '../models/Exercise.js';
import { PlanDay } from '../models/PlanDay.js';
import { Session } from '../models/Session.js';
import { SetLog } from '../models/SetLog.js';
import { DailyLog } from '../models/DailyLog.js';
import { Measurement } from '../models/Measurement.js';
import { Settings } from '../models/Settings.js';
import { initializePlan } from '../seed/seedPlan.js';

const customExercise = {
  slug: 'weighted-pull-up',
  name: 'Backpack pulls',
  primaryMuscle: 'back',
  secondaryMuscles: ['forearms'],
  type: 'load' as const,
  increment: 1.25,
  notes: 'Use small plates',
};

async function planSnapshot() {
  return {
    exercises: await Exercise.find().sort({ slug: 1 }).lean(),
    days: await PlanDay.find().sort({ key: 1 }).lean(),
  };
}

describe('startup plan initialization', () => {
  let mongod: MongoMemoryServer;

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await connectDb(mongod.getUri());
  });

  beforeEach(async () => {
    await Promise.all([Exercise.deleteMany({}), PlanDay.deleteMany({})]);
  });

  afterAll(async () => {
    await disconnectDb();
    await mongod?.stop();
  });

  it('populates the complete split with distinct weighted and bodyweight pull-ups', async () => {
    await initializePlan();
    const { exercises, days } = await planSnapshot();
    expect(exercises).toHaveLength(31);
    expect(days.map(({ key, name, kind, items }) => [key, name, kind, items.length])).toEqual([
      ['D1', 'Push A', 'training', 6],
      ['D2', 'Pull A', 'training', 6],
      ['D3', 'Legs A', 'training', 6],
      ['D4', 'Push B', 'training', 6],
      ['D5', 'Pull B', 'training', 7],
      ['D6', 'Legs B', 'training', 6],
      ['D7', 'Rest', 'rest', 0],
    ]);
    const slugs = new Set(days.flatMap((day) => day.items.map((item) => item.exercise)));
    expect(slugs).toEqual(new Set(exercises.map((ex) => ex.slug)));
    expect(days[1]?.items[0]?.exercise).toBe('weighted-pull-up');
    expect(days[4]?.items[0]?.exercise).toBe('pull-up-bw');
    expect(exercises.find((ex) => ex.slug === 'weighted-pull-up')?.type).toBe('load');
    expect(exercises.find((ex) => ex.slug === 'pull-up-bw')?.type).toBe('bodyweight');
    for (const doc of [...days, ...exercises]) {
      expect(doc).toMatchObject({ createdAt: expect.any(Date), updatedAt: expect.any(Date) });
    }
  });

  it('keeps edited prescriptions and intentionally emptied days across restarts', async () => {
    await initializePlan();
    const item = { exercise: 'db-fly', sets: 5, repMin: 8, repMax: 11, restSec: 65, notes: 'Slow' };
    await PlanDay.updateOne({ key: 'D1' }, { name: 'Short push', items: [item] });
    await PlanDay.updateOne({ key: 'D2' }, { items: [] });
    const before = await PlanDay.find().sort({ key: 1 }).lean();
    await initializePlan();
    await initializePlan();
    expect(await PlanDay.find().sort({ key: 1 }).lean()).toEqual(before);
  });

  it('preserves exercise edits even when no plan days exist yet', async () => {
    const exercise = await Exercise.create(customExercise);
    await initializePlan();
    expect(await Exercise.findById(exercise._id).lean()).toEqual(exercise.toObject());
  });

  it('leaves IDs, timestamps and counts unchanged on repeated initialization', async () => {
    await initializePlan();
    const before = await planSnapshot();
    await initializePlan();
    expect(await planSnapshot()).toEqual(before);
  });

  it('fills missing whole defaults without adding items to a surviving day', async () => {
    await initializePlan();
    await Exercise.deleteOne({ slug: 'pull-up-bw' });
    await PlanDay.deleteOne({ key: 'D5' });
    await PlanDay.updateOne({ key: 'D1' }, { items: [] });
    await initializePlan();
    expect(await Exercise.countDocuments()).toBe(31);
    expect(await PlanDay.countDocuments()).toBe(7);
    expect(await Exercise.findOne({ slug: 'pull-up-bw' })).toMatchObject({ type: 'bodyweight' });
    expect((await PlanDay.findOne({ key: 'D5' }))?.items[0]?.exercise).toBe('pull-up-bw');
    expect((await PlanDay.findOne({ key: 'D1' }))?.items).toHaveLength(0);
  });

  it('preserves a custom exercise and the day referencing it', async () => {
    const exercise = await Exercise.create({ ...customExercise, slug: 'custom-row' });
    const day = await PlanDay.create({
      key: 'D3',
      name: 'Custom',
      kind: 'training',
      items: [{ exercise: exercise.slug, sets: 3, repMin: 6, repMax: 9, restSec: 90 }],
    });
    await initializePlan();
    expect(await Exercise.countDocuments()).toBe(32);
    expect(await PlanDay.countDocuments()).toBe(7);
    expect(await Exercise.findById(exercise._id).lean()).toEqual(exercise.toObject());
    expect(await PlanDay.findById(day._id).lean()).toEqual(day.toObject());
  });

  it('does not rewrite history or user settings', async () => {
    const date = '2026-01-01';
    const session = await Session.create({ date, planDayKey: 'D2', status: 'completed' });
    await SetLog.create({
      sessionId: session._id,
      exercise: 'pull-up',
      setIndex: 1,
      clientId: 'synthetic-set',
      load: 5.6,
      updatedAt: new Date(date),
    });
    await DailyLog.create({ date, steps: 5000 });
    await Measurement.create({ date, waist: 80 });
    await Settings.create({ increments: { 'weighted-pull-up': 1.25 } });
    const history = () =>
      Promise.all([
        Session.find().lean(),
        SetLog.find().lean(),
        DailyLog.find().lean(),
        Measurement.find().lean(),
        Settings.find().lean(),
      ]);
    const before = await history();
    await initializePlan();
    await initializePlan();
    expect(await history()).toEqual(before);
  });

  it('concurrent starts create each default once and preserve subsequent edits', async () => {
    const startTogether = () => Promise.all(Array.from({ length: 4 }, () => initializePlan()));
    await startTogether();
    expect(await Exercise.countDocuments()).toBe(31);
    expect(await PlanDay.countDocuments()).toBe(7);
    await Exercise.updateOne({ slug: customExercise.slug }, customExercise);
    await PlanDay.updateOne({ key: 'D5' }, { name: 'My pull day', items: [] });
    const before = await planSnapshot();
    await startTogether();
    expect(await planSnapshot()).toEqual(before);
  });
});
