import { Settings } from '../models/Settings.js';
import {
  alternatives,
  checkExercise,
  checkSessionEdit,
  replacementAccess,
} from '../services/replacements.js';
import { performedPlan, scheduledDays, shiftDateIST, trainingSchedule } from '@fitness-app/shared';
import { prescriptionSchema, validGymDay } from './plan.js';
import { Router } from 'express';
import { z } from 'zod';
import {
  apiValidation,
  compatibleSkipOptions,
  integer,
  skipOptionsError,
  timestamp,
} from '../validation.js';
import { Types } from 'mongoose';
import {
  getWeekRange,
  getDayKeyFromDate,
  getTodayDateIST,
  type PlanDayKey,
  type ISessionExerciseEntry,
} from '@fitness-app/shared';
import { requireAuth } from '../middleware/auth.js';
import { Session } from '../models/Session.js';
import { SetLog } from '../models/SetLog.js';
import { PlanDay } from '../models/PlanDay.js';
import { IdentityError, insertSession, resolveSession } from '../services/recordIdentity.js';
import { computeLastSetsByExercise, withSessionSummaries } from '../services/sessionHelper.js';
import { analyticsStatus, completedFilter } from '../services/workoutHistory.js';
import { purgeSoftDeletedRecords } from '../services/purgeService.js';

export const sessionsRouter = Router();

// ─── Helpers ────────────────────────────────────────────────────────────────

function getParam(param: unknown): string {
  return typeof param === 'string' ? param : '';
}

const ALL_PLAN_KEYS: PlanDayKey[] = ['D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7'];

/**
 * Shifts the rest of the week by one day starting the day after skipDate.
 */
export async function shiftRestOfWeekByOneDay(
  skipDate: string,
  skippedPlanDayKey: string,
): Promise<void> {
  const { weekEnd } = getWeekRange(skipDate);
  const block = trainingSchedule(
    await Settings.findOne().select('block.start block.bars block.pike training').lean(),
  );
  const [sy, sm, sd] = skipDate.split('-').map(Number);
  const skipD = new Date(Date.UTC(sy ?? 2026, (sm ?? 1) - 1, sd ?? 1, 12, 0, 0));
  const [ey, em, ed] = weekEnd.split('-').map(Number);
  const endD = new Date(Date.UTC(ey ?? 2026, (em ?? 1) - 1, ed ?? 1, 12, 0, 0));

  const skippedIndex = ALL_PLAN_KEYS.indexOf(skippedPlanDayKey as PlanDayKey);
  const startIndex = skippedIndex >= 0 ? skippedIndex : 0;

  let currentKeyIdx = startIndex;
  const currentD = new Date(skipD);
  currentD.setUTCDate(currentD.getUTCDate() + 1);

  while (currentD <= endD) {
    const nextDateStr = currentD.toISOString().slice(0, 10);
    const assignedKey = ALL_PLAN_KEYS[currentKeyIdx] ?? 'D7';
    currentKeyIdx = Math.min(currentKeyIdx + 1, ALL_PLAN_KEYS.length - 1);

    const prescription = scheduledDays(block, nextDateStr)?.find((d) => d.key === assignedKey);
    if (prescription?.program === 'gym') break;
    const existing = await Session.findOne({ date: nextDateStr, deletedAt: { $exists: false } });
    if (!existing) {
      await Session.create({
        date: nextDateStr,
        planDayKey: assignedKey,
        prescription,
        status: 'planned',
      });
    } else if (
      existing.status === 'planned' &&
      !existing.startedAt &&
      !existing.finishedAt &&
      (!existing.prescription || existing.prescription.program === prescription?.program)
    ) {
      await Session.updateOne(
        {
          _id: existing._id,
          status: 'planned',
          startedAt: null,
          finishedAt: null,
          deletedAt: null,
          updatedAt: existing.updatedAt ?? null,
        },
        { $set: { planDayKey: assignedKey, prescription } },
      );
    }

    currentD.setUTCDate(currentD.getUTCDate() + 1);
  }
}

// ─── Zod schemas ────────────────────────────────────────────────────────────

