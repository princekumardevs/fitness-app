import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import jwt from 'jsonwebtoken';
import { app } from '../app.js';
import { connectDb, disconnectDb } from '../db.js';
import { Session } from '../models/Session.js';
import { SetLog } from '../models/SetLog.js';

// ─── helpers ─────────────────────────────────────────────────────────────────

/** Returns a date N days before today (IST) as YYYY-MM-DD. */
function daysAgo(n: number): string {
  const now = new Date();
  const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000 - n * 24 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

// ─── suite ───────────────────────────────────────────────────────────────────

describe('History API', () => {
  let mongod: MongoMemoryServer;
  let authToken: string;

  beforeAll(async () => {
    process.env['JWT_SECRET'] = 'test-secret-key-32-characters-long!';
    authToken = jwt.sign({ sub: 'single-user' }, process.env['JWT_SECRET']);
    mongod = await MongoMemoryServer.create();
    await connectDb(mongod.getUri());
  });

  afterAll(async () => {
    await disconnectDb();
    if (mongod) await mongod.stop();
  });

  // ── 1. GET /sessions (backward compat) ────────────────────────────────────

  it('GET /sessions returns a flat array and excludes soft-deleted sessions', async () => {
    // Create two sessions — one will be soft-deleted
    const keepRes = await request(app)
      .post('/api/v1/sessions')
      .set('Cookie', [`token=${authToken}`])
      .send({ date: daysAgo(10), planDayKey: 'D1', clientId: 'compat-keep-1' });
    expect(keepRes.status).toBe(201);

    const delRes = await request(app)
      .post('/api/v1/sessions')
      .set('Cookie', [`token=${authToken}`])
      .send({ date: daysAgo(9), planDayKey: 'D2', clientId: 'compat-del-1' });
    expect(delRes.status).toBe(201);

    const delId = delRes.body._id as string;
    await request(app)
      .delete(`/api/v1/sessions/${delId}`)
      .set('Cookie', [`token=${authToken}`]);

    const listRes = await request(app)
      .get('/api/v1/sessions')
      .set('Cookie', [`token=${authToken}`]);

    expect(listRes.status).toBe(200);
    expect(Array.isArray(listRes.body)).toBe(true);

    const ids: string[] = listRes.body.map((s: { _id: string }) => s._id);
    expect(ids).toContain(keepRes.body._id);
    expect(ids).not.toContain(delId);
  });

  // ── 2. GET /sessions/history ───────────────────────────────────────────────

  it('GET /sessions/history returns { sessions, nextCursor } shape and excludes deleted', async () => {
    // create a session that will be deleted, verify it doesn't appear
    const dRes = await request(app)
      .post('/api/v1/sessions')
      .set('Cookie', [`token=${authToken}`])
      .send({ date: daysAgo(20), planDayKey: 'D3', clientId: 'hist-del-1' });
    expect(dRes.status).toBe(201);
    await request(app)
      .delete(`/api/v1/sessions/${dRes.body._id as string}`)
      .set('Cookie', [`token=${authToken}`]);

    const res = await request(app)
      .get('/api/v1/sessions/history')
      .set('Cookie', [`token=${authToken}`]);

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('sessions');
    expect(res.body).toHaveProperty('nextCursor');
    expect(Array.isArray(res.body.sessions)).toBe(true);

    const ids: string[] = res.body.sessions.map((s: { _id: string }) => s._id);
    expect(ids).not.toContain(dRes.body._id);
  });

  it('GET /sessions/history cursor pagination works', async () => {
    // Create 25 sessions so we have more than the default page size of 20
    const dates = Array.from({ length: 25 }, (_, i) => daysAgo(100 + i));
    for (let i = 0; i < dates.length; i++) {
      await request(app)
        .post('/api/v1/sessions')
        .set('Cookie', [`token=${authToken}`])
        .send({ date: dates[i], planDayKey: 'D1', clientId: `cursor-sess-${i}` });
    }

    const page1 = await request(app)
      .get('/api/v1/sessions/history?limit=5')
      .set('Cookie', [`token=${authToken}`]);

    expect(page1.status).toBe(200);
    expect(page1.body.sessions).toHaveLength(5);
    expect(page1.body.nextCursor).toBeTruthy();

    const page2 = await request(app)
      .get(`/api/v1/sessions/history?limit=5&cursor=${page1.body.nextCursor as string}`)
      .set('Cookie', [`token=${authToken}`]);

    expect(page2.status).toBe(200);
    expect(page2.body.sessions).toHaveLength(5);

    // No overlap between pages
    const ids1 = new Set(page1.body.sessions.map((s: { _id: string }) => s._id));
    const ids2 = page2.body.sessions.map((s: { _id: string }) => s._id);
    for (const id of ids2) {
      expect(ids1.has(id)).toBe(false);
    }
  });

  it('GET /sessions/history filters by planDay', async () => {
    await request(app)
      .post('/api/v1/sessions')
      .set('Cookie', [`token=${authToken}`])
      .send({ date: daysAgo(201), planDayKey: 'UNIQUE-DAY-XYZ', clientId: 'hist-plan-filter-1' });

    const res = await request(app)
      .get('/api/v1/sessions/history?planDay=UNIQUE-DAY-XYZ')
      .set('Cookie', [`token=${authToken}`]);

    expect(res.status).toBe(200);
    expect(res.body.sessions.length).toBeGreaterThanOrEqual(1);
    for (const s of res.body.sessions as Array<{ planDayKey: string }>) {
      expect(s.planDayKey).toBe('UNIQUE-DAY-XYZ');
    }
  });

  it('GET /sessions/history filters by from/to date', async () => {
    const from = daysAgo(300);
    const to = daysAgo(299);

    await request(app)
      .post('/api/v1/sessions')
      .set('Cookie', [`token=${authToken}`])
      .send({ date: daysAgo(300), planDayKey: 'D1', clientId: 'hist-from-to-1' });

    const res = await request(app)
      .get(`/api/v1/sessions/history?from=${from}&to=${to}`)
      .set('Cookie', [`token=${authToken}`]);

    expect(res.status).toBe(200);
    expect(res.body.sessions.length).toBeGreaterThanOrEqual(1);
    for (const s of res.body.sessions as Array<{ date: string }>) {
      expect(s.date >= from && s.date <= to).toBe(true);
    }
  });

  // ── 3. POST /sessions — idempotent clientId ────────────────────────────────

  it('POST /sessions with same clientId twice returns 200 on second call and no duplicate', async () => {
    const payload = { date: daysAgo(5), planDayKey: 'D1', clientId: 'idem-sess-1' };

    const first = await request(app)
      .post('/api/v1/sessions')
      .set('Cookie', [`token=${authToken}`])
      .send(payload);
    expect(first.status).toBe(201);

    const second = await request(app)
      .post('/api/v1/sessions')
      .set('Cookie', [`token=${authToken}`])
      .send(payload);
    expect(second.status).toBe(200);
    expect(second.body._id).toBe(first.body._id);

    const count = await Session.countDocuments({ clientId: 'idem-sess-1' });
    expect(count).toBe(1);
  });

  // ── 4. POST /sessions — future date validation ─────────────────────────────

  it('POST /sessions with future date returns 400', async () => {
    const future = new Date();
    future.setDate(future.getDate() + 1);
    const futureDate = future.toISOString().slice(0, 10);

    const res = await request(app)
      .post('/api/v1/sessions')
      .set('Cookie', [`token=${authToken}`])
      .send({ date: futureDate, planDayKey: 'D1' });

    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty('error');
  });

  // ── 5. POST /sessions — same-date warning ─────────────────────────────────

  it('POST /sessions on same date returns 201 with warning: duplicate_date on second', async () => {
    const date = daysAgo(50);

    const first = await request(app)
      .post('/api/v1/sessions')
      .set('Cookie', [`token=${authToken}`])
      .send({ date, planDayKey: 'D1', clientId: `dup-date-a-${date}` });
    expect(first.status).toBe(201);

    const second = await request(app)
      .post('/api/v1/sessions')
      .set('Cookie', [`token=${authToken}`])
      .send({ date, planDayKey: 'D2', clientId: `dup-date-b-${date}` });
    expect(second.status).toBe(201);
    expect(second.body.warning).toBe('duplicate_date');
  });

  // ── 6. PATCH /sessions/:id — sets editedAt ────────────────────────────────

  it('PATCH /sessions/:id populates editedAt and allows date change', async () => {
    const createRes = await request(app)
      .post('/api/v1/sessions')
      .set('Cookie', [`token=${authToken}`])
      .send({ date: daysAgo(60), planDayKey: 'D3', clientId: 'patch-edited-1' });
    expect(createRes.status).toBe(201);
    const id = createRes.body._id as string;

    const newDate = daysAgo(61);
    const patchRes = await request(app)
      .patch(`/api/v1/sessions/${id}`)
      .set('Cookie', [`token=${authToken}`])
      .send({ fatigue: 4, date: newDate });

    expect(patchRes.status).toBe(200);
    expect(patchRes.body).toHaveProperty('editedAt');
    expect(patchRes.body.editedAt).toBeTruthy();
    expect(patchRes.body.date).toBe(newDate);
    expect(patchRes.body.fatigue).toBe(4);
  });

  // ── 7. DELETE /sessions/:id — soft delete ─────────────────────────────────

  it('DELETE /sessions/:id soft-deletes: GET returns 404, sets get deletedAt, appears in recycle bin', async () => {
    const sessRes = await request(app)
      .post('/api/v1/sessions')
      .set('Cookie', [`token=${authToken}`])
      .send({ date: daysAgo(70), planDayKey: 'D1', clientId: 'soft-del-sess-1' });
    expect(sessRes.status).toBe(201);
    const sessId = sessRes.body._id as string;

    // Add a set
    const setRes = await request(app)
      .post(`/api/v1/sessions/${sessId}/sets`)
      .set('Cookie', [`token=${authToken}`])
      .send({
        exercise: 'squat',
        setIndex: 1,
        load: 100,
        loadUnit: 'total',
        reps: 5,
        rir: 2,
        isWarmup: false,
        clientId: 'soft-del-set-1',
        updatedAt: new Date().toISOString(),
      });
    expect(setRes.status).toBe(201);

    // Soft delete
    const delRes = await request(app)
      .delete(`/api/v1/sessions/${sessId}`)
      .set('Cookie', [`token=${authToken}`]);
    expect(delRes.status).toBe(200);
    expect(delRes.body).toEqual({ ok: true });

    // GET should return 404
    const getRes = await request(app)
      .get(`/api/v1/sessions/${sessId}`)
      .set('Cookie', [`token=${authToken}`]);
    expect(getRes.status).toBe(404);

    // Session still exists in DB with deletedAt
    const dbSession = await Session.findById(sessId).lean();
    expect(dbSession).not.toBeNull();
    expect(dbSession?.deletedAt).toBeTruthy();

    // Sets have deletedAt
    const dbSet = await SetLog.findOne({ clientId: 'soft-del-set-1' }).lean();
    expect(dbSet?.deletedAt).toBeTruthy();

    // Appears in recycle bin
    const binRes = await request(app)
      .get('/api/v1/sessions/recycle-bin')
      .set('Cookie', [`token=${authToken}`]);
    expect(binRes.status).toBe(200);
    const binIds: string[] = binRes.body.map((s: { _id: string }) => s._id);
    expect(binIds).toContain(sessId);
  });

  // ── 8. GET /sessions/recycle-bin ──────────────────────────────────────────

  it('GET /sessions/recycle-bin excludes sessions deleted more than 30 days ago', async () => {
    // Create a session and manually set deletedAt to 31 days ago
    const oldSess = await Session.create({
      date: daysAgo(400),
      planDayKey: 'D1',
      clientId: 'recycle-old-1',
      startedAt: new Date(),
      deletedAt: new Date(Date.now() - 31 * 24 * 60 * 60 * 1000),
    });

    const binRes = await request(app)
      .get('/api/v1/sessions/recycle-bin')
      .set('Cookie', [`token=${authToken}`]);

    expect(binRes.status).toBe(200);
    const binIds: string[] = binRes.body.map((s: { _id: string }) => s._id);
    expect(binIds).not.toContain(String(oldSess._id));
  });

  // ── 9. POST /sessions/:id/restore ─────────────────────────────────────────

  it('POST /sessions/:id/restore: GET returns 200 and sets no longer have deletedAt', async () => {
    const sessRes = await request(app)
      .post('/api/v1/sessions')
      .set('Cookie', [`token=${authToken}`])
      .send({ date: daysAgo(80), planDayKey: 'D2', clientId: 'restore-sess-1' });
    expect(sessRes.status).toBe(201);
    const sessId = sessRes.body._id as string;

    // Add a set
    await request(app)
      .post(`/api/v1/sessions/${sessId}/sets`)
      .set('Cookie', [`token=${authToken}`])
      .send({
        exercise: 'bench-press',
        setIndex: 1,
        load: 80,
        loadUnit: 'total',
        reps: 8,
        rir: 1,
        isWarmup: false,
        clientId: 'restore-set-1',
        updatedAt: new Date().toISOString(),
      });

    // Soft delete
    await request(app)
      .delete(`/api/v1/sessions/${sessId}`)
      .set('Cookie', [`token=${authToken}`]);

    // Restore
    const restoreRes = await request(app)
      .post(`/api/v1/sessions/${sessId}/restore`)
      .set('Cookie', [`token=${authToken}`]);
    expect(restoreRes.status).toBe(200);

    // GET should work
    const getRes = await request(app)
      .get(`/api/v1/sessions/${sessId}`)
      .set('Cookie', [`token=${authToken}`]);
    expect(getRes.status).toBe(200);

    // Sets should not have deletedAt
    const dbSet = await SetLog.findOne({ clientId: 'restore-set-1' }).lean();
    expect(dbSet?.deletedAt).toBeUndefined();
  });

  // ── 10. POST /sessions/:id/duplicate ──────────────────────────────────────

  it('POST /sessions/:id/duplicate creates new session with same planDayKey and copied sets', async () => {
    const sessRes = await request(app)
      .post('/api/v1/sessions')
      .set('Cookie', [`token=${authToken}`])
      .send({ date: daysAgo(90), planDayKey: 'D4', clientId: 'dup-src-sess-1' });
    expect(sessRes.status).toBe(201);
    const srcId = sessRes.body._id as string;

    // Add two sets
    await request(app)
      .post(`/api/v1/sessions/${srcId}/sets`)
      .set('Cookie', [`token=${authToken}`])
      .send({
        exercise: 'deadlift',
        setIndex: 1,
        load: 120,
        loadUnit: 'total',
        reps: 5,
        rir: 2,
        isWarmup: false,
        clientId: 'dup-src-set-1',
        updatedAt: new Date().toISOString(),
      });

    await request(app)
      .post(`/api/v1/sessions/${srcId}/sets`)
      .set('Cookie', [`token=${authToken}`])
      .send({
        exercise: 'deadlift',
        setIndex: 2,
        load: 130,
        loadUnit: 'total',
        reps: 4,
        rir: 1,
        isWarmup: false,
        clientId: 'dup-src-set-2',
        updatedAt: new Date().toISOString(),
      });

    const dupRes = await request(app)
      .post(`/api/v1/sessions/${srcId}/duplicate`)
      .set('Cookie', [`token=${authToken}`]);

    expect(dupRes.status).toBe(201);
    expect(dupRes.body.planDayKey).toBe('D4');
    expect(dupRes.body._id).not.toBe(srcId);
    expect(Array.isArray(dupRes.body.sets)).toBe(true);
    expect(dupRes.body.sets).toHaveLength(2);

    // New sets have different clientIds
    const newClientIds: string[] = dupRes.body.sets.map((s: { clientId: string }) => s.clientId);
    expect(newClientIds).not.toContain('dup-src-set-1');
    expect(newClientIds).not.toContain('dup-src-set-2');
  });

  // ── 11. DELETE /sets/:id — soft delete ────────────────────────────────────

  it('DELETE /sets/:id soft-deletes: set gets deletedAt and is hidden from GET session/:id', async () => {
    const sessRes = await request(app)
      .post('/api/v1/sessions')
      .set('Cookie', [`token=${authToken}`])
      .send({ date: daysAgo(110), planDayKey: 'D1', clientId: 'set-soft-del-sess-1' });
    expect(sessRes.status).toBe(201);
    const sessId = sessRes.body._id as string;

    const setRes = await request(app)
      .post(`/api/v1/sessions/${sessId}/sets`)
      .set('Cookie', [`token=${authToken}`])
      .send({
        exercise: 'ohp',
        setIndex: 1,
        load: 50,
        loadUnit: 'total',
        reps: 8,
        rir: 2,
        isWarmup: false,
        clientId: 'set-soft-del-1',
        updatedAt: new Date().toISOString(),
      });
    expect(setRes.status).toBe(201);
    const setId = setRes.body._id as string;

    const delSetRes = await request(app)
      .delete(`/api/v1/sets/${setId}`)
      .set('Cookie', [`token=${authToken}`]);
    expect(delSetRes.status).toBe(200);
    expect(delSetRes.body).toEqual({ ok: true });

    // Set has deletedAt in DB
    const dbSet = await SetLog.findById(setId).lean();
    expect(dbSet?.deletedAt).toBeTruthy();

    // GET session does not include the deleted set
    const sessGetRes = await request(app)
      .get(`/api/v1/sessions/${sessId}`)
      .set('Cookie', [`token=${authToken}`]);
    expect(sessGetRes.status).toBe(200);
    const setIds: string[] = sessGetRes.body.sets.map((s: { _id: string }) => s._id);
    expect(setIds).not.toContain(setId);
  });

  // ── 12. POST /sets/:id/restore ────────────────────────────────────────────

  it('POST /sets/:id/restore: set is visible again in session', async () => {
    const sessRes = await request(app)
      .post('/api/v1/sessions')
      .set('Cookie', [`token=${authToken}`])
      .send({ date: daysAgo(120), planDayKey: 'D1', clientId: 'set-restore-sess-1' });
    expect(sessRes.status).toBe(201);
    const sessId = sessRes.body._id as string;

    const setRes = await request(app)
      .post(`/api/v1/sessions/${sessId}/sets`)
      .set('Cookie', [`token=${authToken}`])
      .send({
        exercise: 'curl',
        setIndex: 1,
        load: 15,
        loadUnit: 'perHand',
        reps: 12,
        rir: 2,
        isWarmup: false,
        clientId: 'set-restore-1',
        updatedAt: new Date().toISOString(),
      });
    expect(setRes.status).toBe(201);
    const setId = setRes.body._id as string;

    await request(app)
      .delete(`/api/v1/sets/${setId}`)
      .set('Cookie', [`token=${authToken}`]);

    const restoreRes = await request(app)
      .post(`/api/v1/sets/${setId}/restore`)
      .set('Cookie', [`token=${authToken}`]);
    expect(restoreRes.status).toBe(200);
    expect(restoreRes.body.deletedAt).toBeUndefined();

    const sessGetRes = await request(app)
      .get(`/api/v1/sessions/${sessId}`)
      .set('Cookie', [`token=${authToken}`]);
    expect(sessGetRes.status).toBe(200);
    const setIds: string[] = sessGetRes.body.sets.map((s: { _id: string }) => s._id);
    expect(setIds).toContain(setId);
  });

  // ── 13. PATCH /sessions/:id/reorder ───────────────────────────────────────

  it('PATCH /sessions/:id/reorder updates the order field on sets', async () => {
    const sessRes = await request(app)
      .post('/api/v1/sessions')
      .set('Cookie', [`token=${authToken}`])
      .send({ date: daysAgo(130), planDayKey: 'D1', clientId: 'reorder-sess-1' });
    expect(sessRes.status).toBe(201);
    const sessId = sessRes.body._id as string;

    const setA = await request(app)
      .post(`/api/v1/sessions/${sessId}/sets`)
      .set('Cookie', [`token=${authToken}`])
      .send({
        exercise: 'lat-pulldown',
        setIndex: 1,
        load: 60,
        loadUnit: 'total',
        reps: 10,
        rir: 2,
        isWarmup: false,
        clientId: 'reorder-set-a',
        updatedAt: new Date().toISOString(),
      });
    const setB = await request(app)
      .post(`/api/v1/sessions/${sessId}/sets`)
      .set('Cookie', [`token=${authToken}`])
      .send({
        exercise: 'lat-pulldown',
        setIndex: 2,
        load: 65,
        loadUnit: 'total',
        reps: 8,
        rir: 1,
        isWarmup: false,
        clientId: 'reorder-set-b',
        updatedAt: new Date().toISOString(),
      });

    const idA = setA.body._id as string;
    const idB = setB.body._id as string;

    // Reverse order: B first, then A
    const reorderRes = await request(app)
      .patch(`/api/v1/sessions/${sessId}/reorder`)
      .set('Cookie', [`token=${authToken}`])
      .send({ exercise: 'lat-pulldown', order: [idB, idA] });

    expect(reorderRes.status).toBe(200);
    expect(reorderRes.body).toEqual({ ok: true });

    const docA = await SetLog.findById(idA).lean();
    const docB = await SetLog.findById(idB).lean();
    expect(docB?.order).toBe(0);
    expect(docA?.order).toBe(1);
  });

  // ── 14. Zod validation on sets ────────────────────────────────────────────

  it('Zod validation: reps > 100 returns 400', async () => {
    const sessRes = await request(app)
      .post('/api/v1/sessions')
      .set('Cookie', [`token=${authToken}`])
      .send({ date: daysAgo(140), planDayKey: 'D1', clientId: 'zod-sess-reps' });
    const sessId = sessRes.body._id as string;

    const res = await request(app)
      .post(`/api/v1/sessions/${sessId}/sets`)
      .set('Cookie', [`token=${authToken}`])
      .send({
        exercise: 'pushup',
        setIndex: 1,
        reps: 101,
        rir: 0,
        isWarmup: false,
        clientId: 'zod-reps-1',
        updatedAt: new Date().toISOString(),
      });

    expect(res.status).toBe(400);
  });

  it('Zod validation: load > 200 returns 400', async () => {
    const sessRes = await request(app)
      .post('/api/v1/sessions')
      .set('Cookie', [`token=${authToken}`])
      .send({ date: daysAgo(141), planDayKey: 'D1', clientId: 'zod-sess-load' });
    const sessId = sessRes.body._id as string;

    const res = await request(app)
      .post(`/api/v1/sessions/${sessId}/sets`)
      .set('Cookie', [`token=${authToken}`])
      .send({
        exercise: 'squat',
        setIndex: 1,
        load: 201,
        loadUnit: 'total',
        reps: 5,
        rir: 2,
        isWarmup: false,
        clientId: 'zod-load-1',
        updatedAt: new Date().toISOString(),
      });

    expect(res.status).toBe(400);
  });

  it('Zod validation: rir > 5 returns 400', async () => {
    const sessRes = await request(app)
      .post('/api/v1/sessions')
      .set('Cookie', [`token=${authToken}`])
      .send({ date: daysAgo(142), planDayKey: 'D1', clientId: 'zod-sess-rir' });
    const sessId = sessRes.body._id as string;

    const res = await request(app)
      .post(`/api/v1/sessions/${sessId}/sets`)
      .set('Cookie', [`token=${authToken}`])
      .send({
        exercise: 'squat',
        setIndex: 1,
        load: 100,
        loadUnit: 'total',
        reps: 5,
        rir: 6,
        isWarmup: false,
        clientId: 'zod-rir-1',
        updatedAt: new Date().toISOString(),
      });

    expect(res.status).toBe(400);
  });

  // ── 15. computeSessionSummary ──────────────────────────────────────────────

  it('GET /sessions/history includes durationMin, totalHardSets, hasPR on enriched sessions', async () => {
    const startedAt = new Date(Date.now() - 65 * 60 * 1000).toISOString(); // 65 min ago
    const finishedAt = new Date().toISOString();

    const sessRes = await request(app)
      .post('/api/v1/sessions')
      .set('Cookie', [`token=${authToken}`])
      .send({
        date: daysAgo(150),
        planDayKey: 'D1',
        clientId: 'summary-sess-1',
        startedAt,
      });
    expect(sessRes.status).toBe(201);
    const sessId = sessRes.body._id as string;

    // Set finishedAt via PATCH
    await request(app)
      .patch(`/api/v1/sessions/${sessId}`)
      .set('Cookie', [`token=${authToken}`])
      .send({ finishedAt });

    // Add two hard working sets (rir <= 2, not warmup)
    await request(app)
      .post(`/api/v1/sessions/${sessId}/sets`)
      .set('Cookie', [`token=${authToken}`])
      .send({
        exercise: 'summary-exercise',
        setIndex: 1,
        load: 100,
        loadUnit: 'total',
        reps: 5,
        rir: 1,
        isWarmup: false,
        clientId: 'summary-set-1',
        updatedAt: new Date().toISOString(),
      });

    await request(app)
      .post(`/api/v1/sessions/${sessId}/sets`)
      .set('Cookie', [`token=${authToken}`])
      .send({
        exercise: 'summary-exercise',
        setIndex: 2,
        load: 110,
        loadUnit: 'total',
        reps: 4,
        rir: 0,
        isWarmup: false,
        clientId: 'summary-set-2',
        updatedAt: new Date().toISOString(),
      });

    const historyRes = await request(app)
      .get('/api/v1/sessions/history')
      .set('Cookie', [`token=${authToken}`]);

    expect(historyRes.status).toBe(200);

    const target = (
      historyRes.body.sessions as Array<{
        _id: string;
        durationMin: number | null;
        totalHardSets: number;
        hasPR: boolean;
      }>
    ).find((s) => s._id === sessId);

    expect(target).toBeDefined();
    expect(target?.durationMin).toBeGreaterThan(0);
    expect(target?.totalHardSets).toBe(2);
    expect(typeof target?.hasPR).toBe('boolean');
  });

  // ── 16. Soft delete excluded from computeLastSetsByExercise ───────────────

  it('Soft-deleted sets do not appear in lastSetsByExercise', async () => {
    const priorDate = daysAgo(160);
    const activeDate = daysAgo(155);

    // Prior session with two sets for 'lse-exercise'
    const priorRes = await request(app)
      .post('/api/v1/sessions')
      .set('Cookie', [`token=${authToken}`])
      .send({ date: priorDate, planDayKey: 'D1', clientId: 'lse-prior-sess-1' });
    expect(priorRes.status).toBe(201);
    const priorId = priorRes.body._id as string;

    const setToKeep = await request(app)
      .post(`/api/v1/sessions/${priorId}/sets`)
      .set('Cookie', [`token=${authToken}`])
      .send({
        exercise: 'lse-exercise',
        setIndex: 1,
        load: 50,
        loadUnit: 'total',
        reps: 10,
        rir: 2,
        isWarmup: false,
        clientId: 'lse-set-keep',
        updatedAt: new Date().toISOString(),
      });
    const setToDelete = await request(app)
      .post(`/api/v1/sessions/${priorId}/sets`)
      .set('Cookie', [`token=${authToken}`])
      .send({
        exercise: 'lse-exercise',
        setIndex: 2,
        load: 55,
        loadUnit: 'total',
        reps: 8,
        rir: 1,
        isWarmup: false,
        clientId: 'lse-set-del',
        updatedAt: new Date().toISOString(),
      });

    // Soft delete the second set
    await request(app)
      .delete(`/api/v1/sets/${setToDelete.body._id as string}`)
      .set('Cookie', [`token=${authToken}`]);

    // Active session
    const activeRes = await request(app)
      .post('/api/v1/sessions')
      .set('Cookie', [`token=${authToken}`])
      .send({ date: activeDate, planDayKey: 'D1', clientId: 'lse-active-sess-1' });
    expect(activeRes.status).toBe(201);
    const activeId = activeRes.body._id as string;

    const sessDetail = await request(app)
      .get(`/api/v1/sessions/${activeId}`)
      .set('Cookie', [`token=${authToken}`]);
    expect(sessDetail.status).toBe(200);

    const lse = sessDetail.body.lastSetsByExercise?.['lse-exercise'];
    // If present, deleted set should not be in the sets array
    if (lse) {
      const lseIds: string[] = lse.sets.map((s: { _id: string }) => s._id);
      expect(lseIds).not.toContain(setToDelete.body._id);
      expect(lseIds).toContain(setToKeep.body._id);
    }
  });
});
