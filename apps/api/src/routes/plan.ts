import { Router } from 'express';
import { isDeepStrictEqual } from 'node:util';
import {
  getTodayDateIST,
  gymStart,
  gymEnd,
  gymVersion,
  gymDays,
  trainingWeek,
  type IPlanDay,
  type TrainingSelection,
} from '@fitness-app/shared';
import { z } from 'zod';
import { apiValidation, integer } from '../validation.js';
import { requireAuth } from '../middleware/auth.js';
import { PlanDay } from '../models/PlanDay.js';
import { Settings } from '../models/Settings.js';
import { initializeGymExercises } from '../seed/seedPlan.js';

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
    program: z.enum(['hybrid', 'template', 'gym']),
    version: z.literal(gymVersion).optional(),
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

// Check the submitted snapshot against its original calendar week, never the
// currently selected program. An offline creation can arrive after a switch.
export function validGymDay(day: IPlanDay | undefined, date: unknown, key: unknown) {
  if (day?.program !== 'gym') return true;
  if (typeof date !== 'string' || date < gymStart || date > gymEnd || key !== day.key) return false;
  const expected = gymDays(trainingWeek(gymStart, date)).find((d) => d.key === key);
  return isDeepStrictEqual(day, expected);
}

const selection = z.strictObject({
  program: z.enum(['gym', 'previous', 'original']),
  revision: z
    .int()
    .nonnegative()
    .max(Number.MAX_SAFE_INTEGER - 1),
  confirm: z.literal(true),
});
const empty: TrainingSelection = { revision: 0, choices: [] };
const path = '/settings/training';
planRouter.get(path, requireAuth, async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    res.json((await Settings.findOne().select('training').lean())?.training ?? empty);
  } catch {
    res.status(503).json({ error: 'Training selection unavailable' });
  }
});

planRouter.put(path, requireAuth, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const input = selection.safeParse(req.body);
  if (!input.success)
    return res.status(400).json({ error: 'Check training selection and confirmation' });
  const { program, revision } = input.data;
  const today = getTodayDateIST();
  if (program === 'gym' && today > gymEnd)
    return res.status(400).json({ error: 'This training block has ended' });
  const conflict = () =>
    res.status(409).json({ error: 'Training changed. Review your current plan.' });
  try {
    const current = await Settings.findOne().select('training').lean();
    const prior = current?.training ?? empty;
    if (revision !== prior.revision) return conflict();
    const from = program === 'gym' && today < gymStart ? gymStart : today;
    const choices = prior.choices.filter((c) => c.from < from);
    if ((choices.at(-1)?.program ?? 'previous') !== program) choices.push({ from, program });
    const training: TrainingSelection = { revision: revision + 1, choices };
    if (program === 'gym') await initializeGymExercises();
    const saved = await Settings.findOneAndUpdate(
      {
        _id: current?._id ?? '000000000000000000000007',
        'training.revision': revision || { $exists: false },
      },
      { $set: { training } },
      { upsert: !current, returnDocument: 'after' },
    )
      .select('training')
      .lean();
    if (!saved) return conflict();
    return res.json(saved.training);
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 11000) return conflict();
    return res.status(503).json({ error: 'Could not save training choice' });
  }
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
  } catch {
    res.status(500).json({ error: 'Could not load plan' });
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
  } catch {
    res.status(500).json({ error: 'Could not save plan' });
  }
});