export const skipReasonEnum = z.enum([
  'sick',
  'injury_pain',
  'fatigue_sleep',
  'no_time',
  'travel',
  'equipment',
  'motivation',
  'other',
]);

export const sessionExerciseEntrySchema = z.object({
  exercise: z.string().min(1),
  status: z.enum(['done', 'skipped']),
  skipReason: skipReasonEnum.optional().nullable(),
  skipNote: z.string().optional().nullable(),
  bodyArea: z.string().optional().nullable(),
  severity: integer.min(1).max(5).optional().nullable(),
});

export const createSessionSchema = z
  .object({
    date: z.iso.date('Date must be YYYY-MM-DD'),
    planDayKey: z.string().min(1),
    prescription: prescriptionSchema,
    status: z.enum(['planned', 'in_progress', 'completed', 'skipped']).optional(),
    startedAt: timestamp.optional().nullable(),
    finishedAt: timestamp.optional().nullable(),
    notes: z.string().optional(),
    clientId: z.string().optional(),
    skipReason: skipReasonEnum.optional(),
    skipNote: z.string().optional(),
    bodyArea: z.string().optional(),
    severity: integer.min(1).max(5).optional(),
    multiDayEnd: z.iso.date().optional(),
    shiftRestOfWeek: z.boolean().optional(),
    exercises: z.array(sessionExerciseEntrySchema).optional(),
  })
  .refine(compatibleSkipOptions, skipOptionsError)
  .refine((s) => validGymDay(s.prescription, s.date, s.planDayKey), 'Invalid Gym prescription')
  .refine((s) => !s.shiftRestOfWeek || s.prescription?.program !== 'gym', 'Gym days stay fixed');

async function skipAdditionalDays(
  start: string,
  end: string,
  data: z.infer<typeof updateSessionSchema>,
) {
  const block = trainingSchedule(
    await Settings.findOne().select('block.start block.bars block.pike training').lean(),
  );
  const { skipReason, skipNote, bodyArea, severity, multiDayEnd } = data;
  for (let date = shiftDateIST(start, 1); date <= end; date = shiftDateIST(date, 1)) {
    const planDayKey = getDayKeyFromDate(date);
    const prescription = scheduledDays(block, date)?.find((d) => d.key === planDayKey);
    if (prescription?.program === 'gym' && prescription.kind === 'rest') continue;
    // A previous shift may already have created this date. Keep its routine
    // and identity for Undo or Train Anyway. Never change a started workout.
    const day = { date, deletedAt: { $exists: false } };
    const skipped = { status: 'skipped', skipReason, skipNote, bodyArea, severity, multiDayEnd };
    const planned = await Session.updateOne(
      { ...day, status: 'planned', startedAt: null, finishedAt: null },
      { $set: skipped },
    );
    if (planned.matchedCount) continue;
    await Session.updateOne(
      day,
      {
        $setOnInsert: {
          date,
          createdAt: new Date(),
          updatedAt: new Date(),
          planDayKey,
          prescription,
          ...skipped,
        },
      },
      { upsert: true, timestamps: false },
    );
  }
}
export const updateSessionSchema = z
  .object({
    undoSkip: z.literal(true).optional(),
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    notes: z.string().optional(),
    fatigue: z.number().min(1).max(5).optional(),
    status: z.enum(['planned', 'in_progress', 'completed', 'skipped']).optional(),
    startedAt: timestamp.optional().nullable(),
    finishedAt: timestamp.optional().nullable(),
    planDayKey: z.string().optional(),
    skipReason: skipReasonEnum.optional().nullable(),
    skipNote: z.string().optional().nullable(),
    bodyArea: z.string().optional().nullable(),
    severity: integer.min(1).max(5).optional().nullable(),
    multiDayEnd: z.iso.date().optional().nullable(),
    shiftRestOfWeek: z.boolean().optional(),
    exercises: z.array(sessionExerciseEntrySchema).optional(),
  })
  .refine(compatibleSkipOptions, skipOptionsError);

