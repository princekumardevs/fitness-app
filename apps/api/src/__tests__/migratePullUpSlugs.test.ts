/**
 * Migration test: migratePullUpSlugs
 *
 * Verifies that the migration script correctly re-keys SetLogs from the shared
 * slug to the correct variant slug, with correct dry-run behaviour.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDb, disconnectDb } from '../db.js';
import { Session } from '../models/Session.js';
import { SetLog, type ISetLog } from '../models/SetLog.js';
import { migratePullUpSlugs } from '../services/migratePullUpSlugs.js';

// ─── helpers ──────────────────────────────────────────────────────────────────

let _clientIdSeq = 0;
function uid(prefix = 'cid') {
  return `${prefix}-${++_clientIdSeq}-${Date.now()}`;
}

async function makeSession(planDayKey: string, date: string) {
  return Session.create({ date, planDayKey, status: 'completed' });
}

async function makeSet(
  sessionId: ISetLog['sessionId'],
  exercise: string,
  load: number | undefined,
) {
  return SetLog.create({
    sessionId,
    exercise,
    setIndex: 1,
    load,
    loadUnit: 'perHand',
    reps: 5,
    rir: 1,
    isWarmup: false,
    clientId: uid('mig'),
    updatedAt: new Date(),
  });
}

// ─── suite ────────────────────────────────────────────────────────────────────

describe('migratePullUpSlugs', () => {
  let mongod: MongoMemoryServer;

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await connectDb(mongod.getUri());
  });

  afterAll(async () => {
    await disconnectDb();
    if (mongod) await mongod.stop();
  });

  beforeEach(async () => {
    // Clean slate for each test
    await Session.deleteMany({});
    await SetLog.deleteMany({});
  });

  // ── 1. Dry-run prints counts but writes nothing ───────────────────────────

  it('dry-run mode: returns correct counts without modifying DB', async () => {
    const d2Sess = await makeSession('D2', '2026-10-01');
    const d5Sess = await makeSession('D5', '2026-10-08');

    // Both sessions have sets under the old shared slug 'pull-up'
    await makeSet(d2Sess._id, 'pull-up', 7.5);
    await makeSet(d5Sess._id, 'weighted-pull-up', undefined); // BW set misfiled under weighted slug

    const result = await migratePullUpSlugs({ dryRun: true });

    expect(result.dryRun).toBe(true);
    expect(result.toWeighted).toBeGreaterThanOrEqual(1);
    expect(result.toBW).toBeGreaterThanOrEqual(1);
    expect(result.ambiguous).toBe(0);

    // No writes: all sets still have original slug
    const d2After = await SetLog.findOne({ sessionId: d2Sess._id }).lean();
    const d5After = await SetLog.findOne({ sessionId: d5Sess._id }).lean();
    expect(d2After?.exercise).toBe('pull-up');
    expect(d5After?.exercise).toBe('weighted-pull-up');
  });

  // ── 2. D2 sets → weighted-pull-up ────────────────────────────────────────

  it('sets in D2 (Pull A) sessions migrate to weighted-pull-up', async () => {
    const sess = await makeSession('D2', '2026-10-01');
    await makeSet(sess._id, 'pull-up', 7.5);
    await makeSet(sess._id, 'pull-up', 10);

    const result = await migratePullUpSlugs({ dryRun: false });

    expect(result.toWeighted).toBe(2);
    expect(result.toBW).toBe(0);
    const sets = await SetLog.find({ sessionId: sess._id }).lean();
    for (const s of sets) expect(s.exercise).toBe('weighted-pull-up');
  });

  // ── 3. D5 sets → pull-up-bw ──────────────────────────────────────────────

  it('sets in D5 (Pull B) sessions with shared slug → pull-up-bw', async () => {
    const sess = await makeSession('D5', '2026-10-08');
    // These were misfiled as weighted-pull-up (the shared slug)
    await makeSet(sess._id, 'weighted-pull-up', undefined);
    await makeSet(sess._id, 'weighted-pull-up', undefined);

    const result = await migratePullUpSlugs({ dryRun: false });

    expect(result.toBW).toBe(2);
    expect(result.toWeighted).toBe(0);
    const sets = await SetLog.find({ sessionId: sess._id }).lean();
    for (const s of sets) expect(s.exercise).toBe('pull-up-bw');
  });

  // ── 4. load > 0 fallback when planDayKey is unknown ──────────────────────

  it('sets with load > 0 and unknown plan day → weighted-pull-up', async () => {
    const sess = await makeSession('UNKNOWN', '2026-10-15');
    await makeSet(sess._id, 'pull-up', 12.5);

    const result = await migratePullUpSlugs({ dryRun: false });

    expect(result.toWeighted).toBe(1);
    const s = await SetLog.findOne({ sessionId: sess._id }).lean();
    expect(s?.exercise).toBe('weighted-pull-up');
  });

  it('sets with load = 0 / undefined and unknown plan day → pull-up-bw', async () => {
    const sess = await makeSession('UNKNOWN', '2026-10-16');
    await makeSet(sess._id, 'weighted-pull-up', 0);
    await makeSet(sess._id, 'weighted-pull-up', undefined);

    const result = await migratePullUpSlugs({ dryRun: false });

    expect(result.toBW).toBe(2);
    const sets = await SetLog.find({ sessionId: sess._id }).lean();
    for (const s of sets) expect(s.exercise).toBe('pull-up-bw');
  });

  // ── 5. Soft-deleted sets are also migrated ────────────────────────────────

  it('soft-deleted sets under shared slug are also re-keyed', async () => {
    const sess = await makeSession('D5', '2026-10-20');
    const set = await makeSet(sess._id, 'weighted-pull-up', undefined);
    await SetLog.updateOne({ _id: set._id }, { $set: { deletedAt: new Date() } });

    const result = await migratePullUpSlugs({ dryRun: false });

    expect(result.toBW).toBe(1);
    const updated = await SetLog.findById(set._id).lean();
    expect(updated?.exercise).toBe('pull-up-bw');
    expect(updated?.deletedAt).toBeTruthy(); // deletedAt preserved
  });

  // ── 6. Duplicated sessions (same date, two planDayKeys) ───────────────────

  it('duplicate session on same date uses planDayKey to determine slug', async () => {
    // Two sessions on same date (which the app warns about but allows)
    const d2 = await makeSession('D2', '2026-11-01');
    const d5 = await makeSession('D5', '2026-11-01');

    await makeSet(d2._id, 'weighted-pull-up', 7.5);
    await makeSet(d5._id, 'weighted-pull-up', undefined);

    await migratePullUpSlugs({ dryRun: false });

    const d2Set = await SetLog.findOne({ sessionId: d2._id }).lean();
    const d5Set = await SetLog.findOne({ sessionId: d5._id }).lean();
    expect(d2Set?.exercise).toBe('weighted-pull-up');
    expect(d5Set?.exercise).toBe('pull-up-bw');
  });

  // ── 7. Ghost slug `pull-up` sets ─────────────────────────────────────────

  it('sets under ghost slug "pull-up" are migrated: load > 0 → weighted, else → pull-up-bw', async () => {
    const d2 = await makeSession('D2', '2026-11-10');
    const d5 = await makeSession('D5', '2026-11-11');

    await makeSet(d2._id, 'pull-up', 5); // ghost slug, weighted session
    await makeSet(d5._id, 'pull-up', undefined); // ghost slug, BW session

    await migratePullUpSlugs({ dryRun: false });

    const wSet = await SetLog.findOne({ sessionId: d2._id }).lean();
    const bwSet = await SetLog.findOne({ sessionId: d5._id }).lean();
    expect(wSet?.exercise).toBe('weighted-pull-up');
    expect(bwSet?.exercise).toBe('pull-up-bw');
  });

  // ── 8. Already-correct slugs are not double-counted ──────────────────────

  it('sets already correctly keyed (pull-up-bw in D5) are not modified again', async () => {
    const sess = await makeSession('D5', '2026-11-15');
    await makeSet(sess._id, 'pull-up-bw', undefined); // already correct

    const result = await migratePullUpSlugs({ dryRun: false });

    // Already correct → should not appear in migration counts
    expect(result.toWeighted).toBe(0);
    expect(result.toBW).toBe(0);

    const s = await SetLog.findOne({ sessionId: sess._id }).lean();
    expect(s?.exercise).toBe('pull-up-bw');
  });

  // ── 9. Ambiguous sets (skipped, no planDayKey, no load info) → review log ─

  it('skipped sets with no load in unknown-day session are classified as BW (load ≤ 0)', async () => {
    const sess = await makeSession('UNKNOWN-DAY', '2026-11-20');
    await SetLog.create({
      sessionId: sess._id,
      exercise: 'weighted-pull-up',
      setIndex: 1,
      load: undefined,
      loadUnit: 'perHand',
      reps: 5,
      rir: 1,
      isWarmup: false,
      status: 'skipped',
      clientId: uid('skip'),
      updatedAt: new Date(),
    });

    const result = await migratePullUpSlugs({ dryRun: false });
    // No load, unknown day → classified as BW
    expect(result.toBW).toBe(1);
  });
});
