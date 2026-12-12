import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import jwt from 'jsonwebtoken';
import { app } from '../app.js';
import { connectDb, disconnectDb } from '../db.js';
import { Exercise } from '../models/Exercise.js';
import { PlanDay } from '../models/PlanDay.js';
import { Session } from '../models/Session.js';
import { SetLog } from '../models/SetLog.js';
import { DailyLog } from '../models/DailyLog.js';

/**
 * 8-Week Realistic Cross-Check Fixture (2026-09-28 .. 2026-11-22)
 *
 * Hand-computed expectations:
 * 1. Volume (Week 8: 2026-11-16 .. 2026-11-22):
 *    - Active session on 2026-11-16 logs:
 *      - incline-db-press: 3 working sets @ RIR 1-2 (plus 1 warmup & 1 RIR 3 set excluded) -> 3 chest
 *      - lateral-raise: 2 working sets @ RIR 1 -> 2 side delts
 *      - weighted-pull-up: 3 working sets @ RIR 2 -> 3 lats
 *      - bulgarian-split-squat: 3 working sets @ RIR 1 -> 3 quads
 *    - Soft-deleted session on 2026-11-18 (5 sets) -> excluded
 *    - Total hard sets = 3 + 2 + 3 + 3 = 11.
 *
 * 2. Progression (incline-db-press):
 *    - Latest valid session is 2026-11-16 (3 sets @ 15kg: 11, 10, 10 reps after edit).
 *    - Plan rep range is 10..15. Not all sets hit 15 -> action = 'beat_reps', suggestedLoad = 15.
 *
 * 3. Weight Trend (DailyLog with gaps):
 *    - 2026-11-09..15 (5 entries): 60.0, 60.0, 60.2, 60.2, 60.1 -> avg = 300.5 / 5 = 60.10
 *    - 2026-11-16..22 (4 entries): 60.5, 60.6, 60.6, 60.7 -> avg = 242.4 / 4 = 60.60
 *    - Rate on 2026-11-22 = 60.60 - 60.10 = +0.50 kg/wk (> 0.35 -> 'gaining_fast').
 *
 * 4. Adherence:
 *    - Plan has 3 training days/week (D1 Mon, D2 Wed, D3 Fri).
 *    - Over W1..W8 (up to 2026-11-22, 8 weeks * 3 = 24 planned training days):
 *      - Completed sessions: 22
 *      - Skipped: 1 excused ('sick' on 2026-10-23) + 1 unexcused ('no_time' on 2026-11-06)
 *      - Adherence = 22 / 24 = 91.7% (or 0.92), excused rate = 22 / (24 - 1) = 22 / 23 = 95.7%
 *
 * 5. PRs (incline-db-press):
 *    - W1 (10kg x 12) -> first session (isPR: false)
 *    - W2 (10kg x 15) -> PR (better reps)
 *    - W3 (12.5kg x 10) -> PR (heavier load)
 *    - W4 (12.5kg x 15) -> PR (better reps at 12.5kg)
 *    - W5 (15kg x 12) -> PR (heavier load)
 *    - W6 (15kg x 15) -> PR (maxLoad = 15)
 *    - W8 (15kg x 11 after edit) -> not a PR (15kg x 15 already recorded)
 *    - Soft-deleted 2026-11-18 (20kg) -> excluded, so maxLoad remains 15.
 *
 * 6. Deload:
 *    - W7 latest session (2026-11-13) had incline-db-press=45, lateral-raise=32, weighted-pull-up=24.
 *    - W8 session (2026-11-16, fatigue=4) had incline-db-press=31 (after edit), lateral-raise=24, weighted-pull-up=18.
 *    - 3 exercises dropped total reps AND fatigue >= 4 -> suggestDeload = true.
 */
