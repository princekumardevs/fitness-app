import { nutritionContext } from '../services/nutritionContext.js';
import { mongoose } from '../db.js';
import { transactionOptions } from '../services/nutritionTransaction.js';
import { recordManualChange } from '../services/nutritionDecisions.js';
import { supportsDecisions } from '../services/nutritionTransaction.js';
import {
  decideNutrition,
  listDecisions,
  reviewNutrition,
  StaleReview,
} from '../services/nutritionDecisions.js';
import type { Response } from 'express';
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
    const now = new Date();
    const nutrition: NutritionGoal = {
      effectiveDate: getTodayDateIST(now),
      version: 1,
      revision: revision + 1,
      enabled,
      config,
      ...(previous.config ? { resetDate: getTodayDateIST(now) } : {}),
    };
    if (settings && previous.config && previous.config.acceptedKcal !== config.acceptedKcal) {
      if (!(await supportsDecisions())) {
        res.status(503).json({ error: 'Target changes require MongoDB transactions' });
        return;
      }
      const updated = await mongoose.connection.transaction(async (session) => {
        const result = await Settings.updateOne(
          { _id: settings._id, 'nutrition.revision': revision },
          { $set: { nutrition } },
          { session },
        );
        if (!result.matchedCount) return false;
        await recordManualChange(previous, nutrition, now.toISOString(), session);
        return true;
      }, transactionOptions);
      if (!updated) {
        conflict();
        return;
      }
      res.json(nutrition);
      return;
    }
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

const choice = z.strictObject({
  revision: z.string().regex(/^[a-f0-9]{64}$/),
  proposedKcal: kcal,
  outcome: z.enum(['accepted', 'dismissed']),
  confirmed: z.literal(true),
});

async function respond(res: Response, run: () => Promise<unknown>) {
  res.set('Cache-Control', 'no-store');
  try {
    if (!(await supportsDecisions())) {
      res.status(503).json({ error: 'Nutrition decisions require MongoDB transactions' });
      return;
    }
    res.json(await run());
  } catch (error) {
    if (error instanceof StaleReview) {
      res.status(409).json({ error: 'Recommendation changed. Review again.' });
      return;
    }
    res
      .status(503)
      .json({ error: 'Nutrition decision unavailable. Check history before retrying.' });
  }
}
nutritionRouter.get('/nutrition/recommendation', requireAuth, async (_req, res) =>
  respond(res, reviewNutrition),
);
nutritionRouter.get('/nutrition/decisions', requireAuth, async (_req, res) =>
  respond(res, listDecisions),
);
nutritionRouter.post('/nutrition/decisions', requireAuth, async (req, res) => {
  const input = choice.safeParse(req.body, apiValidation);
  if (!input.success) {
    res.status(400).json({ error: 'Confirm a valid nutrition decision' });
    return;
  }
  await respond(res, () => decideNutrition(input.data));
});
nutritionRouter.get('/nutrition/context', requireAuth, async (_req, res) => {
  try {
    res.set('Cache-Control', 'no-store').json(await nutritionContext());
  } catch {
    res.status(503).json({ error: 'Weekly context unavailable' });
  }
});