export const historyQuerySchema = z.object({
  planDay: z.string().optional(),
  exercise: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number<number>().pipe(integer.min(1).max(50)).default(20),
  includeDeleted: z.string().optional(),
});

// ─── GET /sessions — flat array (backward compat, excludes soft-deleted) ────

sessionsRouter.get('/sessions', requireAuth, async (req, res) => {
  try {
    const { from, to } = req.query;
    const filter: Record<string, unknown> = {
      deletedAt: { $exists: false },
    };

    if (from || to) {
      filter['date'] = {};
      if (typeof from === 'string') {
        (filter['date'] as Record<string, string>)['$gte'] = from;
      }
      if (typeof to === 'string') {
        (filter['date'] as Record<string, string>)['$lte'] = to;
      }
    }

    if (req.query['includeActive'] === 'true' && filter.date) {
      filter.$or = [
        { date: filter.date },
        { status: 'in_progress', startedAt: { $type: 'date' }, finishedAt: null },
      ];
      delete filter.date;
    }
    const sessions = await Session.find(filter).sort({ date: -1, startedAt: -1 }).lean();
    res.status(200).json(sessions);
  } catch {
    res.status(500).json({ error: 'Could not load sessions' });
  }
});

// ─── GET /sessions/history — paginated + filtered history ───────────────────
// MUST be registered before /sessions/:id

sessionsRouter.get('/sessions/history', requireAuth, async (req, res) => {
  try {
    const parsed = historyQuerySchema.safeParse(req.query, apiValidation);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid query' });
      return;
    }

    const { planDay, exercise, from, to, cursor, limit, includeDeleted } = parsed.data;
    if (from && to && from > to) {
      res.status(400).json({ error: 'End date precedes start date' });
      return;
    }

    const filter: Record<string, unknown> = {};

    if (includeDeleted !== 'true') {
      filter['deletedAt'] = { $exists: false };
    }

    if (planDay) filter['planDayKey'] = planDay;

    if (from || to) {
      filter['date'] = {};
      if (from) (filter['date'] as Record<string, string>)['$gte'] = from;
      if (to) (filter['date'] as Record<string, string>)['$lte'] = to;
    }

    if (cursor) {
      try {
        const lastId = Buffer.from(cursor, 'base64').toString('utf8');
        filter['_id'] = { $lt: new Types.ObjectId(lastId) };
      } catch {
        res.status(400).json({ error: 'Invalid cursor' });
        return;
      }
    }

    if (exercise) {
      // Session must have at least one non-deleted set for this exercise
      const sessionIds = await SetLog.distinct('sessionId', {
        exercise,
        deletedAt: { $exists: false },
      });
      filter['_id'] = { ...((filter['_id'] as Record<string, unknown>) ?? {}), $in: sessionIds };
    }

    const sessions = await Session.find(filter)
      .sort({ _id: -1 })
      .limit(limit + 1)
      .lean();

    const hasMore = sessions.length > limit;
    const page = hasMore ? sessions.slice(0, limit) : sessions;

    const enriched = await withSessionSummaries(page);

    const nextCursor = hasMore
      ? Buffer.from(String(page[page.length - 1]!._id)).toString('base64')
      : null;

    res.status(200).json({ sessions: enriched, nextCursor });
  } catch {
    res.status(500).json({ error: 'Could not load session history' });
  }
});

// ─── GET /sessions/recycle-bin ───────────────────────────────────────────────

sessionsRouter.get('/sessions/recycle-bin', requireAuth, async (req, res) => {
  try {
    // Purge records older than 30 days before listing
    await purgeSoftDeletedRecords();

    const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const sessions = await Session.find({
      deletedAt: { $exists: true, $gte: cutoff },
    })
      .sort({ deletedAt: -1 })
      .lean();

    const counts = sessions.length
      ? await SetLog.aggregate<{ _id: Types.ObjectId; count: number }>([
          { $match: { sessionId: { $in: sessions.map((s) => s._id) } } },
          { $group: { _id: '$sessionId', count: { $sum: 1 } } },
        ])
      : [];
    const bySession = new Map(counts.map((row) => [String(row._id), row.count]));
    const enriched = sessions.map((s) => ({ ...s, setCount: bySession.get(String(s._id)) ?? 0 }));

    res.status(200).json(enriched);
  } catch {
    res.status(500).json({ error: 'Could not load deleted sessions' });
  }
});

