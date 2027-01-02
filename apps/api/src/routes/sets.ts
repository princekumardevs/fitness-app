import { Router } from 'express';
import { gymUnit } from '@fitness-app/shared';
import { z } from 'zod';
import { apiValidation, integer, timestamp } from '../validation.js';
import { Types } from 'mongoose';
import { requireAuth } from '../middleware/auth.js';
import { SetLog } from '../models/SetLog.js';
import { Session } from '../models/Session.js';
import { IdentityError, resolveSet } from '../services/recordIdentity.js';
import { checkSetEdit, insertWorkoutSet } from '../services/replacements.js';

export const setsRouter = Router();

// ─── Zod schemas ────────────────────────────────────────────────────────────

const skipReasonEnum = z.enum([
  'sick',
  'injury_pain',
  'fatigue_sleep',
  'no_time',
  'travel',
  'equipment',
  'motivation',
  'other',
]);

export const createSetSchema = z.object({
  exercise: z.string().min(1, 'Exercise slug is required'),
  setIndex: integer.min(1),
  load: z.number().min(0).max(200).optional(),
  loadUnit: z.enum(['perHand', 'total']).default('perHand'),
  reps: integer.min(1).max(100).optional(),
  seconds: integer.min(1).max(3600).optional(),
  assistance: z.string().max(80).optional(),
  rir: z.number().min(0).max(5).optional(),
  isWarmup: z.boolean().default(false),
  clientId: z.string().min(1, 'clientId is required for idempotency'),
  updatedAt: timestamp.optional(),
  status: z.enum(['done', 'skipped']).default('done'),
  skipReason: skipReasonEnum.optional(),
  skipNote: z.string().optional(),
  bodyArea: z.string().optional(),
  severity: integer.min(1).max(5).optional(),
});

export const updateSetSchema = z.object({
  exercise: z.string().optional(),
  setIndex: integer.min(1).optional(),
  load: z.number().min(0).max(200).optional(),
  loadUnit: z.enum(['perHand', 'total']).optional(),
  reps: integer.min(1).max(100).optional(),
  seconds: integer.min(1).max(3600).optional(),
  assistance: z.string().max(80).optional(),
  rir: z.number().min(0).max(5).optional(),
  isWarmup: z.boolean().optional(),
  status: z.enum(['done', 'skipped']).optional(),
  skipReason: skipReasonEnum.optional().nullable(),
  skipNote: z.string().optional().nullable(),
  bodyArea: z.string().optional().nullable(),
  severity: integer.min(1).max(5).optional().nullable(),
});

export const reorderSchema = z.object({
  exercise: z.string().min(1),
  order: z.array(z.string()),
});

function getParam(param: unknown): string {
  return typeof param === 'string' ? param : '';
}

// ─── POST /sessions/:id/sets — create or idempotently upsert a set ──────────

setsRouter.post('/sessions/:id/sets', requireAuth, async (req, res) => {
  const sessionId = getParam(req.params['id']);
  if (!sessionId || !Types.ObjectId.isValid(sessionId)) {
    res.status(400).json({ error: 'Valid session ID is required' });
    return;
  }

  const parsed = createSetSchema.safeParse(req.body, apiValidation);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' });
    return;
  }

  try {
    const { clientId } = parsed.data;
    const parent = new Types.ObjectId(sessionId);
    const workout = await Session.findOne({ _id: parent, deletedAt: { $exists: false } }).lean();
    if (!workout) {
      throw new IdentityError('Unknown parent session');
    }
    if (workout.prescription?.program === 'gym' && req.body.loadUnit === undefined)
      parsed.data.loadUnit = gymUnit(parsed.data.exercise);
    const updatedAt = parsed.data.updatedAt ? new Date(parsed.data.updatedAt) : new Date();
    let existing = await resolveSet(clientId);
    if (!existing) {
      const last = await SetLog.findOne({
        sessionId: parent,
        exercise: parsed.data.exercise,
        deletedAt: { $exists: false },
      })
        .sort({ order: -1 })
        .lean();
      const candidate = new SetLog({
        ...parsed.data,
        sessionId: parent,
        updatedAt,
        order: (last?.order ?? -1) + 1,
      });
      if (await insertWorkoutSet(workout, candidate, req.body.mapping)) {
        res.status(201).json(candidate);
        return;
      }
      existing = await resolveSet(clientId);
    }
    if (!existing || existing.clientId !== clientId || !existing.sessionId.equals(parent)) {
      throw new IdentityError('Set identity or parent mismatch');
    }
    // Preserve the existing POST-as-upsert behavior for the same parent.
    checkSetEdit(
      workout,
      existing.exercise,
      parsed.data.exercise,
      req.body.mapping,
      parsed.data.loadUnit,
    );
    const updated = await SetLog.findOneAndUpdate(
      { _id: existing._id, sessionId: parent, updatedAt: { $lte: updatedAt } },
      { $set: { ...parsed.data, updatedAt } },
      { returnDocument: 'after' },
    );
    res.status(200).json(updated ?? (await SetLog.findById(existing._id)));
  } catch (err) {
    if (err instanceof IdentityError) {
      res.status(400).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'Could not save set' });
  }
});

