import { Router } from 'express';
import { z } from 'zod';
import { Types } from 'mongoose';
import { requireAuth } from '../middleware/auth.js';
import { SetLog } from '../models/SetLog.js';
import { Session } from '../models/Session.js';

export const setsRouter = Router();

const createSetSchema = z.object({
  exercise: z.string().min(1, 'Exercise slug is required'),
  setIndex: z.number().int().min(1),
  load: z.number().optional(),
  loadUnit: z.enum(['perHand', 'total']).default('perHand'),
  reps: z.number().int().min(0).optional(),
  rir: z.number().min(0).max(3).optional(),
  isWarmup: z.boolean().default(false),
  clientId: z.string().min(1, 'clientId is required for idempotency'),
  updatedAt: z.string().datetime().or(z.date()).optional(),
});

const updateSetSchema = z.object({
  exercise: z.string().optional(),
  setIndex: z.number().int().min(1).optional(),
  load: z.number().optional(),
  loadUnit: z.enum(['perHand', 'total']).optional(),
  reps: z.number().int().min(0).optional(),
  rir: z.number().min(0).max(3).optional(),
  isWarmup: z.boolean().optional(),
});

function getParam(param: unknown): string {
  return typeof param === 'string' ? param : '';
}

// POST /sessions/:id/sets — create or idempotently upsert a set
setsRouter.post('/sessions/:id/sets', requireAuth, async (req, res) => {
  const sessionId = getParam(req.params['id']);
  if (!sessionId || !Types.ObjectId.isValid(sessionId)) {
    res.status(400).json({ error: 'Valid session ID is required' });
    return;
  }

  const parsed = createSetSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.errors[0]?.message ?? 'Invalid input' });
    return;
  }

  try {
    const existing = await SetLog.findOne({ clientId: parsed.data.clientId });
    const isNew = !existing;

    const updatedAt = parsed.data.updatedAt ? new Date(parsed.data.updatedAt) : new Date();

    const setLog = await SetLog.findOneAndUpdate(
      { clientId: parsed.data.clientId },
      {
        $set: {
          ...parsed.data,
          sessionId: new Types.ObjectId(sessionId),
          updatedAt,
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );

    res.status(isNew ? 201 : 200).json(setLog);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// PATCH /sets/:id — update a set
setsRouter.patch('/sets/:id', requireAuth, async (req, res) => {
  const id = getParam(req.params['id']);
  if (!id || !Types.ObjectId.isValid(id)) {
    res.status(400).json({ error: 'Valid set ID is required' });
    return;
  }

  const parsed = updateSetSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.errors[0]?.message ?? 'Invalid input' });
    return;
  }

  try {
    const updated = await SetLog.findByIdAndUpdate(
      id,
      {
        $set: {
          ...parsed.data,
          updatedAt: new Date(),
        },
      },
      { new: true },
    );

    if (!updated) {
      res.status(404).json({ error: 'Set not found' });
      return;
    }

    res.status(200).json(updated);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// DELETE /sets/:id — delete a set
setsRouter.delete('/sets/:id', requireAuth, async (req, res) => {
  const id = getParam(req.params['id']);
  if (!id || !Types.ObjectId.isValid(id)) {
    res.status(400).json({ error: 'Valid set ID is required' });
    return;
  }

  try {
    const deleted = await SetLog.findByIdAndDelete(id);
    if (!deleted) {
      res.status(404).json({ error: 'Set not found' });
      return;
    }

    res.status(200).json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// GET /exercises/:slug/last-sets — fetch sets from the most recent session containing this exercise
setsRouter.get('/exercises/:slug/last-sets', requireAuth, async (req, res) => {
  const { slug } = req.params;
  const { beforeDate } = req.query;

  try {
    const sessionFilter: Record<string, unknown> = {};
    if (typeof beforeDate === 'string') {
      sessionFilter['date'] = { $lt: beforeDate };
    }

    // Find sessions before given date sorted by date descending
    const sessions = await Session.find(sessionFilter).sort({ date: -1, startedAt: -1 });

    for (const s of sessions) {
      const sets = await SetLog.find({
        sessionId: s._id,
        exercise: slug,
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
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});
