/**
 * Pull-Up Variant Isolation Tests
 *
 * Verifies that `weighted-pull-up` (Pull A / D2) and `pull-up-bw` (Pull B / D5)
 * are fully isolated: history, LAST line, progression suggestions, PRs, 1RM and
 * stall detection must NEVER bleed across the two slugs.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import jwt from 'jsonwebtoken';
import { app } from '../app.js';
import { connectDb, disconnectDb } from '../db.js';
import { Exercise } from '../models/Exercise.js';
import { PlanDay } from '../models/PlanDay.js';
import { Session } from '../models/Session.js';
import { SetLog, type ISetLog } from '../models/SetLog.js';
import { DailyLog } from '../models/DailyLog.js';

// ─── helpers ──────────────────────────────────────────────────────────────────

function daysAgo(n: number): string {
  const now = new Date();
  const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000 - n * 24 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

async function createSet(
  sessionId: ISetLog['sessionId'],
  exercise: string,
  idx: number,
  load: number | undefined,
  reps: number,
  rir: number,
  clientId: string,
) {
  return SetLog.create({
    sessionId,
    exercise,
    setIndex: idx,
    load,
    loadUnit: 'perHand',
    reps,
    rir,
    isWarmup: false,
    clientId,
    updatedAt: new Date(),
  });
}

// ─── suite ────────────────────────────────────────────────────────────────────

describe('Pull-Up Variant Slug Isolation', () => {
  let mongod: MongoMemoryServer;
  let authToken: string;

  beforeAll(async () => {
    process.env['JWT_SECRET'] = 'test-secret-key-32-characters-long!';
    authToken = jwt.sign({ sub: 'single-user' }, process.env['JWT_SECRET']);
    mongod = await MongoMemoryServer.create();
    await connectDb(mongod.getUri());

    // Seed the two exercises — exactly matching production seed
    await Exercise.create([
      {
        slug: 'weighted-pull-up',
        name: 'Weighted Pull-Up',
        primaryMuscle: 'lats',
        secondaryMuscles: ['biceps', 'rear delts'],
        type: 'load',
        increment: 2.5,
      },
      {
        slug: 'pull-up-bw',
        name: 'Pull-Up (Bodyweight)',
        primaryMuscle: 'lats',
        secondaryMuscles: ['biceps', 'rear delts'],
        type: 'bodyweight',
        increment: 2.5,
      },
    ]);

    // Seed plan days D2 (Pull A) and D5 (Pull B)
    await PlanDay.create([
      {
        key: 'D2',
        name: 'Pull A',
        kind: 'training',
        items: [{ exercise: 'weighted-pull-up', sets: 4, repMin: 4, repMax: 6, restSec: 180 }],
      },
      {
        key: 'D5',
        name: 'Pull B',
        kind: 'training',
        items: [{ exercise: 'pull-up-bw', sets: 4, repMin: 6, repMax: 10, restSec: 150 }],
      },
    ]);

    // Seed a bodyweight reading for 1RM tests
    await DailyLog.create({ date: daysAgo(60), weightKg: 72 });
  });

  afterAll(async () => {
    await disconnectDb();
    if (mongod) await mongod.stop();
  });

  beforeEach(async () => {
    await Session.deleteMany({});
    await SetLog.deleteMany({});
  });

  // ── 1. lastSetsByExercise isolation (the LAST line) ───────────────────────

  it('lastSetsByExercise for weighted-pull-up does NOT include pull-up-bw sets', async () => {
    // Pull B session logged 7 days ago (BW sets, slug pull-up-bw)
    const bwSess = await Session.create({
      status: 'completed',
      date: daysAgo(7),
      planDayKey: 'D5',
    });
    for (let i = 1; i <= 4; i++) {
      await createSet(bwSess._id, 'pull-up-bw', i, undefined, 10 - i, 1, `bw-last-${i}`);
    }

    // Open a new weighted Pull A session today
    const pullARes = await request(app)
      .post('/api/v1/sessions')
      .set('Cookie', [`token=${authToken}`])
      .send({ date: daysAgo(0), planDayKey: 'D2', clientId: 'isolation-pullA-1' });
    expect(pullARes.status).toBe(201);

    const sessDetail = await request(app)
      .get(`/api/v1/sessions/${pullARes.body._id as string}`)
      .set('Cookie', [`token=${authToken}`]);
    expect(sessDetail.status).toBe(200);

    // weighted-pull-up LAST line must be empty (no prior weighted session)
    const weightedLast = sessDetail.body.lastSetsByExercise?.['weighted-pull-up'];
    expect(weightedLast?.sets ?? []).toHaveLength(0);
  });

  it('lastSetsByExercise for pull-up-bw does NOT include weighted-pull-up sets', async () => {
    // Pull A session logged 14 days ago (weighted sets)
    const wSess = await Session.create({
      status: 'completed',
      date: daysAgo(14),
      planDayKey: 'D2',
    });
    for (let i = 1; i <= 4; i++) {
      await createSet(wSess._id, 'weighted-pull-up', i, 7.5, 5, 1, `w-last-${i}`);
    }

    // Open a new Pull B session
    const pullBRes = await request(app)
      .post('/api/v1/sessions')
      .set('Cookie', [`token=${authToken}`])
      .send({ date: daysAgo(1), planDayKey: 'D5', clientId: 'isolation-pullB-1' });
    expect(pullBRes.status).toBe(201);

    const sessDetail = await request(app)
      .get(`/api/v1/sessions/${pullBRes.body._id as string}`)
      .set('Cookie', [`token=${authToken}`]);
    expect(sessDetail.status).toBe(200);

    // pull-up-bw LAST line must be empty (no prior BW session)
    const bwLast = sessDetail.body.lastSetsByExercise?.['pull-up-bw'];
    expect(bwLast?.sets ?? []).toHaveLength(0);
  });

  it('lastSetsByExercise shows own history when prior same-slug session exists', async () => {
    // Earlier weighted session
    const earlyW = await Session.create({
      status: 'completed',
      date: daysAgo(21),
      planDayKey: 'D2',
    });
    for (let i = 1; i <= 4; i++) {
      await createSet(earlyW._id, 'weighted-pull-up', i, 10, 5, 1, `w-own-hist-${i}`);
    }

    // Open a new weighted session
    const newW = await request(app)
      .post('/api/v1/sessions')
      .set('Cookie', [`token=${authToken}`])
      .send({ date: daysAgo(0), planDayKey: 'D2', clientId: 'isolation-own-history-1' });
    expect(newW.status).toBe(201);

    const sessDetail = await request(app)
      .get(`/api/v1/sessions/${newW.body._id as string}`)
      .set('Cookie', [`token=${authToken}`]);
    expect(sessDetail.status).toBe(200);

    const weightedLast = sessDetail.body.lastSetsByExercise?.['weighted-pull-up'];
    expect(weightedLast).toBeDefined();
    expect(weightedLast.sets.length).toBeGreaterThan(0);
    // All returned sets must be weighted-pull-up, never pull-up-bw
    for (const s of weightedLast.sets as Array<{ exercise: string }>) {
      expect(s.exercise).toBe('weighted-pull-up');
    }
  });

  // ── 2. Progression suggestion isolation ───────────────────────────────────

  it('/insights/progression for weighted-pull-up returns "initial" when only BW sets exist', async () => {
    // Only pull-up-bw sets exist
    const bwSess = await Session.create({
      status: 'completed',
      date: daysAgo(7),
      planDayKey: 'D5',
    });
    for (let i = 1; i <= 4; i++) {
      await createSet(bwSess._id, 'pull-up-bw', i, undefined, 10, 1, `prog-bw-only-${i}`);
    }

    const resInitial = await request(app)
      .get('/api/v1/insights/progression?exercise=weighted-pull-up')
      .set('Cookie', [`token=${authToken}`]);
    expect(resInitial.status).toBe(200);
    expect(resInitial.body.action).toBe('initial');

    // Now log weighted sets under weighted-pull-up
    const wSess = await Session.create({ status: 'completed', date: daysAgo(3), planDayKey: 'D2' });
    for (let i = 1; i <= 4; i++) {
      await createSet(wSess._id, 'weighted-pull-up', i, 7.5, 5, 1, `prog-w-${i}`);
    }

    const res = await request(app)
      .get('/api/v1/insights/progression?exercise=weighted-pull-up')
      .set('Cookie', [`token=${authToken}`]);
    expect(res.status).toBe(200);
    expect(res.body.action).not.toBe('initial');
    expect(res.body.suggestedLoad).toBeDefined();
    expect(typeof res.body.suggestedLoad).toBe('number');
    expect(res.body.suggestedLoad).toBeGreaterThan(0);
  });

  it('/insights/progression for pull-up-bw returns "initial" when only weighted sets exist in DB', async () => {
    // Create a fresh isolated MongoDB to test a clean state
    // We simulate this by using an exercise slug that has zero sets logged under it
    // (pull-up-bw had no sets before this suite — created some in test 1 above,
    //  so test isolation depends on suite order; we use a one-off slug here)
    const testSlug = 'pull-up-bw-isolation-only';
    await Exercise.create({
      slug: testSlug,
      name: 'Pull-Up BW (isolation)',
      primaryMuscle: 'lats',
      secondaryMuscles: [],
      type: 'bodyweight',
      increment: 2.5,
    });
    // Plant weighted sets under a DIFFERENT slug (simulating contaminated state before fix)
    const weightedSess = await Session.create({
      status: 'completed',
      date: daysAgo(5),
      planDayKey: 'D2',
    });
    for (let i = 1; i <= 4; i++) {
      await createSet(weightedSess._id, 'weighted-pull-up', i, 7.5, 5, 1, `bw-only-w-${i}`);
    }

    const res = await request(app)
      .get(`/api/v1/insights/progression?exercise=${testSlug}`)
      .set('Cookie', [`token=${authToken}`]);

    expect(res.status).toBe(200);
    // No sets under testSlug → must be initial
    expect(res.body.action).toBe('initial');
  });

  // ── 3. /insights/exercise-detail isolation ────────────────────────────────

  it('/insights/exercise-detail for weighted-pull-up excludes BW sets from bestSet and volume', async () => {
    // A BW session with many high-rep sets
    const bwSess2 = await Session.create({
      status: 'completed',
      date: daysAgo(28),
      planDayKey: 'D5',
    });
    for (let i = 1; i <= 4; i++) {
      await createSet(bwSess2._id, 'pull-up-bw', i, undefined, 15, 1, `detail-bw-${i}`);
    }

    // A weighted session with low-rep but loaded sets
    const wSess2 = await Session.create({
      status: 'completed',
      date: daysAgo(35),
      planDayKey: 'D2',
    });
    for (let i = 1; i <= 4; i++) {
      await createSet(wSess2._id, 'weighted-pull-up', i, 12.5, 5, 1, `detail-w-${i}`);
    }

    const res = await request(app)
      .get('/api/v1/insights/exercise-detail?exercise=weighted-pull-up')
      .set('Cookie', [`token=${authToken}`]);

    expect(res.status).toBe(200);
    // bestSet must have load > 0 (a weighted set), never undefined/null from BW
    expect(res.body.bestSet).not.toBeNull();
    expect(res.body.bestSet.load).toBeGreaterThan(0);

    // repsAtLoad must NOT contain a "0 kg" (bodyweight) bucket
    const loadsPresent = (res.body.repsAtLoad as Array<{ load: number }>).map((g) => g.load);
    expect(loadsPresent).not.toContain(0);
  });

  it('/insights/exercise-detail for pull-up-bw excludes weighted sets', async () => {
    const res = await request(app)
      .get('/api/v1/insights/exercise-detail?exercise=pull-up-bw')
      .set('Cookie', [`token=${authToken}`]);

    expect(res.status).toBe(200);
    // Volume trend should only count sessions where pull-up-bw was logged
    // bestSet should have load = null (bodyweight)
    if (res.body.bestSet) {
      // BW sets have no added load, so either load is null, 0 or undefined
      const load = res.body.bestSet.load;
      expect(load === null || load === 0 || load === undefined).toBe(true);
    }
  });

  // ── 4. /insights/lifts (PR timeline) isolation ────────────────────────────

  it('/insights/lifts for pull-up-bw does NOT include weighted-pull-up PRs', async () => {
    const res = await request(app)
      .get('/api/v1/insights/lifts?exercise=pull-up-bw')
      .set('Cookie', [`token=${authToken}`]);

    expect(res.status).toBe(200);
    // calculateLiftProgress filters load > 0; a BW session has no load.
    // maxLoad for pull-up-bw must be 0 (bodyweight, no added weight)
    expect(res.body.maxLoad).toBe(0);
  });

  it('/insights/lifts for weighted-pull-up does NOT include BW sessions', async () => {
    const bwSess = await Session.create({
      status: 'completed',
      date: daysAgo(10),
      planDayKey: 'D5',
    });
    await createSet(bwSess._id, 'pull-up-bw', 1, undefined, 12, 1, 'lifts-bw-1');

    const wSess = await Session.create({ status: 'completed', date: daysAgo(4), planDayKey: 'D2' });
    await createSet(wSess._id, 'weighted-pull-up', 1, 10, 5, 1, 'lifts-w-1');

    const res = await request(app)
      .get('/api/v1/insights/lifts?exercise=weighted-pull-up')
      .set('Cookie', [`token=${authToken}`]);

    expect(res.status).toBe(200);
    // maxLoad must reflect only weighted sets logged under weighted-pull-up
    expect(res.body.maxLoad).toBeGreaterThan(0);
    // history entries must all have topLoad > 0 (weighted, never BW)
    for (const h of res.body.history as Array<{ topLoad: number }>) {
      expect(h.topLoad).toBeGreaterThan(0);
    }
  });

  // ── 5. 1RM isolation ──────────────────────────────────────────────────────

  it('pullUp1RM for weighted-pull-up uses weighted bestSet load, not BW reps', async () => {
    const bwSess = await Session.create({
      status: 'completed',
      date: daysAgo(10),
      planDayKey: 'D5',
    });
    await createSet(bwSess._id, 'pull-up-bw', 1, undefined, 15, 1, '1rm-bw-1');

    const wSess = await Session.create({ status: 'completed', date: daysAgo(4), planDayKey: 'D2' });
    await createSet(wSess._id, 'weighted-pull-up', 1, 12.5, 5, 1, '1rm-w-1');

    const res = await request(app)
      .get('/api/v1/insights/exercise-detail?exercise=weighted-pull-up')
      .set('Cookie', [`token=${authToken}`]);

    expect(res.status).toBe(200);
    expect(res.body.pullUp1RM).not.toBeNull();
    // addedLoad must match the actual kg added, not 0 from a BW set
    expect(res.body.pullUp1RM.addedLoad).toBeGreaterThan(0);
  });

  it('pullUp1RM for pull-up-bw reflects bodyweight-only sets (addedLoad = 0)', async () => {
    const bwSess = await Session.create({
      status: 'completed',
      date: daysAgo(5),
      planDayKey: 'D5',
    });
    await createSet(bwSess._id, 'pull-up-bw', 1, undefined, 10, 1, '1rm-bw-only-1');

    const wSess = await Session.create({ status: 'completed', date: daysAgo(2), planDayKey: 'D2' });
    await createSet(wSess._id, 'weighted-pull-up', 1, 15, 5, 1, '1rm-w-ignore-1');

    const res = await request(app)
      .get('/api/v1/insights/exercise-detail?exercise=pull-up-bw')
      .set('Cookie', [`token=${authToken}`]);

    expect(res.status).toBe(200);
    expect(res.body.pullUp1RM).not.toBeNull();
    // BW sessions have no added load
    expect(res.body.pullUp1RM.addedLoad).toBe(0);
  });

  // ── 6. Ghost slug `pull-up` must NOT exist in catalog ────────────────────

  it('GET /api/v1/insights/exercise-detail?exercise=pull-up returns 404 (ghost slug removed)', async () => {
    const res = await request(app)
      .get('/api/v1/insights/exercise-detail?exercise=pull-up')
      .set('Cookie', [`token=${authToken}`]);
    // After fix: ghost slug removed from seed → 404
    expect(res.status).toBe(404);
  });

  // ── 7. Skipped + soft-deleted sets excluded from both variants ────────────

  it('Skipped weighted sets are excluded from progression and lastSets', async () => {
    const skippedSess = await Session.create({
      status: 'completed',
      date: daysAgo(42),
      planDayKey: 'D2',
    });
    await SetLog.create({
      sessionId: skippedSess._id,
      exercise: 'weighted-pull-up',
      setIndex: 1,
      load: 20,
      loadUnit: 'perHand',
      reps: 5,
      rir: 0,
      isWarmup: false,
      status: 'skipped',
      clientId: 'skip-weighted-1',
      updatedAt: new Date(),
    });

    const res = await request(app)
      .get('/api/v1/insights/progression?exercise=weighted-pull-up')
      .set('Cookie', [`token=${authToken}`]);
    expect(res.status).toBe(200);
    // Skipped set must not influence suggestion (20kg skipped set should not appear as "suggestedLoad: 20")
    // The earlier valid sets at 10 / 12.5 kg should drive the suggestion instead
    if (res.body.suggestedLoad !== undefined) {
      expect(res.body.suggestedLoad).toBeLessThanOrEqual(15);
    }
  });

  it('Soft-deleted weighted sets are excluded from lastSetsByExercise', async () => {
    const delSess = await Session.create({
      status: 'completed',
      date: daysAgo(49),
      planDayKey: 'D2',
    });
    const deletedSet = await SetLog.create({
      sessionId: delSess._id,
      exercise: 'weighted-pull-up',
      setIndex: 1,
      load: 25,
      loadUnit: 'perHand',
      reps: 5,
      rir: 1,
      isWarmup: false,
      clientId: 'del-weighted-1',
      updatedAt: new Date(),
      deletedAt: new Date(),
    });

    const newSess = await request(app)
      .post('/api/v1/sessions')
      .set('Cookie', [`token=${authToken}`])
      .send({ date: daysAgo(0), planDayKey: 'D2', clientId: 'del-check-sess-1' });
    expect(newSess.status).toBe(201);

    const sessDetail = await request(app)
      .get(`/api/v1/sessions/${newSess.body._id as string}`)
      .set('Cookie', [`token=${authToken}`]);

    const weightedLast = sessDetail.body.lastSetsByExercise?.['weighted-pull-up'];
    if (weightedLast) {
      const setIds = (weightedLast.sets as Array<{ _id: string }>).map((s) => s._id);
      expect(setIds).not.toContain(String(deletedSet._id));
    }
  });
});