describe('8-Week Realistic Cross-Check Integration Tests', () => {
  let mongod: MongoMemoryServer;
  const realDate = Date;
  let authToken: string;

  beforeAll(async () => {
    process.env['JWT_SECRET'] = 'test-secret-key-32-characters-long!';
    authToken = jwt.sign({ sub: 'single-user' }, process.env['JWT_SECRET']);

    mongod = await MongoMemoryServer.create();
    await connectDb(mongod.getUri());

    // End of fixture week 8 in IST. Mock Date only, leaving MongoDB timers real.
    vi.setSystemTime(new Date('2026-11-22T12:00:00Z'));

    await Exercise.create([
      {
        slug: 'incline-db-press',
        name: 'Incline DB Press',
        primaryMuscle: 'chest',
        secondaryMuscles: ['triceps'],
        type: 'load',
        increment: 2.5,
      },
      {
        slug: 'lateral-raise',
        name: 'Lateral Raise',
        primaryMuscle: 'side delts',
        secondaryMuscles: [],
        type: 'load',
        increment: 2.5,
      },
      {
        slug: 'weighted-pull-up',
        name: 'Weighted Pull-Up',
        primaryMuscle: 'lats',
        secondaryMuscles: ['biceps'],
        type: 'load',
        increment: 2.5,
      },
      {
        slug: 'bulgarian-split-squat',
        name: 'Bulgarian Split Squat',
        primaryMuscle: 'quads',
        secondaryMuscles: ['glutes'],
        type: 'load',
        increment: 2.5,
      },
    ]);

    await PlanDay.create([
      {
        key: 'D1',
        name: 'Push',
        kind: 'training',
        items: [
          { exercise: 'incline-db-press', sets: 3, repMin: 10, repMax: 15, restSec: 120 },
          { exercise: 'lateral-raise', sets: 2, repMin: 12, repMax: 20, restSec: 90 },
        ],
      },
      {
        key: 'D2',
        name: 'Pull',
        kind: 'training',
        items: [{ exercise: 'weighted-pull-up', sets: 3, repMin: 6, repMax: 10, restSec: 120 }],
      },
      {
        key: 'D3',
        name: 'Legs',
        kind: 'training',
        items: [
          { exercise: 'bulgarian-split-squat', sets: 3, repMin: 8, repMax: 12, restSec: 120 },
        ],
      },
      { key: 'D4', name: 'Rest', kind: 'rest', items: [] },
      { key: 'D5', name: 'Rest', kind: 'rest', items: [] },
      { key: 'D6', name: 'Rest', kind: 'rest', items: [] },
      { key: 'D7', name: 'Rest', kind: 'rest', items: [] },
    ]);

    const addDays = (start: string, days: number) => {
      const [y, m, d] = start.split('-').map(Number);
      const dt = new Date(Date.UTC(y!, m! - 1, d! + days, 12, 0, 0));
      return dt.toISOString().slice(0, 10);
    };

    const weekStarts = [
      '2026-09-28',
      '2026-10-05',
      '2026-10-12',
      '2026-10-19',
      '2026-10-26',
      '2026-11-02',
      '2026-11-09',
      '2026-11-16',
    ];

    const pressSchedule = [
      { load: 10, reps: 12 }, // W1
      { load: 10, reps: 15 }, // W2
      { load: 12.5, reps: 10 }, // W3
      { load: 12.5, reps: 15 }, // W4
      { load: 15, reps: 12 }, // W5
      { load: 15, reps: 15 }, // W6
    ];

    // Seed W1..W6 sessions
    for (let w = 0; w < 6; w++) {
      const mon = weekStarts[w]!;
      const wed = addDays(mon, 2);
      const fri = addDays(mon, 4);

      const sMon = await Session.create({
        date: mon,
        planDayKey: 'D1',
        status: 'completed',
        startedAt: new Date(`${mon}T07:00:00Z`),
        finishedAt: new Date(`${mon}T08:00:00Z`),
      });
      const ps = pressSchedule[w]!;
      for (let i = 1; i <= 3; i++) {
        await SetLog.create({
          sessionId: sMon._id,
          exercise: 'incline-db-press',
          setIndex: i,
          load: ps.load,
          reps: ps.reps,
          rir: 1,
          isWarmup: false,
          clientId: `w${w}-mon-p-${i}`,
          updatedAt: new Date(`${mon}T07:30:00Z`),
        });
      }

      await Session.create({
        date: wed,
        planDayKey: 'D2',
        status: 'completed',
        startedAt: new Date(`${wed}T07:00:00Z`),
        finishedAt: new Date(`${wed}T08:00:00Z`),
      });

      if (w === 3) {
        // W4 Fri excused skip
        await Session.create({
          date: fri,
          planDayKey: 'D3',
          status: 'skipped',
          skipReason: 'sick',
        });
      } else if (w === 5) {
        // W6 Fri unexcused skip
        await Session.create({
          date: fri,
          planDayKey: 'D3',
          status: 'skipped',
          skipReason: 'no_time',
        });
      } else {
        await Session.create({
          date: fri,
          planDayKey: 'D3',
          status: 'completed',
          startedAt: new Date(`${fri}T07:00:00Z`),
          finishedAt: new Date(`${fri}T08:00:00Z`),
        });
      }
    }

    // Seed W7 sessions (Mon, Wed completed; Fri has baseline reps for 3 exercises)
    await Session.create({
      date: '2026-11-09',
      planDayKey: 'D1',
      status: 'completed',
      startedAt: new Date('2026-11-09T07:00:00Z'),
      finishedAt: new Date('2026-11-09T08:00:00Z'),
    });
    await Session.create({
      date: '2026-11-11',
      planDayKey: 'D2',
      status: 'completed',
      startedAt: new Date('2026-11-11T07:00:00Z'),
      finishedAt: new Date('2026-11-11T08:00:00Z'),
    });
    const sW7Fri = await Session.create({
      date: '2026-11-13',
      planDayKey: 'D3',
      status: 'completed',
      startedAt: new Date('2026-11-13T07:00:00Z'),
      finishedAt: new Date('2026-11-13T08:00:00Z'),
    });
    for (let i = 1; i <= 3; i++) {
      await SetLog.create({
        sessionId: sW7Fri._id,
        exercise: 'incline-db-press',
        setIndex: i,
        load: 15,
        reps: 15, // 45 total
        rir: 1,
        isWarmup: false,
        clientId: `w7-fri-p-${i}`,
        updatedAt: new Date('2026-11-13T07:30:00Z'),
      });
      await SetLog.create({
        sessionId: sW7Fri._id,
        exercise: 'weighted-pull-up',
        setIndex: i,
        load: 10,
        reps: 8, // 24 total
        rir: 1,
        isWarmup: false,
        clientId: `w7-fri-pu-${i}`,
        updatedAt: new Date('2026-11-13T07:40:00Z'),
      });
    }
    for (let i = 1; i <= 2; i++) {
      await SetLog.create({
        sessionId: sW7Fri._id,
        exercise: 'lateral-raise',
        setIndex: i,
        load: 7.5,
        reps: 16, // 32 total
        rir: 1,
        isWarmup: false,
        clientId: `w7-fri-lr-${i}`,
        updatedAt: new Date('2026-11-13T07:50:00Z'),
      });
    }

    // Seed W8 sessions: Mon 2026-11-16 (fatigue=4, rep drops), plus Wed/Fri completed
    const sW8MonRes = await request(app)
      .post('/api/v1/sessions')
      .set('Cookie', [`token=${authToken}`])
      .send({ date: '2026-11-16', planDayKey: 'D1', status: 'in_progress', clientId: 'w8-mon' });
    const sW8MonId = sW8MonRes.body._id as string;

    // 3 working incline-db-press sets (10 reps each -> edit set 1 to 11 reps -> total 31 < 45)
    const set1Res = await request(app)
      .post(`/api/v1/sessions/${sW8MonId}/sets`)
      .set('Cookie', [`token=${authToken}`])
      .send({
        exercise: 'incline-db-press',
        setIndex: 1,
        load: 15,
        reps: 10,
        rir: 1,
        isWarmup: false,
        clientId: 'w8-p-1',
      });
    await request(app)
      .patch(`/api/v1/sets/${set1Res.body._id}`)
      .set('Cookie', [`token=${authToken}`])
      .send({ reps: 11 });

    for (let i = 2; i <= 3; i++) {
      await request(app)
        .post(`/api/v1/sessions/${sW8MonId}/sets`)
        .set('Cookie', [`token=${authToken}`])
        .send({
          exercise: 'incline-db-press',
          setIndex: i,
          load: 15,
          reps: 10,
          rir: 2,
          isWarmup: false,
          clientId: `w8-p-${i}`,
        });
    }
    // 1 warmup + 1 RIR 3 set (must NOT count as hard sets)
    await request(app)
      .post(`/api/v1/sessions/${sW8MonId}/sets`)
      .set('Cookie', [`token=${authToken}`])
      .send({
        exercise: 'incline-db-press',
        setIndex: 4,
        load: 10,
        reps: 15,
        rir: 2,
        isWarmup: true,
        clientId: 'w8-p-warmup',
      });
    await request(app)
      .post(`/api/v1/sessions/${sW8MonId}/sets`)
      .set('Cookie', [`token=${authToken}`])
      .send({
        exercise: 'incline-db-press',
        setIndex: 5,
        load: 15,
        reps: 10,
        rir: 3,
        isWarmup: false,
        clientId: 'w8-p-rir3',
      });

    // 2 lateral-raise sets (12 reps each -> 24 < 32)
    for (let i = 1; i <= 2; i++) {
      await request(app)
        .post(`/api/v1/sessions/${sW8MonId}/sets`)
        .set('Cookie', [`token=${authToken}`])
        .send({
          exercise: 'lateral-raise',
          setIndex: i,
          load: 7.5,
          reps: 12,
          rir: 1,
          isWarmup: false,
          clientId: `w8-lr-${i}`,
        });
    }
    // 3 weighted-pull-up sets (6 reps each -> 18 < 24)
    for (let i = 1; i <= 3; i++) {
      await request(app)
        .post(`/api/v1/sessions/${sW8MonId}/sets`)
        .set('Cookie', [`token=${authToken}`])
        .send({
          exercise: 'weighted-pull-up',
          setIndex: i,
          load: 10,
          reps: 6,
          rir: 2,
          isWarmup: false,
          clientId: `w8-pu-${i}`,
        });
    }
    // 3 bulgarian-split-squat sets
    for (let i = 1; i <= 3; i++) {
      await request(app)
        .post(`/api/v1/sessions/${sW8MonId}/sets`)
        .set('Cookie', [`token=${authToken}`])
        .send({
          exercise: 'bulgarian-split-squat',
          setIndex: i,
          load: 12.5,
          reps: 10,
          rir: 1,
          isWarmup: false,
          clientId: `w8-bss-${i}`,
        });
    }

    await request(app)
      .patch(`/api/v1/sessions/${sW8MonId}`)
      .set('Cookie', [`token=${authToken}`])
      .send({
        status: 'completed',
        fatigue: 4,
        finishedAt: '2026-11-16T08:00:00.000Z',
      });

    // Create and soft-delete a fake high-load session on 2026-11-18 (must be excluded everywhere)
    const delRes = await request(app)
      .post('/api/v1/sessions')
      .set('Cookie', [`token=${authToken}`])
      .send({ date: '2026-11-18', planDayKey: 'D2', status: 'completed', clientId: 'w8-del' });
    await request(app)
      .post(`/api/v1/sessions/${delRes.body._id}/sets`)
      .set('Cookie', [`token=${authToken}`])
      .send({
        exercise: 'incline-db-press',
        setIndex: 1,
        load: 20,
        reps: 15,
        rir: 1,
        isWarmup: false,
        clientId: 'w8-del-set',
      });
    await request(app)
      .delete(`/api/v1/sessions/${delRes.body._id}`)
      .set('Cookie', [`token=${authToken}`]);

    // Seed DailyLogs with gaps in W7 and W8
    const weights: Array<[string, number]> = [
      ['2026-11-09', 60.0],
      ['2026-11-10', 60.0],
      ['2026-11-12', 60.2],
      ['2026-11-13', 60.2],
      ['2026-11-15', 60.1],
      ['2026-11-16', 60.5],
      ['2026-11-18', 60.6],
      ['2026-11-20', 60.6],
      ['2026-11-22', 60.7],
    ];
    await DailyLog.create(weights.map(([date, weightKg]) => ({ date, weightKg })));
  });

  afterAll(async () => {
    vi.useRealTimers();
    await disconnectDb();
    if (mongod) await mongod.stop();
    expect(Date).toBe(realDate);
  });

  it('matches hand-computed volume, progression, weight trend, PRs, and deload', async () => {
    // 1. Volume (Week 8)
    const volRes = await request(app)
      .get('/api/v1/insights/volume?week=2026-11-16')
      .set('Cookie', [`token=${authToken}`]);
    expect(volRes.status).toBe(200);
    expect(volRes.body.totalHardSets).toBe(11);
    const chest = volRes.body.muscles.find((m: { muscle: string }) => m.muscle === 'chest');
    expect(chest.hardSets).toBe(3);

    // 2. Progression (incline-db-press)
    const progRes = await request(app)
      .get('/api/v1/insights/progression?exercise=incline-db-press')
      .set('Cookie', [`token=${authToken}`]);
    expect(progRes.status).toBe(200);
    expect(progRes.body.action).toBe('beat_reps');
    expect(progRes.body.suggestedLoad).toBe(15);

    // 3. Weight trend
    const weightRes = await request(app)
      .get('/api/v1/insights/weight?from=2026-11-15&to=2026-11-22')
      .set('Cookie', [`token=${authToken}`]);
    expect(weightRes.status).toBe(200);
    const w7End = weightRes.body.points.find((p: { date: string }) => p.date === '2026-11-15');
    const w8End = weightRes.body.points.find((p: { date: string }) => p.date === '2026-11-22');
    expect(w7End.movingAverage).toBeCloseTo(60.1, 2);
    expect(w8End.movingAverage).toBeCloseTo(60.6, 2);
    expect(w8End.weeklyRate).toBeCloseTo(0.5, 2);
    expect(w8End.status).toBe('gaining_fast');

    // 4. PRs (incline-db-press)
    const liftsRes = await request(app)
      .get('/api/v1/insights/lifts?exercise=incline-db-press')
      .set('Cookie', [`token=${authToken}`]);
    expect(liftsRes.status).toBe(200);
    expect(liftsRes.body.maxLoad).toBe(15);
    expect(liftsRes.body.history).toHaveLength(8); // W1..W6 + W7 Fri + W8 Mon (soft-deleted excluded)
    expect(liftsRes.body.history[0].isPR).toBe(false);
    expect(liftsRes.body.history[1].isPR).toBe(false); // 15 reps > 10-rep 1RM cap at same 10kg load
    expect(liftsRes.body.history[2].isPR).toBe(true); // 12.5kg x 10 -> e1RM 16.67
    expect(liftsRes.body.history[7].isPR).toBe(true); // 15kg x 10 -> e1RM 20.0 > 16.67 (W5-W7 were >10 reps)

    // 5. Deload
    const deloadRes = await request(app)
      .get('/api/v1/insights/deload')
      .set('Cookie', [`token=${authToken}`]);
    expect(deloadRes.status).toBe(200);
    expect(deloadRes.body.suggestDeload).toBe(true);
    expect(deloadRes.body.structuredReasons.length).toBeGreaterThanOrEqual(2);
  });

  // Both nine-week windows contain all eight fixture weeks, including Sept 28.
  it.each(['2026-11-22', '2026-11-29'])('matches hand-computed adherence on %s', async (date) => {
    vi.setSystemTime(new Date(`${date}T12:00:00Z`));
    // 6. Adherence (20 completed, 2 skipped [1 excused, 1 unexcused]; soft-deleted excluded)
    const adhRes = await request(app)
      .get('/api/v1/insights/adherence?weeks=9')
      .set('Cookie', [`token=${authToken}`]);
    expect(adhRes.status).toBe(200);
    expect(adhRes.body.completedSessions).toBe(20);
    expect(adhRes.body.plannedSessions).toBe(22);
    expect(adhRes.body.excusedSkips).toBe(1);
    expect(adhRes.body.unexcusedSkips).toBe(1);
    expect(adhRes.body.adherenceRate).toBe(0.91); // round(20/22, 2) = 0.91
    expect(adhRes.body.adherenceExcludingExcused).toBe(0.95); // round(20/21, 2) = 0.95
  });
});