// ─── POST /sessions — create a workout session ──────────────────────────────

sessionsRouter.post('/sessions', requireAuth, async (req, res) => {
  const parsed = createSessionSchema.safeParse(req.body, apiValidation);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' });
    return;
  }

  try {
    // clientId deduplication — idempotent create
    const { clientId } = parsed.data;
    if (clientId !== undefined) {
      const existing = await resolveSession(clientId);
      if (existing && existing.clientId !== clientId)
        throw new IdentityError('Conflicting session ID');
      if (existing) {
        res.status(200).json(existing);
        return;
      }
    }

    // Date must not be in the future (> today IST)
    const today = getTodayDateIST();
    if (parsed.data.date > today) {
      res.status(400).json({ error: 'Session date cannot be in the future' });
      return;
    }

    // Check for duplicate date (warn, don't block)
    const duplicateExists = await Session.exists({
      date: parsed.data.date,
      deletedAt: { $exists: false },
    });

    let startedAtDate: Date | undefined = undefined;
    if (parsed.data.startedAt) {
      startedAtDate = new Date(parsed.data.startedAt);
    } else if (parsed.data.status !== 'skipped' && parsed.data.status !== 'planned') {
      startedAtDate = new Date();
    }

    const sessionPayload: Record<string, unknown> = {
      ...parsed.data,
      status: parsed.data.status ?? 'in_progress',
      startedAt: startedAtDate,
      finishedAt: parsed.data.finishedAt ? new Date(parsed.data.finishedAt) : undefined,
    };

    const session = new Session(sessionPayload);
    if (clientId) {
      session.createdAt = session.updatedAt = new Date();
      if (!(await insertSession(session))) {
        const winner = await resolveSession(clientId);
        if (winner?.clientId !== clientId) throw new IdentityError('Conflicting session ID');
        res.status(200).json(winner);
        return;
      }
    } else {
      await session.save();
    }

    // If whole-day skip with shift requested
    if (parsed.data.status === 'skipped' && parsed.data.shiftRestOfWeek) {
      await shiftRestOfWeekByOneDay(session.date, session.planDayKey);
    }

    // If multi-day skip range requested
    if (
      parsed.data.status === 'skipped' &&
      parsed.data.multiDayEnd &&
      parsed.data.multiDayEnd > session.date
    ) {
      await skipAdditionalDays(session.date, parsed.data.multiDayEnd, parsed.data);
    }

    const key = ALL_PLAN_KEYS.find((day) => day === session.planDayKey);
    const planDay = session.prescription ?? (key ? await PlanDay.findOne({ key }).lean() : null);
    const planSlugs = planDay?.items.map((i) => i.exercise) ?? [];
    const lastSetsByExercise = await computeLastSetsByExercise(
      session._id,
      planSlugs,
      session.prescription?.sourceId,
    );

    const responseBody: Record<string, unknown> = {
      ...session.toObject(),
      sets: [],
      lastSetsByExercise,
    };

    if (duplicateExists) {
      responseBody['warning'] = 'duplicate_date';
    }

    res.status(201).json(responseBody);
  } catch (err) {
    if (err instanceof IdentityError) {
      res.status(400).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'Could not save session' });
  }
});

// ─── GET /sessions/:id — get session with all sets ──────────────────────────

