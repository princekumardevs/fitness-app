import { z } from 'zod';
import {
  DEFAULT_VOLUME_BANDS,
  skills,
  plannedTrainingWeek,
  scheduledGymIntro,
  trainingSchedule,
  trainingPeriod,
  gymAdvice,
  gymExercise,
  scheduledDays,
  getTodayDateIST,
  getDayKeyFromDate,
  type EquipmentSnapshot,
  extraMuscles,
  bodyweight,
  timed,
  isSkill,
  exerciseName,
} from '@fitness-app/shared';
import {
  completedFilter,
  liveSessionFilter,
  workingSetFilter,
  loadDeload,
  loadEffortBalance,
  loadReadiness,
  loadWeeklyVolume,
  weightsFor,
} from '../services/workoutHistory.js';
import { loadAdherence } from '../services/adherence.js';
import { loadWeeklyStats, loadWeightTrend } from '../services/dailyStats.js';
import { Router } from 'express';
import {
  suggestNext,
  calculateLiftProgress,
  computeTrendBand,
  computeProjection,
  computeAdaptiveMaintenance,
  calculateExerciseDetail,
  calculatePRTimeline,
  computeWeeklyReviewMetrics,
  generateWeeklyReviewSummary,
  getWeekRange,
  type LiftSessionInput,
  type ExerciseSessionInput,
  type PRTimelineSession,
  type SetStatus,
} from '@fitness-app/shared';
import { requireAuth } from '../middleware/auth.js';
import { DailyLog } from '../models/DailyLog.js';
import { Exercise } from '../models/Exercise.js';
import { PlanDay } from '../models/PlanDay.js';
import { Session } from '../models/Session.js';
import { SetLog } from '../models/SetLog.js';
import { Settings } from '../models/Settings.js';
import { mongoose } from '../db.js';
import { computeLastSetsByExercise } from '../services/sessionHelper.js';

export const insightsRouter = Router();

const activityQuery = z.object({
  from: z.iso.date().optional(),
  to: z.iso.date(),
  scope: z.enum(['skills', 'range']),
  cursor: z
    .string()
    .regex(/^[a-f0-9]{24}$/)
    .optional(),
});

// Page by immutable identity, so editing the workout date cannot reorder pages.
// Project only the evidence needed by Progress, never notes or pain details.
insightsRouter.get('/insights/activity', requireAuth, async (req, res) => {
  const query = activityQuery.safeParse(req.query);
  if (!query.success) return res.status(400).json({ error: 'Invalid activity query' });
  const { from, to, cursor, scope } = query.data;
  if ((scope === 'range' && !from) || (from && from > to))
    return res.status(400).json({ error: 'Invalid activity range' });
  try {
    const limit = 50;
    const rows = await Session.find({
      deletedAt: { $exists: false },
      date: { ...(from && { $gte: from }), $lte: to },
      ...(cursor && { _id: { $lt: cursor } }),
    })
      .select(
        'date planDayKey status startedAt finishedAt clientId replacements prescription.program prescription.kind prescription.items.exercise prescription.items.perSide',
      )
      .sort({ _id: -1 })
      .limit(limit + 1)
      .lean();
    const page = rows.slice(0, limit);
    const [sets, exercises, settings] = await Promise.all([
      SetLog.find({
        sessionId: { $in: page.map((s) => s._id) },
        deletedAt: { $exists: false },
        ...(scope === 'skills' && { exercise: { $in: [...skills, 'straight-bar-dip'] } }),
      })
        .select(
          'sessionId clientId exercise setIndex load loadUnit reps seconds assistance rir status isWarmup updatedAt',
        )
        .lean(),
      !cursor && scope === 'range' ? Exercise.find().select('slug primaryMuscle').lean() : [],
      !cursor && scope === 'range' ? Settings.findOne().select('targets').lean() : null,
    ]);
    const bySession = new Map<string, typeof sets>();
    for (const set of sets) {
      const id = String(set.sessionId);
      const group = bySession.get(id);
      if (group) group.push(set);
      else bySession.set(id, [set]);
    }
    res.set('Cache-Control', 'private, no-store');
    return res.json({
      sessions: page.map((session) => ({
        ...session,
        sets: bySession.get(String(session._id)) ?? [],
      })),
      nextCursor: rows.length > limit ? String(page.at(-1)!._id) : null,
      ...(!cursor &&
        scope === 'range' && {
          muscles: {
            ...extraMuscles,
            ...Object.fromEntries(exercises.map((ex) => [ex.slug, ex.primaryMuscle])),
          },
          targets: settings?.targets ?? DEFAULT_VOLUME_BANDS,
        }),
    });
  } catch {
    return res.status(500).json({ error: 'Activity unavailable' });
  }
});

