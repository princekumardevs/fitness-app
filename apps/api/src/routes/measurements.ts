import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { apiValidation } from '../validation.js';
import { isFutureDateIST } from '@fitness-app/shared';
import { requireAuth } from '../middleware/auth.js';
import { Measurement } from '../models/Measurement.js';

export const measurementsRouter = Router();

const measurementInputSchema = z.object({
  waist: z.number().min(40).max(200).optional(),
  chest: z.number().min(50).max(200).optional(),
  arm: z.number().min(15).max(80).optional(),
  shoulders: z.number().min(60).max(200).optional(),
  notes: z.string().optional(),
  updatedAt: z.string().optional(),
});

// Upsert measurement for date
measurementsRouter.put(
  '/measurements/:date',
  requireAuth,
  async (req: Request, res: Response): Promise<void> => {
    const dateParam = req.params['date'];
    const date = typeof dateParam === 'string' ? dateParam : '';
    if (!date || !z.iso.date().safeParse(date).success) {
      res.status(400).json({ error: 'Valid date (YYYY-MM-DD) is required' });
      return;
    }
    if (isFutureDateIST(date)) {
      res.status(400).json({ error: 'Measurement date cannot be in the future' });
      return;
    }
    const parsed = measurementInputSchema.safeParse(req.body, apiValidation);

    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid input' });
      return;
    }

    try {
      const updatedAt = parsed.data.updatedAt || new Date().toISOString();
      const updated = await Measurement.findOneAndUpdate(
        { date },
        { ...parsed.data, date, updatedAt },
        { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
      );

      res.status(200).json(updated);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to save measurement';
      res.status(500).json({ error: message });
    }
  },
);

// Query measurements
measurementsRouter.get(
  '/measurements',
  requireAuth,
  async (req: Request, res: Response): Promise<void> => {
    const { from, to } = req.query;
    const query: Record<string, unknown> = {};

    if (from || to) {
      const dateFilter: Record<string, string> = {};
      if (typeof from === 'string') dateFilter['$gte'] = from;
      if (typeof to === 'string') dateFilter['$lte'] = to;
      query['date'] = dateFilter;
    }

    try {
      const list = await Measurement.find(query).sort({ date: 1 }).lean();
      res.status(200).json(list);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to fetch measurements';
      res.status(500).json({ error: message });
    }
  },
);