sessionsRouter.get('/sessions/:id', requireAuth, async (req, res) => {
  try {
    const id = getParam(req.params['id']);
    if (!Types.ObjectId.isValid(id)) {
      res.status(400).json({ error: 'Invalid session ID' });
      return;
    }

    const session = await Session.findById(id).lean();
    if (!session) {
      res.status(404).json({ error: 'Session not found' });
      return;
    }

    const includeDeleted = req.query['includeDeleted'] === 'true';
    if (session.deletedAt && !includeDeleted) {
      res.status(404).json({ error: 'Session not found' });
      return;
    }

    const sets = await SetLog.find({ sessionId: session._id, deletedAt: { $exists: false } })
      .sort({ exercise: 1, setIndex: 1 })
      .lean();

    const key = ALL_PLAN_KEYS.find((day) => day === session.planDayKey);
    const planDay = session.prescription ?? (key ? await PlanDay.findOne({ key }).lean() : null);
    const planSlugs = planDay?.items.map((i) => i.exercise) ?? [];
    const setSlugs = sets.map((s) => s.exercise);
    const targetSlugs = Array.from(new Set([...planSlugs, ...setSlugs, ...alternatives(session)]));

    const lastSetsByExercise = await computeLastSetsByExercise(
      session._id,
      targetSlugs,
      session.prescription?.sourceId,
    );

    // Fetch previous session of the same plan day for direct comparison
    const previousSession =
      analyticsStatus(session) === 'completed'
        ? await Session.findOne({
            ...completedFilter,
            'prescription.program': session.prescription?.program ?? null,
            'prescription.name': session.prescription?.name ?? null,
            planDayKey: session.planDayKey,
            date: { $lt: session.date },
          })
            .sort({ date: -1, startedAt: -1 })
            .lean()
        : null;

    let previousSessionSets: unknown[] = [];
    if (previousSession) {
      previousSessionSets = await SetLog.find({
        sessionId: previousSession._id,
        deletedAt: { $exists: false },
      })
        .sort({ exercise: 1, setIndex: 1 })
        .lean();
    }

    res.status(200).json({
      ...session,
      replacementAccess: await replacementAccess(session),
      sets,
      lastSetsByExercise,
      previousSession: previousSession ? { ...previousSession, sets: previousSessionSets } : null,
    });
  } catch {
    res.status(500).json({ error: 'Could not load session' });
  }
});

// ─── PATCH /sessions/:id — update notes, fatigue, completion ────────────────

sessionsRouter.patch('/sessions/:id', requireAuth, async (req, res) => {
  const id = getParam(req.params['id']);
  if (!Types.ObjectId.isValid(id)) {
    res.status(400).json({ error: 'Invalid session ID' });
    return;
  }

  const parsed = updateSessionSchema.safeParse(req.body, apiValidation);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid update payload' });
    return;
  }

  try {
    const updateData: Record<string, unknown> = { ...parsed.data, editedAt: new Date() };
    if (parsed.data.startedAt) {
      updateData['startedAt'] = new Date(parsed.data.startedAt);
    }
    if (parsed.data.finishedAt) {
      updateData['finishedAt'] = new Date(parsed.data.finishedAt);
    } else if (parsed.data.status === 'skipped') {
      updateData['finishedAt'] = new Date();
    }

    const previous = await Session.findOne({ _id: id, deletedAt: { $exists: false } }).lean();
    if (!previous) {
      res.status(404).json({ error: 'Session not found' });
      return;
    }
    if (
      parsed.data.date &&
      (parsed.data.date > getTodayDateIST() || !z.iso.date().safeParse(parsed.data.date).success)
    ) {
      res.status(400).json({ error: 'Invalid session date' });
      return;
    }
    if (parsed.data.shiftRestOfWeek && previous.prescription?.program === 'gym') {
      res.status(400).json({ error: 'Gym days stay fixed' });
      return;
    }
    checkSessionEdit(previous, { ...parsed.data, mapping: req.body.mapping });
    const unset: Record<string, 1> = {};
    delete updateData.undoSkip;
    if (parsed.data.undoSkip) {
      if (previous.status !== 'skipped') {
        res.json(previous);
        return;
      }
      updateData.status =
        previous.beforeSkip?.status ?? (previous.startedAt ? 'in_progress' : 'planned');
      if (previous.beforeSkip?.finishedAt) updateData.finishedAt = previous.beforeSkip.finishedAt;
      else unset.finishedAt = 1;
    } else if (parsed.data.status === 'skipped' && previous.status !== 'skipped') {
      updateData.beforeSkip = {
        status: analyticsStatus(previous) ?? (previous.startedAt ? 'in_progress' : 'planned'),
        finishedAt: previous.finishedAt,
      };
    } else if (parsed.data.status === 'in_progress') {
      updateData.startedAt = previous.startedAt ?? updateData.startedAt ?? new Date();
      if (previous.status === 'skipped') {
        delete updateData.finishedAt;
        unset.finishedAt = 1;
      }
    }
    if (
      parsed.data.undoSkip ||
      parsed.data.status === 'in_progress' ||
      (previous.status === 'skipped' && parsed.data.status === 'planned')
    ) {
      for (const field of [
        'beforeSkip',
        'skipReason',
        'skipNote',
        'bodyArea',
        'severity',
        'multiDayEnd',
        'shiftRestOfWeek',
      ]) {
        delete updateData[field];
        unset[field] = 1;
      }
    }
    const updated = await Session.findOneAndUpdate(
      {
        _id: id,
        deletedAt: { $exists: false },
        updatedAt: previous.updatedAt ?? null,
        'replacements.revision': previous.replacements?.revision ?? null,
      },
      { $set: updateData, $unset: unset },
      { returnDocument: 'after' },
    );

    if (!updated) {
      res.status(404).json({ error: 'Session not found' });
      return;
    }

    if (parsed.data.status === 'skipped' && parsed.data.shiftRestOfWeek) {
      await shiftRestOfWeekByOneDay(updated.date, updated.planDayKey);
    }

    if (
      parsed.data.status === 'skipped' &&
      parsed.data.multiDayEnd &&
      parsed.data.multiDayEnd > updated.date
    ) {
      await skipAdditionalDays(updated.date, parsed.data.multiDayEnd, parsed.data);
    }

    res.status(200).json(updated);
  } catch (err) {
    if (err instanceof IdentityError) {
      res.status(409).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'Could not update session' });
  }
});

