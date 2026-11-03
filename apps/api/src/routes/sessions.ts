import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { Session } from '../models/Session.js';
import { SetLog } from '../models/SetLog.js';

export const sessionsRouter = Router();

const createSessionSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
  planDayKey: z.string().min(1),
  startedAt: z.string().datetime().or(z.date()).optional(),
  notes: z.string().optional(),
});

const updateSessionSchema = z.object({
  notes: z.string().optional(),
  fatigue: z.number().min(1).max(5).optional(),
  startedAt: z.string().datetime().or(z.date()).optional(),
  finishedAt: z.string().datetime().or(z.date()).optional(),
  planDayKey: z.string().optional(),
});

function getParam(param: unknown): string {
  return typeof param === 'string' ? param : '';
}

// GET /sessions — list sessions with optional date filtering
sessionsRouter.get('/sessions', requireAuth, async (req, res) => {
  try {
    const { from, to } = req.query;
    const filter: Record<string, unknown> = {};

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

// POST /sessions — create a workout session
sessionsRouter.post('/sessions', requireAuth, async (req, res) => {
  const parsed = createSessionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.errors[0]?.message ?? 'Invalid input' });
    return;
  }

  try {
    const session = await Session.create({
      ...parsed.data,
      startedAt: parsed.data.startedAt ? new Date(parsed.data.startedAt) : new Date(),
    });
    res.status(201).json(session);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// GET /sessions/:id — get session with all sets
sessionsRouter.get('/sessions/:id', requireAuth, async (req, res) => {
  try {
    const id = getParam(req.params['id']);
    const session = await Session.findById(id).lean();
    if (!session) {
      res.status(404).json({ error: 'Session not found' });
      return;
    }

    const sets = await SetLog.find({ sessionId: session._id }).sort({ exercise: 1, setIndex: 1 }).lean();
    res.status(200).json({
      ...session,
      sets,
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// PATCH /sessions/:id — update notes, fatigue, completion
sessionsRouter.patch('/sessions/:id', requireAuth, async (req, res) => {
  const id = getParam(req.params['id']);
  const parsed = updateSessionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.errors[0]?.message ?? 'Invalid update payload' });
    return;
  }

  try {
    const updateData: Record<string, unknown> = { ...parsed.data };
    if (parsed.data.startedAt) {
      updateData['startedAt'] = new Date(parsed.data.startedAt);
    }
    if (parsed.data.finishedAt) {
      updateData['finishedAt'] = new Date(parsed.data.finishedAt);
    }

    const updated = await Session.findByIdAndUpdate(
      id,
      { $set: updateData },
      { new: true },
    );

    if (!updated) {
      res.status(404).json({ error: 'Session not found' });
      return;
    }

    res.status(200).json(updated);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// DELETE /sessions/:id — remove session and its sets
sessionsRouter.delete('/sessions/:id', requireAuth, async (req, res) => {
  try {
    const id = getParam(req.params['id']);
    const session = await Session.findByIdAndDelete(id);
    if (!session) {
      res.status(404).json({ error: 'Session not found' });
      return;
    }

    await SetLog.deleteMany({ sessionId: session._id });
    res.status(200).json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});
