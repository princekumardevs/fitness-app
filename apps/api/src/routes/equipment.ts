import { Router } from 'express';
import { mongoose } from '../db.js';
import { z } from 'zod';
import {
  defaultEquipment,
  normalizeLoads,
  validStation,
  type EquipmentSnapshot,
} from '@fitness-app/shared';
import { requireAuth } from '../middleware/auth.js';

// Like the decision ledger, this singleton has a string key and needs no
// schema initialization or collection creation at application startup.
function equipment() {
  return mongoose.connection.db!.collection<EquipmentSnapshot & { _id: string }>('equipment');
}
const projection = { _id: 0, revision: 1, settings: 1 };
const loads = z.array(z.number().positive().max(200)).max(100).transform(normalizeLoads);
const profile = z
  .object({
    perHand: loads,
    total: loads,
    added: loads,
    bench: z.boolean(),
    pullUpBar: z.boolean(),
    parallelBars: z.boolean(),
  })
  .strict()
  .nullable();
const input = z
  .object({
    revision: z
      .number()
      .int()
      .nonnegative()
      .max(Number.MAX_SAFE_INTEGER - 1),
    settings: z
      .object({
        active: z.enum(['Home', 'Park', 'Gym']).nullable(),
        Home: profile,
        Park: profile,
        Gym: z
          .record(
            z.string(),
            z.strictObject({
              increment: z.number().optional(),
              note: z.string().trim().max(120).optional(),
            }),
          )
          .refine((stations) =>
            Object.entries(stations).every(([slug, station]) => validStation(slug, station)),
          )
          .nullable()
          .optional(),
      })
      .strict()
      .refine((s) => s.active === null || s[s.active] != null),
  })
  .strict();

export const equipmentRouter = Router();
const path = '/settings/equipment';
const id = 'profiles';

equipmentRouter.get(path, requireAuth, async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const saved = await equipment().findOne({ _id: id }, { projection });
    res.json(saved ?? { revision: 0, settings: defaultEquipment });
  } catch {
    res.status(503).json({ error: 'Equipment unavailable' });
  }
});

equipmentRouter.put(path, requireAuth, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const parsed = input.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid equipment settings' });
    return;
  }
  const { revision, settings } = parsed.data;
  try {
    // Only revision zero may create the singleton. Concurrent first saves
    // contend on MongoDB's built-in _id; all other saves compare revisions.
    const saved = await equipment().findOneAndUpdate(
      { _id: id, revision },
      {
        $set: {
          'settings.active': settings.active,
          'settings.Home': settings.Home,
          'settings.Park': settings.Park,
          // Older clients never send Gym. Only an explicit null resets it.
          ...(settings.Gym !== undefined ? { 'settings.Gym': settings.Gym } : {}),
        },
        $inc: { revision: 1 },
      },
      { upsert: revision === 0, returnDocument: 'after', projection },
    );
    if (saved) {
      res.json(saved);
      return;
    }
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 11000)) {
      res.status(503).json({ error: 'Equipment could not be saved' });
      return;
    }
  }
  res.status(409).json({ error: 'Equipment changed on another device' });
});