// ─── PATCH /sessions/:id/exercises/:slug — skip or unskip an exercise in session ─

const updateExerciseStatusSchema = z.object({
  status: z.enum(['done', 'skipped']),
  skipReason: skipReasonEnum.optional().nullable(),
  skipNote: z.string().optional().nullable(),
  bodyArea: z.string().optional().nullable(),
  severity: integer.min(1).max(5).optional().nullable(),
});

sessionsRouter.patch('/sessions/:id/exercises/:slug', requireAuth, async (req, res) => {
  const id = getParam(req.params['id']);
  const slug = getParam(req.params['slug']);
  if (!Types.ObjectId.isValid(id) || !slug) {
    res.status(400).json({ error: 'Valid session ID and exercise slug are required' });
    return;
  }

  const parsed = updateExerciseStatusSchema.safeParse(req.body, apiValidation);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid payload' });
    return;
  }

  try {
    const session = await Session.findById(id);
    if (!session) {
      res.status(404).json({ error: 'Session not found' });
      return;
    }

    checkExercise(session, slug, req.body.mapping);
    const exercises = session.exercises ? [...session.exercises] : [];
    const existingIndex = exercises.findIndex((e) => e.exercise === slug);

    if (parsed.data.status === 'skipped') {
      const entry: ISessionExerciseEntry = {
        exercise: slug,
        status: 'skipped',
        skipReason: parsed.data.skipReason ?? undefined,
        skipNote: parsed.data.skipNote ?? undefined,
        bodyArea: parsed.data.bodyArea ?? undefined,
        severity: parsed.data.severity ?? undefined,
      };
      if (existingIndex >= 0) {
        exercises[existingIndex] = entry;
      } else {
        exercises.push(entry);
      }
    } else {
      if (existingIndex >= 0) {
        exercises[existingIndex] = {
          exercise: slug,
          status: 'done',
        };
      }
    }

    const saved = await Session.findOneAndUpdate(
      {
        _id: session._id,
        deletedAt: null,
        updatedAt: session.updatedAt ?? null,
        'replacements.revision': session.replacements?.revision ?? null,
      },
      { $set: { exercises, editedAt: new Date() } },
      { returnDocument: 'after', runValidators: true },
    );
    if (!saved) throw new IdentityError('Session changed. Refresh before skipping.');
    res.status(200).json(saved);
  } catch (err) {
    if (err instanceof IdentityError) {
      res.status(409).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'Could not update exercise' });
  }
});

