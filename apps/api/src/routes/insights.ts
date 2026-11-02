import { Router } from 'express';
import { computeWeightTrend, type DailyWeightEntry } from '@fitness-app/shared';
import { requireAuth } from '../middleware/auth.js';
import { DailyLog } from '../models/DailyLog.js';

export const insightsRouter = Router();

// GET /insights/weight — calculates 7-day average, weekly rate, and bulk status
insightsRouter.get('/insights/weight', requireAuth, async (req, res) => {
  try {
    const { from, to } = req.query;

    // Fetch all logs to compute accurate sliding moving averages
    const allLogs = await DailyLog.find().sort({ date: 1 });

    const entries: DailyWeightEntry[] = allLogs.map((log) => ({
      date: log.date,
      weightKg: log.weightKg,
    }));

    const allPoints = computeWeightTrend(entries);

    // Filter points if from / to were specified
    let filteredPoints = allPoints;
    if (typeof from === 'string') {
      filteredPoints = filteredPoints.filter((p) => p.date >= from);
    }
    if (typeof to === 'string') {
      filteredPoints = filteredPoints.filter((p) => p.date <= to);
    }

    const latest = allPoints.length > 0 ? allPoints[allPoints.length - 1] : null;

    res.status(200).json({
      points: filteredPoints,
      latest,
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

