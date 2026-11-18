import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../app.js';
import { connectDb, disconnectDb } from '../db.js';
import { Session } from '../models/Session.js';
import { SetLog } from '../models/SetLog.js';
import { purgeSoftDeletedRecords } from '../services/purgeService.js';

describe('30-Day Soft-Delete Purge & Restore Lifecycle', () => {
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

  beforeEach(async () => {
    await Session.deleteMany({});
    await SetLog.deleteMany({});
  });

  it('keeps and restores a session soft-deleted on day 29', async () => {
    const day29Ago = new Date(Date.now() - 29 * 24 * 60 * 60 * 1000);

    const session = await Session.create({
      date: '2026-10-20',
      planDayKey: 'D1',
      deletedAt: day29Ago,
    });

    const set1 = await SetLog.create({
      sessionId: session._id,
      exercise: 'incline-db-press',
      setIndex: 1,
      load: 15,
      loadUnit: 'perHand',
      reps: 12,
      isWarmup: false,
      clientId: 'c-day29-1',
      updatedAt: day29Ago,
      deletedAt: day29Ago,
    });

    // Run purge — day 29 record should NOT be purged
    const purgeResult = await purgeSoftDeletedRecords();
    expect(purgeResult.purgedSessions).toBe(0);
    expect(purgeResult.purgedSets).toBe(0);

    // Call restore endpoint
    const res = await request(app)
      .post(`/api/v1/sessions/${session._id.toString()}/restore`)
      .set('Cookie', `token=${authToken}`);

    expect(res.status).toBe(200);

    // Check DB: deletedAt must be unset on session and its sets
    const dbSession = await Session.findById(session._id);
    expect(dbSession?.deletedAt).toBeUndefined();

    const dbSet = await SetLog.findById(set1._id);
    expect(dbSet?.deletedAt).toBeUndefined();
  });

  it('permanently purges sessions and their sets after day 30 without orphaning sets', async () => {
    const day31Ago = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000);

    const session = await Session.create({
      date: '2026-10-18',
      planDayKey: 'D1',
      deletedAt: day31Ago,
    });

    await SetLog.create({
      sessionId: session._id,
      exercise: 'incline-db-press',
      setIndex: 1,
      load: 15,
      loadUnit: 'perHand',
      reps: 12,
      isWarmup: false,
      clientId: 'c-day31-1',
      updatedAt: day31Ago,
      deletedAt: day31Ago,
    });

    await SetLog.create({
      sessionId: session._id,
      exercise: 'incline-db-press',
      setIndex: 2,
      load: 15,
      loadUnit: 'perHand',
      reps: 10,
      isWarmup: false,
      clientId: 'c-day31-2',
      updatedAt: day31Ago,
      deletedAt: day31Ago,
    });

    // Run purge
    const purgeResult = await purgeSoftDeletedRecords();
    expect(purgeResult.purgedSessions).toBe(1);
    expect(purgeResult.purgedSets).toBe(2);

    // Verify session is permanently deleted
    const dbSession = await Session.findById(session._id);
    expect(dbSession).toBeNull();

    // Verify all child sets are permanently deleted (no orphans)
    const dbSets = await SetLog.find({ sessionId: session._id });
    expect(dbSets).toHaveLength(0);

    // Attempting to restore returns 404
    const res = await request(app)
      .post(`/api/v1/sessions/${session._id.toString()}/restore`)
      .set('Cookie', `token=${authToken}`);

    expect(res.status).toBe(404);
  });

  it('preserves non-deleted active sessions and sets during purge', async () => {
    const day35Ago = new Date(Date.now() - 35 * 24 * 60 * 60 * 1000);

    // Active session created 35 days ago (NOT soft-deleted)
    const activeSession = await Session.create({
      date: '2026-10-14',
      planDayKey: 'D2',
    });

    const activeSet = await SetLog.create({
      sessionId: activeSession._id,
      exercise: 'pull-up',
      setIndex: 1,
      reps: 8,
      isWarmup: false,
      clientId: 'c-active-1',
      updatedAt: day35Ago,
    });

    const purgeResult = await purgeSoftDeletedRecords();
    expect(purgeResult.purgedSessions).toBe(0);
    expect(purgeResult.purgedSets).toBe(0);

    const checkSession = await Session.findById(activeSession._id);
    expect(checkSession).not.toBeNull();

    const checkSet = await SetLog.findById(activeSet._id);
    expect(checkSet).not.toBeNull();
  });
});