// ─── DELETE /sessions/:id — soft delete session and its sets ────────────────

sessionsRouter.delete('/sessions/:id', requireAuth, async (req, res) => {
  try {
    const id = getParam(req.params['id']);
    if (!Types.ObjectId.isValid(id)) {
      res.status(400).json({ error: 'Invalid session ID' });
      return;
    }

    const session = await Session.findById(id);
    if (!session) {
      res.status(404).json({ error: 'Session not found' });
      return;
    }

    const now = new Date();
    await Session.updateOne({ _id: session._id }, { $set: { deletedAt: now } });
    await SetLog.updateMany(
      { sessionId: session._id, deletedAt: null },
      { $set: { deletedAt: now } },
    );

    res.status(200).json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Could not delete session' });
  }
});

// ─── POST /sessions/:id/duplicate ───────────────────────────────────────────

sessionsRouter.post('/sessions/:id/duplicate', requireAuth, async (req, res) => {
  try {
    const id = getParam(req.params['id']);
    if (!Types.ObjectId.isValid(id)) {
      res.status(400).json({ error: 'Invalid session ID' });
      return;
    }

    const original = await Session.findById(id).lean();
    if (!original || original.deletedAt) {
      res.status(404).json({ error: 'Session not found' });
      return;
    }

    const now = Date.now();
    const today = getTodayDateIST();

    const routine = original.prescription?.program === 'gym' ? performedPlan(original) : undefined;
    const newSession = await Session.create({
      date: today,
      planDayKey: original.planDayKey,
      prescription: routine && {
        key: routine.key,
        kind: routine.kind,
        items: routine.items,
        name: 'Template · ' + original.date,
        program: 'template',
        sourceId: id,
      },
      startedAt: new Date(),
      notes: original.notes,
      clientId: `dup-${String(original._id)}-${now}`,
    });

    const originalSets = await SetLog.find({
      sessionId: original._id,
      deletedAt: { $exists: false },
    }).lean();

    const newSets = await Promise.all(
      originalSets.map((s) =>
        SetLog.create({
          sessionId: newSession._id,
          exercise: s.exercise,
          setIndex: s.setIndex,
          load: s.load,
          loadUnit: s.loadUnit,
          reps: s.reps,
          rir: s.rir,
          isWarmup: s.isWarmup,
          order: s.order,
          clientId: `dup-${s.clientId}-${now}`,
          updatedAt: new Date(),
        }),
      ),
    );

    res.status(201).json({ ...newSession.toObject(), sets: newSets });
  } catch {
    res.status(500).json({ error: 'Could not duplicate session' });
  }
});

// ─── POST /sessions/:id/restore ─────────────────────────────────────────────

sessionsRouter.post('/sessions/:id/restore', requireAuth, async (req, res) => {
  try {
    const id = getParam(req.params['id']);
    if (!Types.ObjectId.isValid(id)) {
      res.status(400).json({ error: 'Invalid session ID' });
      return;
    }

    const session = await Session.findById(id);
    if (!session || !session.deletedAt) {
      res.status(404).json({ error: 'Session not found in recycle bin' });
      return;
    }

    const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    if (session.deletedAt < cutoff) {
      await purgeSoftDeletedRecords();
      res.status(404).json({
        error: 'Session retention period has expired and cannot be restored',
      });
      return;
    }

    await Session.updateOne({ _id: session._id }, { $unset: { deletedAt: '' } });
    await SetLog.updateMany(
      { sessionId: session._id, deletedAt: session.deletedAt },
      { $unset: { deletedAt: '' } },
    );

    const restored = await Session.findById(id).lean();
    res.status(200).json(restored);
  } catch {
    res.status(500).json({ error: 'Could not restore session' });
  }
});