// ─── PATCH /sessions/:id/reorder — reorder sets within a session+exercise ───

setsRouter.patch('/sessions/:id/reorder', requireAuth, async (req, res) => {
  const sessionId = getParam(req.params['id']);
  if (!sessionId || !Types.ObjectId.isValid(sessionId)) {
    res.status(400).json({ error: 'Valid session ID is required' });
    return;
  }

  const parsed = reorderSchema.safeParse(req.body, apiValidation);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' });
    return;
  }

  try {
    const { order } = parsed.data;
    const now = new Date();

    await Promise.all(
      order.map((setId, index) => {
        if (!Types.ObjectId.isValid(setId)) return Promise.resolve();
        return SetLog.updateOne(
          { _id: new Types.ObjectId(setId), sessionId, exercise: parsed.data.exercise },
          { $set: { order: index, updatedAt: now } },
        );
      }),
    );

    res.status(200).json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Could not reorder sets' });
  }
});

// ─── PATCH /sets/:id — update a set ─────────────────────────────────────────

setsRouter.patch('/sets/:id', requireAuth, async (req, res) => {
  const id = getParam(req.params['id']);
  if (!id || !Types.ObjectId.isValid(id)) {
    res.status(400).json({ error: 'Valid set ID is required' });
    return;
  }

  const parsed = updateSetSchema.safeParse(req.body, apiValidation);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' });
    return;
  }

  try {
    const row = await SetLog.findById(id).lean();
    if (row) {
      const workout = await Session.findById(row.sessionId).lean();
      if (workout)
        checkSetEdit(
          workout,
          row.exercise,
          parsed.data.exercise,
          req.body.mapping,
          parsed.data.loadUnit,
        );
    }
    const updated = await SetLog.findByIdAndUpdate(
      id,
      {
        $set: {
          ...parsed.data,
          updatedAt: new Date(),
        },
      },
      { returnDocument: 'after' },
    );

    if (!updated) {
      res.status(404).json({ error: 'Set not found' });
      return;
    }

    res.status(200).json(updated);
  } catch (err) {
    if (err instanceof IdentityError) {
      res.status(409).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'Could not update set' });
  }
});

// ─── PATCH /sets/:id/skip — skip a set with reason and details ──────────────

const skipSetSchema = z.object({
  skipReason: skipReasonEnum,
  skipNote: z.string().optional().nullable(),
  bodyArea: z.string().optional().nullable(),
  severity: integer.min(1).max(5).optional().nullable(),
});

setsRouter.patch('/sets/:id/skip', requireAuth, async (req, res) => {
  const id = getParam(req.params['id']);
  if (!id || !Types.ObjectId.isValid(id)) {
    res.status(400).json({ error: 'Valid set ID is required' });
    return;
  }

  const parsed = skipSetSchema.safeParse(req.body, apiValidation);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid skip payload' });
    return;
  }

  try {
    const updated = await SetLog.findByIdAndUpdate(
      id,
      {
        $set: {
          status: 'skipped',
          skipReason: parsed.data.skipReason,
          skipNote: parsed.data.skipNote ?? undefined,
          bodyArea: parsed.data.bodyArea ?? undefined,
          severity: parsed.data.severity ?? undefined,
          updatedAt: new Date(),
        },
      },
      { returnDocument: 'after' },
    );

    if (!updated) {
      res.status(404).json({ error: 'Set not found' });
      return;
    }

    res.status(200).json(updated);
  } catch {
    res.status(500).json({ error: 'Could not skip set' });
  }
});

