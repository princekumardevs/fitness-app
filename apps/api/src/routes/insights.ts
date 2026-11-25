import { Router } from 'express';
import {
  computeWeightTrend,
  suggestNext,
  calculateWeeklyVolume,
  evaluateDeload,
  calculateLiftProgress,
  computeWeeklyRows,
  computeTrendBand,
  computeWeeklyRateHistory,
  computeProjection,
  computeAdaptiveMaintenance,
  calculateExerciseDetail,
  calculateEffortAndBalance,
  calculateReadinessScore,
  evaluateStructuredDeload,
  calculatePRTimeline,
  computeWeeklyReviewMetrics,
  generateWeeklyReviewSummary,
  getWeekRange,
  getTodayDateIST,
  calculateAdherence,
  type DailyWeightEntry,
  type DeloadSession,
  type LiftSessionInput,
  type DailyLogEntry,
  type ExerciseSessionInput,
  type PRTimelineSession,
  type AdherenceSessionInput,
  type SessionStatus,
  type SkipReason,
  type SetStatus,
} from '@fitness-app/shared';
import { requireAuth } from '../middleware/auth.js';
import { DailyLog } from '../models/DailyLog.js';
import { Exercise } from '../models/Exercise.js';
import { PlanDay } from '../models/PlanDay.js';
import { Session } from '../models/Session.js';
import { SetLog } from '../models/SetLog.js';
import { Settings } from '../models/Settings.js';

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
    // Sort by date desc so we always pick the most recent calendar date, not insertion order
    const lastSet = await SetLog.findOne({
      exercise: exerciseSlug,
      deletedAt: { $exists: false },
    }).sort({ _id: -1 }); // initial candidate — may belong to a deleted session
    let lastSessionSets: Array<{
      load?: number;
      reps?: number;
      rir?: number;
      isWarmup?: boolean;
      status?: SetStatus;
    }> = [];
    let sessionHadSkips = false;

    if (lastSet) {
      // Find all sessions that have sets for this exercise (non-deleted), sorted by date desc
      const candidateSessionIds = await SetLog.distinct('sessionId', {
        exercise: exerciseSlug,
        deletedAt: { $exists: false },
      });
      const latestSession = await Session.findOne({
        _id: { $in: candidateSessionIds },
        deletedAt: { $exists: false },
      }).sort({ date: -1, startedAt: -1 });

      if (latestSession) {
        const sessionSets = await SetLog.find({
          sessionId: latestSession._id,
          exercise: exerciseSlug,
          deletedAt: { $exists: false },
        }).sort({ setIndex: 1 });

        lastSessionSets = sessionSets.map((s) => ({
          load: s.load,
          reps: s.reps,
          rir: s.rir,
          isWarmup: s.isWarmup,
          status: s.status as SetStatus | undefined,
        }));

        sessionHadSkips = sessionSets.some((s) => s.status === 'skipped');
      }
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
      sessionHadSkips,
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

    // Find only active (completed or in_progress) sessions in this Monday–Sunday week
    // Also include sessions with no status set (backward compatibility with existing data)
    const sessions = await Session.find({
      date: { $gte: weekStart, $lte: weekEnd },
      deletedAt: { $exists: false },
      status: { $nin: ['planned', 'skipped'] },
    });

    const sessionIds = sessions.map((s) => s._id);

    // Find all non-deleted sets for these sessions
    const sets =
      sessionIds.length > 0
        ? await SetLog.find({ sessionId: { $in: sessionIds }, deletedAt: { $exists: false } })
        : [];

    // Build exercise slug -> primaryMuscle mapping
    const exercises = await Exercise.find();
    const muscleMap: Record<string, string> = {};
    for (const ex of exercises) {
      muscleMap[ex.slug] = ex.primaryMuscle;
    }

    // Load user-defined target bands (falls back to defaults inside calculateWeeklyVolume)
    const settings = await Settings.findOne();
    const customBands = settings?.targets ?? undefined;

    const summary = calculateWeeklyVolume(
      sets.map((s) => ({
        exercise: s.exercise,
        reps: s.reps,
        rir: s.rir,
        isWarmup: s.isWarmup,
        status: s.status as SetStatus | undefined,
        deletedAt: s.deletedAt ? s.deletedAt.toISOString() : undefined,
      })),
      muscleMap,
      customBands,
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
    // Find the last 2 non-skipped sessions for performance comparison
    const sessions = await Session.find({ status: { $ne: 'skipped' } })
      .sort({ date: -1, startedAt: -1 })
      .limit(2);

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
        status: session.status as SessionStatus | undefined,
        skipReason: session.skipReason as SkipReason | undefined,
      });
    }

    // Find skipped sessions in the current week (sick/injury) for easy-return suggestion
    const { weekStart, weekEnd } = getWeekRange();
    const skippedThisWeek = await Session.find({
      date: { $gte: weekStart, $lte: weekEnd },
      status: 'skipped',
      skipReason: { $in: ['sick', 'injury_pain'] },
    });
    const skippedDaysInWeek: DeloadSession[] = skippedThisWeek.map((s) => ({
      date: s.date,
      exerciseReps: {},
      status: 'skipped' as SessionStatus,
      skipReason: s.skipReason as SkipReason | undefined,
    }));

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
      skippedDaysInWeek,
    });

    const structured = evaluateStructuredDeload({
      recentSessions: deloadSessions,
      recentAvgSleep,
    });

    res.status(200).json({
      ...recommendation,
      structuredReasons: structured.reasons,
      actions: structured.actions,
      overallSeverity: structured.overallSeverity,
      formula: structured.formula,
    });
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

    // Support slug aliases (e.g. pull-up <-> weighted-pull-up <-> pull-up-bw)
    const matchingSlugs = [exerciseSlug];
    if (exerciseSlug === 'pull-up' || exerciseSlug === 'pullup') {
      matchingSlugs.push('weighted-pull-up', 'pull-up-bw');
    } else if (exerciseSlug === 'weighted-pull-up') {
      matchingSlugs.push('pull-up', 'pull-up-bw');
    } else if (exerciseSlug === 'pull-up-bw') {
      matchingSlugs.push('pull-up', 'weighted-pull-up');
    }

    // Find all sets for this exercise (support weighted sets as well as bodyweight load >= 0)
    // Only include sets from non-deleted, non-skipped sessions
    const activeSessions = await Session.find({
      deletedAt: { $exists: false },
      status: { $ne: 'skipped' },
    }).select('_id');
    const activeSessionIds = activeSessions.map((s) => s._id);

    const sets = await SetLog.find({
      exercise: { $in: matchingSlugs },
      sessionId: { $in: activeSessionIds },
      deletedAt: { $exists: false },
      status: { $ne: 'skipped' },
      reps: { $gt: 0 },
    });

    // Group sets by sessionId
    const setsBySession: Record<
      string,
      Array<{ load?: number; reps?: number; isWarmup?: boolean; status?: SetStatus }>
    > = {};
    for (const s of sets) {
      const sid = String(s.sessionId);
      if (!setsBySession[sid]) {
        setsBySession[sid] = [];
      }
      setsBySession[sid]!.push({
        load: s.load,
        reps: s.reps,
        isWarmup: s.isWarmup,
        status: s.status as SetStatus | undefined,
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

// GET /insights/weekly-stats — weekly summary table, trend band, rate history,
// 4/8-week projection, adaptive maintenance estimate, and data-quality flags.
//
// All numbers computed in pure functions; no prose is generated here.
// The UI shows a ⚠️ next to any week row where qualityFlag === true.
insightsRouter.get('/insights/weekly-stats', requireAuth, async (_req, res) => {
  try {
    // ── 1. Fetch all daily logs ───────────────────────────────────────────────
    const allLogs = await DailyLog.find().sort({ date: 1 });

    const logEntries: DailyLogEntry[] = allLogs.map((l) => ({
      date: l.date,
      weightKg: l.weightKg ?? null,
      calories: l.calories ?? null,
      proteinG: l.proteinG ?? null,
      steps: l.steps ?? null,
      sleepHours: l.sleepHours ?? null,
    }));

    // ── 2. Weekly summary rows ────────────────────────────────────────────────
    const rows = computeWeeklyRows(logEntries);

    // ── 3. Weight trend, trend band, rate history ────────────────────────────
    const weightEntries: DailyWeightEntry[] = logEntries.map((l) => ({
      date: l.date,
      weightKg: l.weightKg,
    }));
    const trendPoints = computeWeightTrend(weightEntries);
    const trendBand = computeTrendBand(trendPoints);
    const rateHistory = computeWeeklyRateHistory(trendPoints);

    // ── 4. Projection (4 and 8 weeks forward) ────────────────────────────────
    const latestWithMA = [...trendPoints].reverse().find((p) => p.movingAverage !== null);
    const lastMA = latestWithMA?.movingAverage ?? null;
    const projection4 = computeProjection(lastMA, rateHistory, 4);
    const projection8 = computeProjection(lastMA, rateHistory, 8);

    // ── 5. Adaptive maintenance estimate ─────────────────────────────────────
    // Requires ≥3 qualifying weeks (non-null calAvg, weightAvg, daysLogged ≥ 4)
    const maintenance = computeAdaptiveMaintenance(rows);

    res.status(200).json({
      rows,
      trendBand,
      rateHistory,
      projection4,
      projection8,
      maintenance,
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// GET /insights/exercise-detail?exercise=slug — comprehensive Batch B analytics:
// best set, volume trend, reps at load over time, pull-up 1RM, stall detector,
// fatigue profile (rep drop), and rest adherence.
insightsRouter.get('/insights/exercise-detail', requireAuth, async (req, res) => {
  try {
    const exerciseSlug = req.query['exercise'];
    if (!exerciseSlug || typeof exerciseSlug !== 'string') {
      res.status(400).json({ error: 'Missing exercise query parameter' });
      return;
    }

    // Support slug aliases (e.g. pull-up <-> weighted-pull-up <-> pull-up-bw)
    const matchingSlugs = [exerciseSlug];
    if (exerciseSlug === 'pull-up' || exerciseSlug === 'pullup') {
      matchingSlugs.push('weighted-pull-up', 'pull-up-bw');
    } else if (exerciseSlug === 'weighted-pull-up') {
      matchingSlugs.push('pull-up', 'pull-up-bw');
    } else if (exerciseSlug === 'pull-up-bw') {
      matchingSlugs.push('pull-up', 'weighted-pull-up');
    }

    const exerciseDoc = await Exercise.findOne({ slug: { $in: matchingSlugs } });
    if (!exerciseDoc) {
      res.status(404).json({ error: `Exercise not found: ${exerciseSlug}` });
      return;
    }
    const exerciseType = exerciseDoc.type;

    // Lookup prescribed rest from plan
    const planDays = await PlanDay.find();
    let prescribedRestSec = 90;
    for (const day of planDays) {
      const found = day.items.find((item) => matchingSlugs.includes(item.exercise));
      if (found && found.restSec) {
        prescribedRestSec = found.restSec;
        break;
      }
    }

    // Lookup all non-deleted sets for this exercise (or its aliases)
    const sets = await SetLog.find({
      exercise: { $in: matchingSlugs },
      deletedAt: { $exists: false },
    }).sort({ setIndex: 1 });

    // Group sets by sessionId
    const setsBySession: Record<string, ExerciseSessionInput['sets']> = {};
    for (const s of sets) {
      const sid = String(s.sessionId);
      if (!setsBySession[sid]) {
        setsBySession[sid] = [];
      }
      setsBySession[sid]!.push({
        load: s.load,
        reps: s.reps,
        rir: s.rir,
        isWarmup: s.isWarmup,
        status: s.status as SetStatus | undefined,
        updatedAt: s.updatedAt ? s.updatedAt.toISOString() : undefined,
      });
    }

    // Lookup non-deleted, non-skipped session dates
    const sessionIds = Object.keys(setsBySession);
    const sessions =
      sessionIds.length > 0
        ? await Session.find({
            _id: { $in: sessionIds },
            deletedAt: { $exists: false },
            status: { $ne: 'skipped' },
          })
        : [];
    const sessionMap = new Map<string, string>();
    for (const s of sessions) {
      sessionMap.set(String(s._id), s.date);
    }

    const exerciseSessions: ExerciseSessionInput[] = [];
    for (const [sid, sessionSets] of Object.entries(setsBySession)) {
      const date = sessionMap.get(sid);
      if (date) {
        exerciseSessions.push({
          sessionId: sid,
          date,
          sets: sessionSets,
        });
      }
    }

    // Lookup latest user bodyweight for weighted pull-up 1RM
    const latestDaily = await DailyLog.findOne({ weightKg: { $gt: 0 } }).sort({ date: -1 });
    const userBodyweightKg = latestDaily?.weightKg ?? null;

    const detail = calculateExerciseDetail({
      exerciseSlug,
      exerciseType,
      prescribedRestSec,
      sessions: exerciseSessions,
      userBodyweightKg,
    });

    res.status(200).json(detail);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// GET /insights/effort-balance?week=YYYY-MM-DD — Batch C analytics:
// 1. Share of hard sets at RIR 0-2 & RIR breakdown
// 2. 4-week rolling volume per muscle vs target bands
// 3. Push/Pull ratio & Quad/Hamstring ratio
insightsRouter.get('/insights/effort-balance', requireAuth, async (req, res) => {
  try {
    const weekParam = typeof req.query['week'] === 'string' ? req.query['week'] : undefined;

    // Lookup all exercises to map exercise slug -> primaryMuscle
    const exercises = await Exercise.find();
    const muscleMap: Record<string, string> = {};
    for (const ex of exercises) {
      muscleMap[ex.slug] = ex.primaryMuscle;
    }

    // Determine 4-week window ending on the reference week
    const refDateStr = weekParam ?? getTodayDateIST();
    const { windowStart, windowEnd } = calculateEffortAndBalance({
      sets: [],
      exerciseMuscleMap: muscleMap,
      referenceDate: refDateStr,
    }).fourWeekVolume;

    // Find all active sessions in this 4-week window
    const sessions = await Session.find({
      date: { $gte: windowStart, $lte: windowEnd },
      deletedAt: { $exists: false },
      status: { $nin: ['planned', 'skipped'] },
    });

    const sessionIds = sessions.map((s) => s._id);
    const sessionDateMap = new Map<string, string>();
    for (const s of sessions) {
      sessionDateMap.set(String(s._id), s.date);
    }

    // Find all non-deleted sets for these sessions
    const sets =
      sessionIds.length > 0
        ? await SetLog.find({ sessionId: { $in: sessionIds }, deletedAt: { $exists: false } })
        : [];

    const timedSets = sets.map((s) => ({
      date: sessionDateMap.get(String(s.sessionId)) ?? '',
      exercise: s.exercise,
      rir: s.rir,
      isWarmup: s.isWarmup,
      reps: s.reps,
      status: s.status as SetStatus | undefined,
    }));

    const result = calculateEffortAndBalance({
      sets: timedSets,
      exerciseMuscleMap: muscleMap,
      referenceDate: refDateStr,
    });

    res.status(200).json(result);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// GET /insights/readiness — calculates transparent readiness score with component breakdown
insightsRouter.get('/insights/readiness', requireAuth, async (_req, res) => {
  try {
    const todayStr = getTodayDateIST();

    // Latest daily logs (up to 7 days for rolling sleep average)
    const dailyLogs = await DailyLog.find().sort({ date: -1 }).limit(7);
    const latestLog = dailyLogs[0];
    const sleepHours = latestLog?.sleepHours ?? null;

    const sleeps = dailyLogs
      .map((l) => l.sleepHours)
      .filter((s): s is number => typeof s === 'number' && s > 0);
    const recentAvgSleep =
      sleeps.length > 0
        ? Math.round((sleeps.reduce((a, b) => a + b, 0) / sleeps.length) * 10) / 10
        : null;

    // Most recent completed session
    const lastSession = await Session.findOne().sort({ date: -1, startedAt: -1 });
    const lastSessionFatigue = lastSession?.fatigue ?? null;

    let daysSinceLastSession: number | null = null;
    if (lastSession?.date) {
      const todayDate = new Date(todayStr);
      const sessionDate = new Date(lastSession.date);
      const diffMs = todayDate.getTime() - sessionDate.getTime();
      daysSinceLastSession = Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
    }

    const readiness = calculateReadinessScore({
      sleepHours,
      recentAvgSleep,
      lastSessionFatigue,
      daysSinceLastSession,
    });

    res.status(200).json({ readiness });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// GET /insights/pr-timeline — chronological PR events across all exercises
insightsRouter.get('/insights/pr-timeline', requireAuth, async (_req, res) => {
  try {
    const exercises = await Exercise.find();
    const exerciseMap: Record<string, string> = {};
    for (const ex of exercises) {
      exerciseMap[ex.slug] = ex.name;
    }

    const sessions = await Session.find().sort({ date: 1 });
    const sessionIds = sessions.map((s) => s._id);

    const sets = sessionIds.length > 0 ? await SetLog.find({ sessionId: { $in: sessionIds } }) : [];

    const setsBySession = new Map<
      string,
      Array<{ exercise: string; load?: number; reps?: number; isWarmup?: boolean }>
    >();
    for (const set of sets) {
      const sId = String(set.sessionId);
      if (!setsBySession.has(sId)) {
        setsBySession.set(sId, []);
      }
      setsBySession.get(sId)!.push({
        exercise: set.exercise,
        load: set.load,
        reps: set.reps,
        isWarmup: set.isWarmup,
      });
    }

    const prSessions: PRTimelineSession[] = sessions.map((s) => ({
      sessionId: String(s._id),
      date: s.date,
      sets: setsBySession.get(String(s._id)) ?? [],
    }));

    const events = calculatePRTimeline(prSessions, exerciseMap);

    res.status(200).json({ events });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// GET /insights/weekly-review?week=YYYY-MM-DD — deterministic metrics + Gemini coaching summary
insightsRouter.get('/insights/weekly-review', requireAuth, async (req, res) => {
  try {
    const weekParam = typeof req.query['week'] === 'string' ? req.query['week'] : undefined;
    const { weekStart, weekEnd } = getWeekRange(weekParam);

    const dailyLogs = await DailyLog.find({
      date: { $gte: weekStart, $lte: weekEnd },
    }).sort({ date: 1 });

    const sessions = await Session.find({
      date: { $gte: weekStart, $lte: weekEnd },
    }).sort({ date: 1 });

    const sessionIds = sessions.map((s) => s._id);
    const sets = sessionIds.length > 0 ? await SetLog.find({ sessionId: { $in: sessionIds } }) : [];

    const setsBySession = new Map<
      string,
      Array<{ exercise: string; load?: number; reps?: number; rir?: number; isWarmup?: boolean }>
    >();
    for (const set of sets) {
      const sId = String(set.sessionId);
      if (!setsBySession.has(sId)) {
        setsBySession.set(sId, []);
      }
      setsBySession.get(sId)!.push({
        exercise: set.exercise,
        load: set.load,
        reps: set.reps,
        rir: set.rir,
        isWarmup: set.isWarmup,
      });
    }

    const reviewSessions = sessions.map((s) => ({
      sessionId: String(s._id),
      date: s.date,
      fatigue: s.fatigue,
      sets: setsBySession.get(String(s._id)) ?? [],
    }));

    const exercises = await Exercise.find();
    const exerciseMuscleMap: Record<string, string> = {};
    const exerciseNameMap: Record<string, string> = {};
    for (const ex of exercises) {
      exerciseMuscleMap[ex.slug] = ex.primaryMuscle;
      exerciseNameMap[ex.slug] = ex.name;
    }

    // Determine PRs hit this week
    const allSessions = await Session.find().sort({ date: 1 });
    const allSessionIds = allSessions.map((s) => s._id);
    const allSets =
      allSessionIds.length > 0 ? await SetLog.find({ sessionId: { $in: allSessionIds } }) : [];

    const allSetsBySession = new Map<
      string,
      Array<{ exercise: string; load?: number; reps?: number; isWarmup?: boolean }>
    >();
    for (const set of allSets) {
      const sId = String(set.sessionId);
      if (!allSetsBySession.has(sId)) {
        allSetsBySession.set(sId, []);
      }
      allSetsBySession.get(sId)!.push({
        exercise: set.exercise,
        load: set.load,
        reps: set.reps,
        isWarmup: set.isWarmup,
      });
    }

    const allTimelineSessions: PRTimelineSession[] = allSessions.map((s) => ({
      sessionId: String(s._id),
      date: s.date,
      sets: allSetsBySession.get(String(s._id)) ?? [],
    }));

    const allEvents = calculatePRTimeline(allTimelineSessions, exerciseNameMap);
    const prsThisWeek = allEvents
      .filter((e) => e.date >= weekStart && e.date <= weekEnd && e.type !== 'first_recorded')
      .map((e) => ({
        exerciseName: e.exerciseName,
        load: e.load,
        reps: e.reps,
        estimated1RM: e.estimated1RM,
      }));

    const metrics = computeWeeklyReviewMetrics({
      weekStart,
      weekEnd,
      dailyLogs: dailyLogs.map((l) => ({
        date: l.date,
        weightKg: l.weightKg,
        calories: l.calories,
        proteinG: l.proteinG,
        sleepHours: l.sleepHours,
      })),
      sessions: reviewSessions,
      prsHit: prsThisWeek,
      exerciseMuscleMap,
    });

    const summary = generateWeeklyReviewSummary(metrics);

    res.status(200).json({
      metrics,
      summary,
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// ─── Skip Insights ────────────────────────────────────────────────────────────

// GET /insights/skip-reasons?week=YYYY-MM-DD — count of each skip reason for the week
insightsRouter.get('/insights/skip-reasons', requireAuth, async (req, res) => {
  try {
    const weekParam = typeof req.query['week'] === 'string' ? req.query['week'] : undefined;
    const { weekStart, weekEnd } = getWeekRange(weekParam);

    // Session-level skips
    const skippedSessions = await Session.find({
      date: { $gte: weekStart, $lte: weekEnd },
      status: 'skipped',
    });

    // Set-level skips within the week's sessions
    const allWeekSessions = await Session.find({
      date: { $gte: weekStart, $lte: weekEnd },
    });
    const weekSessionIds = allWeekSessions.map((s) => s._id);
    const skippedSets =
      weekSessionIds.length > 0
        ? await SetLog.find({
            sessionId: { $in: weekSessionIds },
            status: 'skipped',
          })
        : [];

    const reasonCounts: Record<string, number> = {};

    for (const session of skippedSessions) {
      const r = session.skipReason as string | undefined;
      if (r) {
        reasonCounts[r] = (reasonCounts[r] || 0) + 1;
      }
    }
    for (const set of skippedSets) {
      const r = set.skipReason as string | undefined;
      if (r) {
        reasonCounts[r] = (reasonCounts[r] || 0) + 1;
      }
    }

    const breakdown = Object.entries(reasonCounts).map(([reason, count]) => ({ reason, count }));
    breakdown.sort((a, b) => b.count - a.count);

    res.status(200).json({ weekStart, weekEnd, breakdown });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// GET /insights/most-skipped-exercises — exercises most frequently skipped (set level)
insightsRouter.get('/insights/most-skipped-exercises', requireAuth, async (_req, res) => {
  try {
    const skippedSets = await SetLog.find({ status: 'skipped' });

    const exerciseCounts: Record<string, number> = {};
    for (const set of skippedSets) {
      exerciseCounts[set.exercise] = (exerciseCounts[set.exercise] || 0) + 1;
    }

    // Also count exercise-level skips from sessions
    const sessionsWithExerciseSkips = await Session.find({
      'exercises.status': 'skipped',
    });
    for (const session of sessionsWithExerciseSkips) {
      for (const entry of session.exercises ?? []) {
        if (entry.status === 'skipped') {
          exerciseCounts[entry.exercise] = (exerciseCounts[entry.exercise] || 0) + 1;
        }
      }
    }

    // Enrich with exercise names
    const slugs = Object.keys(exerciseCounts);
    const exercises = slugs.length > 0 ? await Exercise.find({ slug: { $in: slugs } }) : [];
    const nameMap = new Map(exercises.map((e) => [e.slug, e.name]));

    const result = Object.entries(exerciseCounts)
      .map(([slug, count]) => ({ slug, name: nameMap.get(slug) ?? slug, count }))
      .sort((a, b) => b.count - a.count);

    res.status(200).json({ exercises: result });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// GET /insights/planned-vs-completed-sets?week=YYYY-MM-DD — planned vs completed sets per muscle
insightsRouter.get('/insights/planned-vs-completed-sets', requireAuth, async (req, res) => {
  try {
    const weekParam = typeof req.query['week'] === 'string' ? req.query['week'] : undefined;
    const { weekStart, weekEnd } = getWeekRange(weekParam);

    // Planned sets per exercise from PlanDay
    const planDays = await PlanDay.find();
    const plannedByExercise: Record<string, number> = {};
    for (const day of planDays) {
      for (const item of day.items) {
        plannedByExercise[item.exercise] = (plannedByExercise[item.exercise] || 0) + item.sets;
      }
    }

    // Completed (non-skipped) sets this week
    const sessions = await Session.find({
      date: { $gte: weekStart, $lte: weekEnd },
      status: { $ne: 'skipped' },
    });
    const sessionIds = sessions.map((s) => s._id);
    const completedSets =
      sessionIds.length > 0
        ? await SetLog.find({
            sessionId: { $in: sessionIds },
            status: { $ne: 'skipped' },
            isWarmup: false,
          })
        : [];

    const completedByExercise: Record<string, number> = {};
    for (const set of completedSets) {
      completedByExercise[set.exercise] = (completedByExercise[set.exercise] || 0) + 1;
    }

    // Build exercise → muscle map
    const exercises = await Exercise.find();
    const muscleMap = new Map(exercises.map((e) => [e.slug, e.primaryMuscle]));

    // Aggregate by muscle
    const muscleData: Record<string, { planned: number; completed: number }> = {};
    const allExercises = new Set([
      ...Object.keys(plannedByExercise),
      ...Object.keys(completedByExercise),
    ]);
    for (const slug of allExercises) {
      const muscle = muscleMap.get(slug) ?? 'other';
      if (!muscleData[muscle]) {
        muscleData[muscle] = { planned: 0, completed: 0 };
      }
      muscleData[muscle]!.planned += plannedByExercise[slug] ?? 0;
      muscleData[muscle]!.completed += completedByExercise[slug] ?? 0;
    }

    const result = Object.entries(muscleData).map(([muscle, data]) => ({
      muscle,
      planned: data.planned,
      completed: data.completed,
      completionRate: data.planned > 0 ? Math.round((data.completed / data.planned) * 100) : null,
    }));
    result.sort((a, b) => a.muscle.localeCompare(b.muscle));

    res.status(200).json({ weekStart, weekEnd, muscles: result });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// GET /insights/adherence?weeks=N — adherence trend using calculateAdherence()
insightsRouter.get('/insights/adherence', requireAuth, async (req, res) => {
  try {
    const weeksParam =
      typeof req.query['weeks'] === 'string' ? parseInt(req.query['weeks'], 10) : 8;
    const weeks = isNaN(weeksParam) || weeksParam < 1 ? 8 : Math.min(weeksParam, 52);

    // Find sessions in the last N weeks
    const refDate = new Date();
    const fromDate = new Date(refDate);
    fromDate.setDate(fromDate.getDate() - weeks * 7);
    const fromStr = fromDate.toISOString().slice(0, 10);

    const sessions = await Session.find({
      date: { $gte: fromStr },
      status: { $in: ['completed', 'skipped'] },
    }).sort({ date: 1 });

    const adherenceInputs: AdherenceSessionInput[] = sessions.map((s) => ({
      date: s.date,
      status: (s.status ?? 'completed') as SessionStatus,
      skipReason: s.skipReason as SkipReason | undefined,
    }));

    const adherence = calculateAdherence(adherenceInputs);

    // Also compute per-week breakdown
    const weeklyBreakdown: Array<{
      weekStart: string;
      completed: number;
      planned: number;
      excused: number;
      unexcused: number;
    }> = [];

    for (let i = 0; i < weeks; i++) {
      const wEnd = new Date(refDate);
      wEnd.setDate(wEnd.getDate() - i * 7);
      const wStart = new Date(wEnd);
      wStart.setDate(wStart.getDate() - 6);
      const wStartStr = wStart.toISOString().slice(0, 10);
      const wEndStr = wEnd.toISOString().slice(0, 10);

      const weekSessions = adherenceInputs.filter((s) => s.date >= wStartStr && s.date <= wEndStr);
      const weekResult = calculateAdherence(weekSessions);
      weeklyBreakdown.unshift({
        weekStart: wStartStr,
        completed: weekResult.completedSessions,
        planned: weekResult.plannedSessions,
        excused: weekResult.excusedSkips,
        unexcused: weekResult.unexcusedSkips,
      });
    }

    res.status(200).json({ ...adherence, weeklyBreakdown });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});
