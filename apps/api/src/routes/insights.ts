import { Router } from 'express';
import {
  computeWeightTrend,
  suggestNext,
  calculateWeeklyVolume,
  type DailyWeightEntry,
} from '@fitness-app/shared';
import { requireAuth } from '../middleware/auth.js';
import { DailyLog } from '../models/DailyLog.js';
import { Exercise } from '../models/Exercise.js';
import { PlanDay } from '../models/PlanDay.js';
import { Session } from '../models/Session.js';
import { SetLog } from '../models/SetLog.js';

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

// GET /insights/progression?exercise=slug — calculates double progression suggestion & reason
insightsRouter.get('/insights/progression', requireAuth, async (req, res) => {
  try {
    const { exercise: exerciseSlug } = req.query;
    if (!exerciseSlug || typeof exerciseSlug !== 'string') {
      res.status(400).json({ error: 'Missing exercise query parameter' });
      return;
    }

    const exerciseDoc = await Exercise.findOne({ slug: exerciseSlug });
    if (!exerciseDoc) {
      res.status(404).json({ error: 'Exercise not found' });
      return;
    }

    // Lookup plan targets
    const planDays = await PlanDay.find();
    let targetSets = 3;
    let targetRepMin = 8;
    let targetRepMax = 12;

    for (const day of planDays) {
      const found = day.items.find((item) => item.exercise === exerciseSlug);
      if (found) {
        targetSets = found.sets;
        targetRepMin = found.repMin;
        targetRepMax = found.repMax;
        break;
      }
    }

    // Lookup last session sets for this exercise
    const lastSet = await SetLog.findOne({ exercise: exerciseSlug }).sort({ _id: -1 });
    let lastSessionSets: Array<{ load?: number; reps?: number; rir?: number; isWarmup?: boolean }> = [];

    if (lastSet) {
      const sessionSets = await SetLog.find({
        sessionId: lastSet.sessionId,
        exercise: exerciseSlug,
      }).sort({ setIndex: 1 });

      lastSessionSets = sessionSets.map((s) => ({
        load: s.load,
        reps: s.reps,
        rir: s.rir,
        isWarmup: s.isWarmup,
      }));
    }

    const suggestion = suggestNext({
      exercise: {
        slug: exerciseDoc.slug,
        name: exerciseDoc.name,
        type: exerciseDoc.type,
        increment: exerciseDoc.increment || 2.5,
      },
      targetSets,
      targetRepMin,
      targetRepMax,
      lastSessionSets,
    });

    res.status(200).json(suggestion);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// GET /insights/volume?week=YYYY-MM-DD — calculates weekly hard sets per primary muscle against target bands
insightsRouter.get('/insights/volume', requireAuth, async (req, res) => {
  try {
    const weekParam = typeof req.query['week'] === 'string' ? req.query['week'] : undefined;
    const { weekStart, weekEnd } = calculateWeeklyVolume([], {}, undefined, weekParam);

    // Find all sessions in this Monday–Sunday week
    const sessions = await Session.find({
      date: { $gte: weekStart, $lte: weekEnd },
    });

    const sessionIds = sessions.map((s) => s._id);

    // Find all sets for these sessions
    const sets = sessionIds.length > 0 ? await SetLog.find({ sessionId: { $in: sessionIds } }) : [];

    // Build exercise slug -> primaryMuscle mapping
    const exercises = await Exercise.find();
    const muscleMap: Record<string, string> = {};
    for (const ex of exercises) {
      muscleMap[ex.slug] = ex.primaryMuscle;
    }

    const summary = calculateWeeklyVolume(
      sets.map((s) => ({
        exercise: s.exercise,
        rir: s.rir,
        isWarmup: s.isWarmup,
      })),
      muscleMap,
      undefined,
      weekParam,
    );

    res.status(200).json(summary);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});