// GET /insights/weight — calculates 7-day average, weekly rate, and bulk status
insightsRouter.get('/insights/weight', requireAuth, async (req, res) => {
  try {
    const { from, to } = req.query;

    const allPoints = await loadWeightTrend();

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
  } catch {
    res.status(500).json({ error: 'Could not load insights' });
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

    const exerciseDoc =
      (await Exercise.findOne({ slug: exerciseSlug })) ??
      (extraMuscles[exerciseSlug] || isSkill(exerciseSlug)
        ? {
            slug: exerciseSlug,
            name: exerciseName(exerciseSlug),
            type: bodyweight(exerciseSlug) ? ('bodyweight' as const) : ('load' as const),
            increment: bodyweight(exerciseSlug) ? 0 : 2.5,
          }
        : null);
    if (!exerciseDoc) {
      res.status(404).json({ error: 'Exercise not found' });
      return;
    }

    const today = getTodayDateIST();
    const schedule = trainingSchedule(
      await Settings.findOne().select('training block.start block.bars block.pike').lean(),
    );
    if (gymExercise(exerciseSlug) && trainingPeriod(schedule, today).program === 'gym') {
      const days = scheduledDays(schedule, today) ?? [];
      const day = days.find((d) => d.key === getDayKeyFromDate(today));
      const [history, equipment] = await Promise.all([
        computeLastSetsByExercise(null, [exerciseSlug]),
        mongoose.connection
          .db!.collection<EquipmentSnapshot & { _id: string }>('equipment')
          .findOne({ _id: 'profiles' }),
      ]);
      const previous = history[exerciseSlug];
      const prior =
        previous?.sessionDate && previous.sessionDate < today
          ? {
              ...previous,
              sets: previous.sets.map((s) => ({
                ...s,
                _id: String(s._id),
                sessionId: String(s.sessionId),
                updatedAt: String(s.updatedAt),
              })),
            }
          : undefined;
      const item =
        day?.items.find((i) => i.exercise === exerciseSlug) ??
        days.flatMap((d) => d.items).find((i) => i.exercise === exerciseSlug);
      const target =
        item ?? (prior?.target && { exercise: exerciseSlug, ...prior.target, restSec: 0 });
      if (!target || !days.some((d) => d.kind === 'training'))
        return res.status(200).json({
          action: 'initial',
          reason: 'Check the selected workout for a target.',
          suggestedRepsMin: 0,
          suggestedRepsMax: 0,
        });
      const station =
        equipment?.settings.active === 'Gym' ? equipment.settings.Gym?.[exerciseSlug] : undefined;
      const advice = gymAdvice(target, station, prior, []);
      return res.status(200).json({
        action:
          advice.recommendedLoad != null
            ? 'increase_load'
            : advice.load != null
              ? 'beat_reps'
              : 'initial',
        suggestedLoad: advice.recommendedLoad ?? advice.load,
        suggestedRepsMin: target.repMin,
        suggestedRepsMax: target.repMax,
        reason: advice.message,
      });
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

    let lastSessionSets: Array<{
      load?: number;
      reps?: number;
      rir?: number;
      isWarmup?: boolean;
      status?: SetStatus;
    }> = [];
    let sessionHadSkips = false;

    const candidateSessionIds = await SetLog.distinct('sessionId', {
      exercise: exerciseSlug,
      ...workingSetFilter,
    });
    const latestSession = await Session.findOne({
      ...completedFilter,
      _id: { $in: candidateSessionIds },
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

    const suggestion = suggestNext({
      exercise: {
        slug: exerciseDoc.slug,
        name: exerciseDoc.name,
        type: exerciseDoc.type,
        increment: exerciseDoc.increment ?? 2.5,
      },
      targetSets,
      targetRepMin,
      targetRepMax,
      lastSessionSets,
      sessionHadSkips,
    });

    res.status(200).json(suggestion);
  } catch {
    res.status(500).json({ error: 'Could not load insights' });
  }
});

// GET /insights/volume?week=YYYY-MM-DD — calculates weekly hard sets per primary muscle against target bands
insightsRouter.get('/insights/volume', requireAuth, async (req, res) => {
  try {
    const weekParam = typeof req.query['week'] === 'string' ? req.query['week'] : undefined;
    res.status(200).json(await loadWeeklyVolume(weekParam));
  } catch {
    res.status(500).json({ error: 'Could not load insights' });
  }
});

// GET /insights/deload — evaluates consecutive session performance & fatigue/sleep indicators
insightsRouter.get('/insights/deload', requireAuth, async (_req, res) => {
  try {
    const { recommendation, structured } = await loadDeload();

    res.status(200).json({
      ...recommendation,
      structuredReasons: structured.reasons,
      actions: structured.actions,
      overallSeverity: structured.overallSeverity,
      formula: structured.formula,
    });
  } catch {
    res.status(500).json({ error: 'Could not load insights' });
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

    // Each slug is a distinct exercise — no cross-variant aliasing.
    const matchingSlugs = [exerciseSlug];

    // Find all sets for this exercise (support weighted sets as well as bodyweight load >= 0)
    // Only completed workouts contribute to historical lift records.
    const activeSessions = await Session.find(completedFilter)
      .sort({ date: 1, startedAt: 1 })
      .select('_id date');
    const activeSessionIds = activeSessions.map((s) => s._id);

    const sets = await SetLog.find({
      exercise: { $in: matchingSlugs },
      sessionId: { $in: activeSessionIds },
      deletedAt: { $exists: false },
      status: { $ne: 'skipped' },
      ...(timed(exerciseSlug) ? { seconds: { $gt: 0 } } : { reps: { $gt: 0 } }),
    });

    // Group sets by sessionId
    const setsBySession: Record<string, LiftSessionInput['sets']> = {};
    for (const s of sets) {
      const sid = String(s.sessionId);
      if (!setsBySession[sid]) {
        setsBySession[sid] = [];
      }
      setsBySession[sid]!.push({
        seconds: s.seconds,
        rir: s.rir,
        loadUnit: s.loadUnit,
        load: bodyweight(exerciseSlug) ? (s.load ?? 0) : s.load,
        reps: s.reps,
        isWarmup: s.isWarmup,
        status: s.status as SetStatus | undefined,
      });
    }

    const weight = await weightsFor(exerciseSlug);
    const liftSessions: LiftSessionInput[] = activeSessions.map((session) => ({
      ...weight(session.date),
      sessionId: String(session._id),
      date: session.date,
      sets: setsBySession[String(session._id)] ?? [],
    }));
    const progress = calculateLiftProgress(liftSessions, exerciseSlug);
    res.status(200).json(progress);
  } catch {
    res.status(500).json({ error: 'Could not load insights' });
  }
});

// GET /insights/weekly-stats — weekly summary table, trend band, rate history,
// 4/8-week projection, adaptive maintenance estimate, and data-quality flags.
//
// All numbers computed in pure functions; no prose is generated here.
// The UI shows a ⚠️ next to any week row where qualityFlag === true.
insightsRouter.get('/insights/weekly-stats', requireAuth, async (_req, res) => {
  try {
    const { rows, trendPoints, rateHistory } = await loadWeeklyStats();
    const trendBand = computeTrendBand(trendPoints);
    const latestWithMA = [...trendPoints].reverse().find((p) => p.movingAverage !== null);
    const lastMA = latestWithMA?.movingAverage ?? null;
    const projection4 = computeProjection(lastMA, rateHistory, 4);
    const projection8 = computeProjection(lastMA, rateHistory, 8);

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
  } catch {
    res.status(500).json({ error: 'Could not load insights' });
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

    const exerciseDoc =
      (await Exercise.findOne({ slug: exerciseSlug })) ??
      (extraMuscles[exerciseSlug] || isSkill(exerciseSlug)
        ? {
            slug: exerciseSlug,
            name: exerciseName(exerciseSlug),
            type: bodyweight(exerciseSlug) ? ('bodyweight' as const) : ('load' as const),
            increment: bodyweight(exerciseSlug) ? 0 : 2.5,
          }
        : null);
    if (!exerciseDoc) {
      res.status(404).json({ error: `Exercise not found: ${exerciseSlug}` });
      return;
    }
    const exerciseType = exerciseDoc.type;

    // Lookup prescribed rest from plan
    const planDays = await PlanDay.find();
    let prescribedRestSec = 90;
    for (const day of planDays) {
      const found = day.items.find((item) => item.exercise === exerciseSlug);
      if (found && found.restSec) {
        prescribedRestSec = found.restSec;
        break;
      }
    }

    // Lookup all non-deleted sets for this exercise (exact slug only)
    const sets = await SetLog.find({
      exercise: exerciseSlug,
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
        loadUnit: s.loadUnit,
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
            ...completedFilter,
          }).sort({ date: 1, startedAt: 1 })
        : [];
    // The detail API retains dated fallback estimates for older clients.
    const weight = await weightsFor(exerciseSlug, true);
    const exerciseSessions: ExerciseSessionInput[] = sessions.map((session) => ({
      ...weight(session.date),
      sessionId: String(session._id),
      date: session.date,
      sets: setsBySession[String(session._id)] ?? [],
    }));
    const latestPrescription = performedPlan(sessions.at(-1))?.items.find(
      (i) => i.exercise === exerciseSlug,
    );
    if (latestPrescription) prescribedRestSec = latestPrescription.restSec;
    const detail = calculateExerciseDetail({
      exerciseSlug,
      exerciseType,
      gym:
        sessions.at(-1)?.prescription?.program === 'gym' ||
        trainingPeriod(
          trainingSchedule(await Settings.findOne().select('training').lean()),
          getTodayDateIST(),
        ).program === 'gym',
      increment: exerciseDoc.increment,
      prescribedRestSec,
      sessions: exerciseSessions,
    });

    res.status(200).json(detail);
  } catch {
    res.status(500).json({ error: 'Could not load insights' });
  }
});

// GET /insights/effort-balance?week=YYYY-MM-DD — Batch C analytics:
// 1. Share of hard sets at RIR 0-2 & RIR breakdown
// 2. 4-week rolling volume per muscle vs target bands
// 3. Push/Pull ratio & Quad/Hamstring ratio
insightsRouter.get('/insights/effort-balance', requireAuth, async (req, res) => {
  try {
    const weekParam = typeof req.query['week'] === 'string' ? req.query['week'] : undefined;

    res.status(200).json(await loadEffortBalance(weekParam));
  } catch {
    res.status(500).json({ error: 'Could not load insights' });
  }
});

// GET /insights/readiness — calculates transparent readiness score with component breakdown
insightsRouter.get('/insights/readiness', requireAuth, async (_req, res) => {
  try {
    res.status(200).json({ readiness: await loadReadiness() });
  } catch {
    res.status(500).json({ error: 'Could not load insights' });
  }
});

async function loadPRTimeline(exerciseMap: Record<string, string>) {
  const sessions = await Session.find(completedFilter).sort({ date: 1, startedAt: 1, _id: 1 });
  const sessionIds = sessions.map((s) => s._id);

  const sets =
    sessionIds.length > 0
      ? await SetLog.find({
          sessionId: { $in: sessionIds },
          deletedAt: workingSetFilter.deletedAt,
          status: workingSetFilter.status,
          isWarmup: workingSetFilter.isWarmup,
        }).sort({
          setIndex: 1,
          _id: 1,
        })
      : [];

  const setsBySession = new Map<string, PRTimelineSession['sets']>();
  for (const set of sets) {
    const sId = String(set.sessionId);
    if (!setsBySession.has(sId)) {
      setsBySession.set(sId, []);
    }
    setsBySession.get(sId)!.push({
      exercise: set.exercise,
      seconds: set.seconds,
      assistance: set.assistance,
      loadUnit: set.loadUnit,
      load: set.load,
      reps: set.reps,
      isWarmup: set.isWarmup,
    });
  }

  const weight = await weightsFor(
    sets.some((s) => s.exercise === 'weighted-pull-up') ? 'weighted-pull-up' : '',
  );
  const prSessions: PRTimelineSession[] = sessions.map((s) => ({
    ...weight(s.date),
    sessionId: String(s._id),
    date: s.date,
    sets: setsBySession.get(String(s._id)) ?? [],
  }));

  return calculatePRTimeline(prSessions, exerciseMap);
}

// GET /insights/pr-timeline — chronological PR events across all exercises
insightsRouter.get('/insights/pr-timeline', requireAuth, async (_req, res) => {
  try {
    const exercises = await Exercise.find();
    const exerciseMap: Record<string, string> = {};
    for (const ex of exercises) {
      exerciseMap[ex.slug] = ex.name;
    }

    const events = await loadPRTimeline(exerciseMap);
    res.status(200).json({ events });
  } catch {
    res.status(500).json({ error: 'Could not load insights' });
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
      ...completedFilter,
      date: { $gte: weekStart, $lte: weekEnd },
    }).sort({ date: 1 });

    const sessionIds = sessions.map((s) => s._id);
    const sets =
      sessionIds.length > 0
        ? await SetLog.find({ sessionId: { $in: sessionIds }, ...workingSetFilter })
        : [];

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
    const allEvents = await loadPRTimeline(exerciseNameMap);
    const prsThisWeek = allEvents
      .filter(
        (e) =>
          e.date >= weekStart && e.date <= weekEnd && !e.baseline && e.type !== 'first_recorded',
      )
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

    const intro = scheduledGymIntro(trainingSchedule(await Settings.findOne().lean()), weekStart);
    const summary =
      generateWeeklyReviewSummary(metrics) +
      (intro ? `\n- **Working sets in completed sessions**: ${sets.length}. ${intro}` : '');

    res.status(200).json({
      metrics,
      summary,
    });
  } catch {
    res.status(500).json({ error: 'Could not load insights' });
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
      deletedAt: { $exists: false },
      date: { $gte: weekStart, $lte: weekEnd },
      status: 'skipped',
    });

    // Set-level skips within the week's sessions
    const allWeekSessions = await Session.find({
      ...liveSessionFilter,
      date: { $gte: weekStart, $lte: weekEnd },
    });
    const weekSessionIds = allWeekSessions.map((s) => s._id);
    const skippedSets =
      weekSessionIds.length > 0
        ? await SetLog.find({
            sessionId: { $in: weekSessionIds },
            deletedAt: { $exists: false },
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
  } catch {
    res.status(500).json({ error: 'Could not load insights' });
  }
});

// GET /insights/most-skipped-exercises — exercises most frequently skipped (set level)
insightsRouter.get('/insights/most-skipped-exercises', requireAuth, async (_req, res) => {
  try {
    const activeSessions = await Session.find({
      ...liveSessionFilter,
    }).select('_id');
    const activeIds = activeSessions.map((s) => s._id);
    const skippedSets = await SetLog.find({
      sessionId: { $in: activeIds },
      deletedAt: { $exists: false },
      status: 'skipped',
    });

    const exerciseCounts: Record<string, number> = {};
    for (const set of skippedSets) {
      exerciseCounts[set.exercise] = (exerciseCounts[set.exercise] || 0) + 1;
    }

    // Also count exercise-level skips from sessions
    const sessionsWithExerciseSkips = await Session.find({
      _id: { $in: activeIds },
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
  } catch {
    res.status(500).json({ error: 'Could not load insights' });
  }
});

// GET /insights/planned-vs-completed-sets?week=YYYY-MM-DD — planned vs completed sets per muscle
insightsRouter.get('/insights/planned-vs-completed-sets', requireAuth, async (req, res) => {
  try {
    const weekParam = typeof req.query['week'] === 'string' ? req.query['week'] : undefined;
    const { weekStart, weekEnd } = getWeekRange(weekParam);

    // Planned sets per exercise from PlanDay
    const block = trainingSchedule(await Settings.findOne().lean());
    const planDays = plannedTrainingWeek(block, weekStart, await PlanDay.find().lean());
    const plannedByExercise: Record<string, number> = {};
    for (const day of planDays) {
      for (const item of day.items) {
        if (isSkill(item.exercise)) continue;
        plannedByExercise[item.exercise] = (plannedByExercise[item.exercise] || 0) + item.sets;
      }
    }

    // Completed (non-skipped) sets this week
    const sessions = await Session.find({
      date: { $gte: weekStart, $lte: weekEnd },
      ...completedFilter,
    });
    const sessionIds = sessions.map((s) => s._id);
    const completedSets =
      sessionIds.length > 0
        ? await SetLog.find({
            sessionId: { $in: sessionIds },
            ...workingSetFilter,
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
      const muscle = muscleMap.get(slug) ?? extraMuscles[slug] ?? 'other';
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
  } catch {
    res.status(500).json({ error: 'Could not load insights' });
  }
});

// GET /insights/adherence?weeks=N — adherence trend using calculateAdherence()
insightsRouter.get('/insights/adherence', requireAuth, async (req, res) => {
  try {
    const weeksParam =
      typeof req.query['weeks'] === 'string' ? parseInt(req.query['weeks'], 10) : 8;
    const weeks = isNaN(weeksParam) || weeksParam < 1 ? 8 : Math.min(weeksParam, 52);

    const { adherence, weeklyBreakdown } = await loadAdherence(weeks);
    res.status(200).json({ ...adherence, weeklyBreakdown });
  } catch {
    res.status(500).json({ error: 'Could not load insights' });
  }
});
import { performedPlan } from '@fitness-app/shared';
