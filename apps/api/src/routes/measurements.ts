import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { Measurement } from '../models/Measurement.js';

export const measurementsRouter = Router();

const measurementInputSchema = z.object({
  waist: z.number().optional(),
  chest: z.number().optional(),
  arm: z.number().optional(),
  shoulders: z.number().optional(),
  notes: z.string().optional(),
  updatedAt: z.string().optional(),
});

// Upsert measurement for date
measurementsRouter.put(
  '/measurements/:date',
  requireAuth,
  async (req: Request, res: Response): Promise<void> => {
    const { date } = req.params;
    const parsed = measurementInputSchema.safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid input' });
      return;
    }

    try {
      const updatedAt = parsed.data.updatedAt || new Date().toISOString();
      const updated = await Measurement.findOneAndUpdate(
        { date },
        { ...parsed.data, date, updatedAt },
        { upsert: true, new: true, setDefaultsOnInsert: true },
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

