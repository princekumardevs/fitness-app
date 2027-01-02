import {
  activeSession,
  getDayKeyFromDate,
  getTodayDateIST,
  getWeekRange,
  trainingPeriod,
  trainingSchedule,
  recordedWork,
  scheduledDays,
  scheduledSession,
  type SetStatus,
} from '@fitness-app/shared';
import type { Types } from 'mongoose';
import { z } from 'zod';
import { caloriesConfirmed, DailyLog } from '../models/DailyLog.js';
import { PlanDay } from '../models/PlanDay.js';
import { Session } from '../models/Session.js';
import { SetLog } from '../models/SetLog.js';
import { Settings } from '../models/Settings.js';
import { analyticsStatus } from './workoutHistory.js';

const date = z.iso.date();
const instant = z.iso.datetime();
const count = z.int().nonnegative();
const dayKey = z.enum(['D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7']);
const summary = z.strictObject({
  schemaVersion: z.literal(1),
  source: z.literal('fittrack'),
  scope: z.literal('server_only'),
  generatedAt: instant,
  date,
  block: z
    .strictObject({ program: z.literal('hybrid'), start: date, week: z.int().min(1).max(12) })
    .nullable(),
  workout: z.strictObject({
    plan: z
      .strictObject({
        key: dayKey,
        kind: z.enum(['training', 'rest']),
        name: z.string().max(120),
        program: z.enum(['hybrid', 'template']).nullable(),
      })
      .nullable(),
    state: z.enum(['scheduled', 'in_progress', 'completed', 'rest', 'unknown']),
    reason: z.enum(['skipped', 'no_recorded_work', 'unresolved']).nullable(),
  }),
  week: z.strictObject({
    start: date,
    end: date,
    completedSessions: count,
    trainingDays: count.max(7),
  }),
  latestWeight: z.strictObject({ date, kg: z.number().min(30).max(300) }).nullable(),
  daily: z
    .strictObject({
      date,
      updatedAt: instant.nullable(),
      confirmationAt: instant.nullable(),
      steps: count.max(100000).nullable(),
      sleepHours: z.number().min(0).max(24).nullable(),
      calories: count.max(20000).nullable(),
      proteinG: z.number().min(0).max(1000).nullable(),
      caloriesComplete: z.boolean().nullable(),
    })
    .nullable(),
});

const maxSessions = 200;
const maxTimeMS = 3000;

async function recordedSessions(ids: Types.ObjectId[]) {
  if (!ids.length) return new Set<string>();
  // A positive maximum in a status/warm-up group means some row had work.
  // Keep individual sets in MongoDB; use Activity's predicate on the groups.
  const groups = await SetLog.aggregate<{
    sessionId: Types.ObjectId;
    status?: SetStatus;
    isWarmup: boolean;
    reps?: number;
    seconds?: number;
  }>([
    { $match: { sessionId: { $in: ids }, deletedAt: { $exists: false } } },
    {
      $group: {
        _id: { sessionId: '$sessionId', status: '$status', isWarmup: '$isWarmup' },
        reps: { $max: '$reps' },
        seconds: { $max: '$seconds' },
      },
    },
    {
      $project: {
        _id: 0,
        sessionId: '$_id.sessionId',
        status: '$_id.status',
        isWarmup: '$_id.isWarmup',
        reps: 1,
        seconds: 1,
      },
    },
  ]).option({ maxTimeMS });
  return new Set(groups.filter(recordedWork).map((row) => String(row.sessionId)));
}

export async function loadLifeosSummary(now = new Date()) {
  const today = getTodayDateIST(now);
  const { weekStart, weekEnd } = getWeekRange(today);
  const [settings, daily, weight, sessions] = await Promise.all([
    Settings.findOne()
      .select('-_id block.start block.bars block.pike training')
      .maxTimeMS(maxTimeMS)
      .lean(),
    DailyLog.findOne({ date: today })
      .select(
        '-_id date updatedAt confirmationAt steps sleepHours calories proteinG caloriesComplete confirmedCalories',
      )
      .maxTimeMS(maxTimeMS)
      .lean(),
    DailyLog.findOne({ date: { $lte: today }, weightKg: { $gt: 0 } })
      .sort({ date: -1 })
      .select('-_id date weightKg')
      .maxTimeMS(maxTimeMS)
      .lean(),
    Session.find({ date: { $gte: weekStart, $lte: today }, deletedAt: { $exists: false } })
      .select(
        '_id date planDayKey status startedAt finishedAt prescription.key prescription.name prescription.kind prescription.program',
      )
      .sort({ date: -1, startedAt: -1 })
      .limit(maxSessions + 1)
      .maxTimeMS(maxTimeMS)
      .lean(),
  ]);
  if (sessions.length > maxSessions) throw new Error('Session read limit exceeded');
  const finished = sessions.filter((s) => analyticsStatus(s) === 'completed');
  const evidence = await recordedSessions(finished.map((s) => s._id));
  const completed = finished.filter((s) => evidence.has(String(s._id)));
  const rows = sessions.filter((s) => s.date === today);
  const selected = scheduledSession(rows);
  const schedule = trainingSchedule(settings);
  const { week, program } = trainingPeriod(schedule, today);
  const days = scheduledDays(schedule, today);
  const key = dayKey.parse(selected?.planDayKey ?? getDayKeyFromDate(today));
  // Replacements affect only items. Read the saved header for a shifted or active plan.
  const day =
    selected?.prescription ??
    (days && !selected
      ? days.find((d) => week <= 12 && d.key === key)
      : await PlanDay.findOne({ key }).select('-_id key name kind').maxTimeMS(maxTimeMS).lean());
  const plan = day
    ? {
        key: day.key,
        kind: day.kind,
        name: day.name,
        // v1 understands only Hybrid and Template. Keep the real day and outcome.
        program: 'program' in day && day.program !== 'gym' ? (day.program ?? null) : null,
      }
    : null;

  function outcome() {
    if (selected && activeSession(selected)) return { state: 'in_progress', reason: null };
    if (completed.some((s) => s.date === today)) return { state: 'completed', reason: null };
    if (selected?.status === 'skipped') return { state: 'unknown', reason: 'skipped' };
    if (finished.some((s) => s.date === today))
      return { state: 'unknown', reason: 'no_recorded_work' };
    if (!plan || (rows.length && !selected)) return { state: 'unknown', reason: 'unresolved' };
    return { state: plan.kind === 'rest' ? 'rest' : 'scheduled', reason: null };
  }

  return summary.parse({
    schemaVersion: 1,
    source: 'fittrack',
    scope: 'server_only',
    generatedAt: now.toISOString(),
    date: today,
    block:
      program === 'hybrid' && week >= 1 && week <= 12
        ? { program: 'hybrid', start: schedule.start, week }
        : null,
    workout: { plan, ...outcome() },
    week: {
      start: weekStart,
      end: weekEnd,
      completedSessions: completed.length,
      trainingDays: new Set(completed.map((s) => s.date)).size,
    },
    latestWeight: weight ? { date: weight.date, kg: weight.weightKg } : null,
    daily: daily && {
      date: daily.date,
      updatedAt: daily.updatedAt?.toISOString() ?? null,
      confirmationAt: daily.confirmationAt?.toISOString() ?? null,
      steps: daily.steps ?? null,
      sleepHours: daily.sleepHours ?? null,
      calories: daily.calories ?? null,
      proteinG: daily.proteinG ?? null,
      caloriesComplete: daily.calories == null ? null : caloriesConfirmed(daily),
    },
  });
}
