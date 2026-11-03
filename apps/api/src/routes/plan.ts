import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { PlanDay } from '../models/PlanDay.js';

export const planRouter = Router();

const VALID_KEYS = ['D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7'] as const;

const planItemSchema = z.object({
  exercise: z.string().min(1, 'Exercise slug is required'),
  sets: z.number().int().min(1, 'Sets must be at least 1'),
  repMin: z.number().int().min(1, 'Rep minimum must be at least 1'),
  repMax: z.number().int().min(1, 'Rep maximum must be at least 1'),
  restSec: z.number().int().min(0).default(90),
  notes: z.string().optional(),
});

const updatePlanDaySchema = z.object({
  items: z.array(planItemSchema),
  name: z.string().optional(),
});

// GET /plan — all 7 plan days
planRouter.get('/plan', requireAuth, async (_req, res) => {
  try {
    const days = await PlanDay.find().sort({ key: 1 }).lean();
    res.status(200).json(days);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// PUT /plan/:key — replace items of a plan day
planRouter.put('/plan/:key', requireAuth, async (req, res) => {
  const { key } = req.params;

  if (!key || !VALID_KEYS.includes(key as (typeof VALID_KEYS)[number])) {
    res.status(404).json({ error: `Invalid plan day key: ${key}` });
    return;
  }

  const parsed = updatePlanDaySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.errors[0]?.message ?? 'Invalid plan items' });
    return;
  }

  try {
    const update: { items: typeof parsed.data.items; name?: string } = {
      items: parsed.data.items,
    };
    if (parsed.data.name) {
      update.name = parsed.data.name;
    }

    const updated = await PlanDay.findOneAndUpdate({ key }, { $set: update }, { new: true });

    if (!updated) {
      res.status(404).json({ error: `Plan day ${key} not found` });
      return;
    }

    res.status(200).json(updated);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});
