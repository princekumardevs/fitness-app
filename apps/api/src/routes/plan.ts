import { Router } from 'express';
import { z } from 'zod';
import { apiValidation, integer } from '../validation.js';
import { requireAuth } from '../middleware/auth.js';
import { PlanDay } from '../models/PlanDay.js';

export const planRouter = Router();

const VALID_KEYS = ['D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7'] as const;

const planItemSchema = z.object({
  exercise: z.string().min(1, 'Exercise slug is required'),
  sets: integer.min(1, 'Sets must be at least 1'),
  repMin: integer.min(1, 'Rep minimum must be at least 1'),
  repMax: integer.min(1, 'Rep maximum must be at least 1'),
  restSec: integer.min(0).default(90),
  notes: z.string().optional(),
});

export const prescriptionSchema = z
  .object({
    key: z.enum(VALID_KEYS),
    program: z.enum(['hybrid', 'template']),
    sourceId: z
      .string()
      .regex(/^[a-f\d]{24}$/i)
      .optional(),
    kind: z.enum(['training', 'rest']),
    name: z.string().max(120),
    items: z
      .array(
        planItemSchema.extend({
          skill: z.boolean().optional(),
          perSide: z.boolean().optional(),
          rir: z.string().optional(),
        }),
      )
      .max(100),
  })
  .optional();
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
  const key = VALID_KEYS.find((day) => day === req.params.key);

  if (!key) {
    res.status(404).json({ error: `Invalid plan day key: ${req.params.key}` });
    return;
  }

  const parsed = updatePlanDaySchema.safeParse(req.body, apiValidation);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid plan items' });
    return;
  }

  try {
    const update: { items: typeof parsed.data.items; name?: string } = {
      items: parsed.data.items,
    };
    if (parsed.data.name) {
      update.name = parsed.data.name;
    }

    const updated = await PlanDay.findOneAndUpdate(
      { key },
      { $set: update },
      { returnDocument: 'after' },
    );

    if (!updated) {
      res.status(404).json({ error: `Plan day ${key} not found` });
      return;
    }

    res.status(200).json(updated);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});
