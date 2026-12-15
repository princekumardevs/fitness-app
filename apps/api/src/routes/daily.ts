import { withDailyWrite } from '../services/nutritionTransaction.js';
import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { apiValidation, integer } from '../validation.js';
import { isFutureDateIST } from '@fitness-app/shared';
import { requireAuth } from '../middleware/auth.js';
import { DailyLog } from '../models/DailyLog.js';

export const dailyRouter = Router();

const updateDailyLogSchema = z.object({
  weightKg: z.number().min(30).max(300).optional().nullable(),
  steps: integer.min(0).max(100000).optional().nullable(),
  sleepHours: z.number().min(0).max(24).optional().nullable(),
  calories: integer.min(0).max(20000).optional().nullable(),
  proteinG: z.number().min(0).max(1000).optional().nullable(),
  note: z.string().optional().nullable(),
});

function getParam(param: unknown): string {
  return typeof param === 'string' ? param : '';
}

// GET /daily — list daily logs in date range
dailyRouter.get('/daily', requireAuth, async (req, res) => {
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

    const logs = await DailyLog.find(filter).sort({ date: 1 });
    res.status(200).json(logs);
  } catch {
    res.status(500).json({ error: 'Daily log unavailable' });
  }
});

// PUT /daily/:date — upsert daily log for date
dailyRouter.put('/daily/:date', requireAuth, async (req, res) => {
  const date = getParam(req.params['date']);
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    res.status(400).json({ error: 'Valid date (YYYY-MM-DD) is required' });
    return;
  }

  if (isFutureDateIST(date)) {
    res.status(400).json({ error: 'Daily log date cannot be in the future' });
    return;
  }

  if (
    req.body &&
    typeof req.body === 'object' &&
    ['caloriesComplete', 'confirmedCalories', 'calorieRevision', 'confirmationAt'].some(
      (key) => key in req.body,
    )
  ) {
    res.status(409).json({ error: 'Nutrition metadata is unsupported on this release.' });
    return;
  }
  const parsed = updateDailyLogSchema.safeParse(req.body, apiValidation);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' });
    return;
  }

  try {
    const updated = await withDailyWrite(async (session) =>
      DailyLog.findOneAndUpdate(
        { date },
        {
          $set: {
            ...parsed.data,
            ...('weightKg' in parsed.data ? { weightRevision: randomUUID() } : {}),
            date,
            ...('calories' in parsed.data ? { calorieRevision: randomUUID() } : {}),
          },
          ...('calories' in parsed.data
            ? { $unset: { caloriesComplete: 1, confirmedCalories: 1, confirmationAt: 1 } }
            : {}),
        },
        { session, upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
      ),
    );

    res.status(200).json(updated);
  } catch {
    res.status(500).json({ error: 'Daily log unavailable' });
  }
});
