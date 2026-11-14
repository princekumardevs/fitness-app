import { Router } from 'express';
import { z } from 'zod';
import { Types } from 'mongoose';
import { requireAuth } from '../middleware/auth.js';
import { Session } from '../models/Session.js';
import { SetLog } from '../models/SetLog.js';
import { PlanDay } from '../models/PlanDay.js';
import { computeLastSetsByExercise, computeSessionSummary } from '../services/sessionHelper.js';

export const sessionsRouter = Router();

// ─── Helpers ────────────────────────────────────────────────────────────────

function getParam(param: unknown): string {
  return typeof param === 'string' ? param : '';
}

/** Returns today's date as YYYY-MM-DD in IST (UTC+5:30). */
function todayIST(): string {
  const now = new Date();
  const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

// ─── Zod schemas ────────────────────────────────────────────────────────────

export const createSessionSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
  planDayKey: z.string().min(1),
  startedAt: z.string().datetime().or(z.date()).optional(),
  notes: z.string().optional(),
  clientId: z.string().optional(),
});

export const updateSessionSchema = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  notes: z.string().optional(),
  fatigue: z.number().min(1).max(5).optional(),
  startedAt: z.string().datetime().or(z.date()).optional(),
  finishedAt: z.string().datetime().or(z.date()).optional(),
  planDayKey: z.string().optional(),
});

export const historyQuerySchema = z.object({
  planDay: z.string().optional(),
  exercise: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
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

    const sessions = await Session.find(filter).sort({ date: -1, startedAt: -1 }).lean();
    res.status(200).json(sessions);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// ─── GET /sessions/history — paginated + filtered history ───────────────────
// MUST be registered before /sessions/:id

sessionsRouter.get('/sessions/history', requireAuth, async (req, res) => {
  try {
    const parsed = historyQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.errors[0]?.message ?? 'Invalid query' });
      return;
    }

    const { planDay, exercise, from, to, cursor, limit, includeDeleted } = parsed.data;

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

    const enriched = await Promise.all(
      page.map(async (s) => {
        const summary = await computeSessionSummary(s._id);
        return { ...s, ...summary };
      }),
    );

    const nextCursor = hasMore
      ? Buffer.from(String(page[page.length - 1]!._id)).toString('base64')
      : null;

    res.status(200).json({ sessions: enriched, nextCursor });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// ─── GET /sessions/recycle-bin ───────────────────────────────────────────────

sessionsRouter.get('/sessions/recycle-bin', requireAuth, async (req, res) => {
  try {
    const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const sessions = await Session.find({
      deletedAt: { $exists: true, $gte: cutoff },
    })
      .sort({ deletedAt: -1 })
      .lean();

    const enriched = await Promise.all(
      sessions.map(async (s) => {
        const setCount = await SetLog.countDocuments({ sessionId: s._id });
        return { ...s, setCount };
      }),
    );

    res.status(200).json(enriched);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// ─── POST /sessions — create a workout session ──────────────────────────────

sessionsRouter.post('/sessions', requireAuth, async (req, res) => {
  const parsed = createSessionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.errors[0]?.message ?? 'Invalid input' });
    return;
  }

  try {
    // clientId deduplication — idempotent create
    if (parsed.data.clientId) {
      const existing = await Session.findOne({ clientId: parsed.data.clientId }).lean();
      if (existing) {
        res.status(200).json(existing);
        return;
      }
    }

    // Date must not be in the future (> today IST)
    const today = todayIST();
    if (parsed.data.date > today) {
      res.status(400).json({ error: 'Session date cannot be in the future' });
      return;
    }

    // Check for duplicate date (warn, don't block)
    const duplicateExists = await Session.exists({
      date: parsed.data.date,
      deletedAt: { $exists: false },
    });

    const session = await Session.create({
      ...parsed.data,
      startedAt: parsed.data.startedAt ? new Date(parsed.data.startedAt) : new Date(),
    });

    const planDay = await PlanDay.findOne({ key: session.planDayKey }).lean();
    const planSlugs = planDay?.items.map((i) => i.exercise) ?? [];
    const lastSetsByExercise = await computeLastSetsByExercise(session._id, planSlugs);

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
    res.status(500).json({ error: (err as Error).message });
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

    const planDay = await PlanDay.findOne({ key: session.planDayKey }).lean();
    const planSlugs = planDay?.items.map((i) => i.exercise) ?? [];
    const setSlugs = sets.map((s) => s.exercise);
    const targetSlugs = Array.from(new Set([...planSlugs, ...setSlugs]));

    const lastSetsByExercise = await computeLastSetsByExercise(session._id, targetSlugs);

    // Fetch previous session of the same plan day for direct comparison
    const previousSession = await Session.findOne({
      planDayKey: session.planDayKey,
      date: { $lt: session.date },
      deletedAt: { $exists: false },
    })
      .sort({ date: -1, startedAt: -1 })
      .lean();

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
      sets,
      lastSetsByExercise,
      previousSession: previousSession ? { ...previousSession, sets: previousSessionSets } : null,
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// ─── PATCH /sessions/:id — update notes, fatigue, completion ────────────────

sessionsRouter.patch('/sessions/:id', requireAuth, async (req, res) => {
  const id = getParam(req.params['id']);
  if (!Types.ObjectId.isValid(id)) {
    res.status(400).json({ error: 'Invalid session ID' });
    return;
  }

  const parsed = updateSessionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.errors[0]?.message ?? 'Invalid update payload' });
    return;
  }

  try {
    const updateData: Record<string, unknown> = { ...parsed.data, editedAt: new Date() };
    if (parsed.data.startedAt) {
      updateData['startedAt'] = new Date(parsed.data.startedAt);
    }
    if (parsed.data.finishedAt) {
      updateData['finishedAt'] = new Date(parsed.data.finishedAt);
    }

    const updated = await Session.findByIdAndUpdate(id, { $set: updateData }, { new: true });

    if (!updated) {
      res.status(404).json({ error: 'Session not found' });
      return;
    }

    res.status(200).json(updated);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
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
    await SetLog.updateMany({ sessionId: session._id }, { $set: { deletedAt: now } });

    res.status(200).json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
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
    const today = todayIST();

    const newSession = await Session.create({
      date: today,
      planDayKey: original.planDayKey,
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
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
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
    if (!session) {
      res.status(404).json({ error: 'Session not found' });
      return;
    }

    await Session.updateOne({ _id: session._id }, { $unset: { deletedAt: '' } });
    await SetLog.updateMany({ sessionId: session._id }, { $unset: { deletedAt: '' } });

    const restored = await Session.findById(id).lean();
    res.status(200).json(restored);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});
