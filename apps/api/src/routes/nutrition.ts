import { isDeepStrictEqual } from 'node:util';
import { Router } from 'express';
import { z } from 'zod';
import { getTodayDateIST, type NutritionGoal } from '@fitness-app/shared';
import { requireAuth } from '../middleware/auth.js';
import { Settings } from '../models/Settings.js';
import { apiValidation } from '../validation.js';

export const nutritionRouter = Router();
const path = '/settings/nutrition';
const initial: NutritionGoal = { version: 1, revision: 0, enabled: false, config: null };
const kcal = z.int().positive().max(20000);
const pct = z.number().min(0).max(0.75);
const rate = z.number().positive().max(20000);
const config = z
  .strictObject({
    acceptedKcal: kcal,
    bounds: z.strictObject({ minKcal: kcal, maxKcal: kcal }),
    strategy: z.strictObject({
      kind: z.literal('lean_bulk'),
      minPct: pct,
      targetPct: pct,
      maxPct: pct,
    }),
    macros: z.strictObject({ proteinPerKg: rate, fatPerKg: rate }),
  })
  .refine(
    ({ acceptedKcal, bounds: { minKcal, maxKcal } }) =>
      minKcal < maxKcal && minKcal <= acceptedKcal && acceptedKcal <= maxKcal,
    'Check calorie limits and target',
  )
  .refine(
    ({ strategy: { minPct, targetPct, maxPct } }) => minPct <= targetPct && targetPct <= maxPct,
    'Check gain thresholds',
  );
const change = z.strictObject({
  version: z.literal(1),
  revision: z.int().nonnegative(),
  enabled: z.boolean(),
  config,
  confirmTarget: z.literal(true),
});

nutritionRouter.get(path, requireAuth, async (_req, res) => {
  try {
    res
      .set('Cache-Control', 'no-store')
      .json((await Settings.findOne().lean())?.nutrition ?? initial);
  } catch {
    res.status(500).json({ error: 'Could not read nutrition settings' });
  }
});

nutritionRouter.put(path, requireAuth, async (req, res) => {
  const input = change.safeParse(req.body, apiValidation);
  if (!input.success) {
    res.status(400).json({ error: input.error.issues[0]?.message ?? 'Invalid nutrition settings' });
    return;
  }
  const { revision, enabled, config } = input.data;
  const conflict = () => res.status(409).json({ error: 'Settings changed. Reload before saving.' });
  try {
    const settings = await Settings.findOne().lean();
    const previous = settings?.nutrition ?? initial;
    if (previous.version !== 1 || previous.revision !== revision) {
      conflict();
      return;
    }
    if (previous.enabled === enabled && isDeepStrictEqual(previous.config, config)) {
      res.json(previous);
      return;
    }
    const nutrition: NutritionGoal = {
      version: 1,
      revision: revision + 1,
      enabled,
      config,
      ...(previous.config ? { resetDate: getTodayDateIST() } : {}),
    };
    // Reuse any historical singleton. Concurrent first saves share the built-in _id constraint.
    const saved = await Settings.findOneAndUpdate(
      {
        _id: settings?._id ?? '000000000000000000000007',
        'nutrition.revision': revision || { $exists: false },
      },
      { $set: { nutrition } },
      { upsert: !settings, returnDocument: 'after', setDefaultsOnInsert: true },
    );
    if (!saved) {
      conflict();
      return;
    }
    res.json(saved.nutrition);
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 11000) {
      conflict();
      return;
    }
    res.status(500).json({ error: 'Could not save nutrition settings' });
  }
});
