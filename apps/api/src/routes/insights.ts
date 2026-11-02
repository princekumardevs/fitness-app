import { Router } from 'express';
import {
  computeWeightTrend,
  suggestNext,
  calculateWeeklyVolume,
  evaluateDeload,
  calculateLiftProgress,
  type DailyWeightEntry,
  type DeloadSession,
  type LiftSessionInput,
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

// GET /insights/deload — evaluates consecutive session performance & fatigue/sleep indicators
insightsRouter.get('/insights/deload', requireAuth, async (_req, res) => {
  try {
    // Find the last 2 sessions
    const sessions = await Session.find().sort({ date: -1, startedAt: -1 }).limit(2);

    const deloadSessions: DeloadSession[] = [];
    for (const session of sessions) {
      const sets = await SetLog.find({ sessionId: session._id, isWarmup: false });
      const exerciseReps: Record<string, number> = {};
      for (const set of sets) {
        if (set.reps !== undefined && set.reps > 0) {
          exerciseReps[set.exercise] = (exerciseReps[set.exercise] || 0) + set.reps;
        }
      }
      deloadSessions.push({
        date: session.date,
        fatigue: session.fatigue,
        exerciseReps,
      });
    }

    // Recent sleep average from last 7 days of daily logs
    const dailyLogs = await DailyLog.find().sort({ date: -1 }).limit(7);
    const sleeps = dailyLogs
      .map((l) => l.sleepHours)
      .filter((s): s is number => typeof s === 'number' && s > 0);

    const recentAvgSleep =
      sleeps.length > 0
        ? Math.round((sleeps.reduce((a, b) => a + b, 0) / sleeps.length) * 10) / 10
        : undefined;

    const recommendation = evaluateDeload({
      recentSessions: deloadSessions,
      recentAvgSleep,
    });

    res.status(200).json(recommendation);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// GET /insights/lifts?exercise=slug — evaluates lift progression timeline and PRs
insightsRouter.get('/insights/lifts', requireAuth, async (req, res) => {
  try {
    const exerciseSlug = req.query['exercise'];
    if (!exerciseSlug || typeof exerciseSlug !== 'string') {
      res.status(400).json({ error: 'Missing exercise query parameter' });
      return;
    }

    // Find all sets for this exercise
    const sets = await SetLog.find({
      exercise: exerciseSlug,
      load: { $gt: 0 },
      reps: { $gt: 0 },
    });

    // Group sets by sessionId
    const setsBySession: Record<string, Array<{ load?: number; reps?: number; isWarmup?: boolean }>> = {};
    for (const s of sets) {
      const sid = String(s.sessionId);
      if (!setsBySession[sid]) {
        setsBySession[sid] = [];
      }
      setsBySession[sid]!.push({
        load: s.load,
        reps: s.reps,
        isWarmup: s.isWarmup,
      });
    }

    // Lookup session dates
    const sessionIds = Object.keys(setsBySession);
    const sessions = await Session.find({ _id: { $in: sessionIds } });
    const sessionMap = new Map<string, string>();
    for (const s of sessions) {
      sessionMap.set(String(s._id), s.date);
    }

    const liftSessions: LiftSessionInput[] = [];
    for (const [sid, sessionSets] of Object.entries(setsBySession)) {
      const date = sessionMap.get(sid);
      if (date) {
        liftSessions.push({
          sessionId: sid,
          date,
          sets: sessionSets,
        });
      }
    }

    const progress = calculateLiftProgress(liftSessions, exerciseSlug);
    res.status(200).json(progress);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});