// ─── PATCH /sets/:id/unskip — unskip a set ─────────────────────────────────

setsRouter.patch('/sets/:id/unskip', requireAuth, async (req, res) => {
  const id = getParam(req.params['id']);
  if (!id || !Types.ObjectId.isValid(id)) {
    res.status(400).json({ error: 'Valid set ID is required' });
    return;
  }

  try {
    const updated = await SetLog.findByIdAndUpdate(
      id,
      {
        $set: {
          status: 'done',
          updatedAt: new Date(),
        },
        $unset: {
          skipReason: 1,
          skipNote: 1,
          bodyArea: 1,
          severity: 1,
        },
      },
      { returnDocument: 'after' },
    );

    if (!updated) {
      res.status(404).json({ error: 'Set not found' });
      return;
    }

    res.status(200).json(updated);
  } catch {
    res.status(500).json({ error: 'Could not undo skipped set' });
  }
});

// ─── DELETE /sets/:id — soft delete a set ───────────────────────────────────

setsRouter.delete('/sets/:id', requireAuth, async (req, res) => {
  const id = getParam(req.params['id']);
  if (!id || !Types.ObjectId.isValid(id)) {
    res.status(400).json({ error: 'Valid set ID is required' });
    return;
  }

  try {
    const updated = await SetLog.findByIdAndUpdate(
      id,
      { $set: { deletedAt: new Date() } },
      { returnDocument: 'after' },
    );

    if (!updated) {
      res.status(404).json({ error: 'Set not found' });
      return;
    }

    res.status(200).json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Could not delete set' });
  }
});

// ─── POST /sets/:id/restore — restore a soft-deleted set ────────────────────

setsRouter.post('/sets/:id/restore', requireAuth, async (req, res) => {
  const id = getParam(req.params['id']);
  if (!id || !Types.ObjectId.isValid(id)) {
    res.status(400).json({ error: 'Valid set ID is required' });
    return;
  }

  try {
    const updated = await SetLog.findByIdAndUpdate(
      id,
      [
        // Set undo follows an acknowledged sync delete. Advance its clock
        // atomically, even when that delete used a client clock ahead of ours.
        // An already restored row must be a no-op on replay.
        {
          $set: {
            updatedAt: {
              $cond: [
                '$deletedAt',
                { $max: ['$$NOW', { $add: ['$deletedAt', 1] }, { $add: ['$updatedAt', 1] }] },
                '$updatedAt',
              ],
            },
          },
        },
        { $unset: 'deletedAt' },
      ],
      { returnDocument: 'after', updatePipeline: true },
    );

    if (!updated) {
      res.status(404).json({ error: 'Set not found' });
      return;
    }

    res.status(200).json(updated);
  } catch {
    res.status(500).json({ error: 'Could not restore set' });
  }
});

// ─── GET /exercises/:slug/last-sets ─────────────────────────────────────────

setsRouter.get('/exercises/:slug/last-sets', requireAuth, async (req, res) => {
  const { slug } = req.params;
  const { beforeDate } = req.query;

  try {
    const sessionFilter: Record<string, unknown> = {
      deletedAt: { $exists: false },
    };
    if (typeof beforeDate === 'string') {
      sessionFilter['date'] = { $lt: beforeDate };
    }

    // Find sessions before given date sorted by date descending
    const sessions = await Session.find(sessionFilter).sort({ date: -1, startedAt: -1 });

    for (const s of sessions) {
      const sets = await SetLog.find({
        sessionId: s._id,
        exercise: slug,
        deletedAt: { $exists: false },
      }).sort({ setIndex: 1 });

      if (sets.length > 0) {
        res.status(200).json({
          sessionId: s._id,
          sessionDate: s.date,
          planDayKey: s.planDayKey,
          sets,
        });
        return;
      }
    }

    res.status(200).json({
      sessionId: null,
      sessionDate: null,
      sets: [],
    });
  } catch {
    res.status(500).json({ error: 'Could not load previous sets' });
  }
});
