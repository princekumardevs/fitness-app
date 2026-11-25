import { Type, type FunctionDeclaration } from '@google/genai';
import {
  computeWeightTrend,
  computeWeeklyRows,
  computeTrendBand,
  computeWeeklyRateHistory,
  computeProjection,
  computeAdaptiveMaintenance,
  calculateWeeklyVolume,
  calculateEffortAndBalance,
  calculateReadinessScore,
  evaluateDeload,
  evaluateStructuredDeload,
  calculateExerciseDetail,
  calculateAdherence,
  getTodayDateIST,
  getWeekRange,
  type DailyWeightEntry,
  type DailyLogEntry,
  type DeloadSession,
  type ExerciseSessionInput,
  type SessionStatus,
  type SkipReason,
  type SetStatus,
  type AdherenceSessionInput,
} from '@fitness-app/shared';
import { DailyLog } from '../models/DailyLog.js';
import { Session } from '../models/Session.js';
import { SetLog } from '../models/SetLog.js';
import { Exercise } from '../models/Exercise.js';
import { PlanDay } from '../models/PlanDay.js';

/**
 * Sanitizes user-entered freeform text to treat it strictly as data,
 * preventing prompt injection from session or daily notes.
 * Strips formatting, clamps length, and labels explicitly as raw user note text.
 */
export function sanitizeUserNote(rawNote?: string | null): string | undefined {
  if (!rawNote || typeof rawNote !== 'string') return undefined;
  const cleaned = rawNote.trim().slice(0, 250);
  if (!cleaned) return undefined;
  return `[User log note: ${JSON.stringify(cleaned)}]`;
}

// ─── Individual Tool Implementations ─────────────────────────────────────────

export async function get_weight_trend(args: { days?: number } = {}) {
  const allLogs = await DailyLog.find().sort({ date: 1 });
  if (allLogs.length === 0) {
    return { points: [], latest: null, message: 'No weight data logged yet.' };
  }

  const entries: DailyWeightEntry[] = allLogs.map((l) => ({
    date: l.date,
    weightKg: l.weightKg,
  }));

  const points = computeWeightTrend(entries);
  const daysLimit = args.days && args.days > 0 ? args.days : 30;
  const filteredPoints = points.slice(-daysLimit);

  const latest = points.length > 0 ? points[points.length - 1] : null;

  return {
    periodDays: daysLimit,
    points: filteredPoints.map((p) => ({
      date: p.date,
      weightKg: p.weightKg,
      movingAverage: p.movingAverage,
      weeklyRate: p.weeklyRate,
      status: p.status,
    })),
    latest: latest
      ? {
          date: latest.date,
          weightKg: latest.weightKg,
          movingAverage: latest.movingAverage,
          weeklyRate: latest.weeklyRate,
          status: latest.status,
        }
      : null,
  };
}

export async function get_weekly_stats() {
  const allLogs = await DailyLog.find().sort({ date: 1 });
  if (allLogs.length === 0) {
    return {
      rows: [],
      trendBand: [],
      rateHistory: [],
      projection4: null,
      projection8: null,
      maintenance: null,
      message: 'No daily logs found.',
    };
  }

  const logEntries: DailyLogEntry[] = allLogs.map((l) => ({
    date: l.date,
    weightKg: l.weightKg ?? null,
    calories: l.calories ?? null,
    proteinG: l.proteinG ?? null,
    steps: l.steps ?? null,
    sleepHours: l.sleepHours ?? null,
  }));

  const rows = computeWeeklyRows(logEntries);

  const weightEntries: DailyWeightEntry[] = logEntries.map((l) => ({
    date: l.date,
    weightKg: l.weightKg,
  }));
  const trendPoints = computeWeightTrend(weightEntries);
  const trendBand = computeTrendBand(trendPoints);
  const rateHistory = computeWeeklyRateHistory(trendPoints);

  const latestWithMA = [...trendPoints].reverse().find((p) => p.movingAverage !== null);
  const lastMA = latestWithMA?.movingAverage ?? null;
  const projection4 = computeProjection(lastMA, rateHistory, 4);
  const projection8 = computeProjection(lastMA, rateHistory, 8);
  const maintenance = computeAdaptiveMaintenance(rows);

  return {
    rows: rows.slice(-8),
    trendBand: trendBand.slice(-14),
    rateHistory: rateHistory.slice(-8),
    projection4,
    projection8,
    maintenance,
  };
}

export async function get_exercise_history(args: { exerciseSlug: string }) {
  const { exerciseSlug } = args;
  if (!exerciseSlug) {
    return { error: 'exerciseSlug argument is required.' };
  }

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
    return { error: `Exercise "${exerciseSlug}" not found in catalog.` };
  }

  const planDays = await PlanDay.find();
  let prescribedRestSec = 90;
  for (const day of planDays) {
    const found = day.items.find((item) => matchingSlugs.includes(item.exercise));
    if (found && found.restSec) {
      prescribedRestSec = found.restSec;
      break;
    }
  }

  const sets = await SetLog.find({
    exercise: { $in: matchingSlugs },
    deletedAt: { $exists: false },
  }).sort({ setIndex: 1 });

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
      updatedAt: s.updatedAt ? s.updatedAt.toISOString() : undefined,
    });
  }

  const sessionIds = Object.keys(setsBySession);
  const sessions =
    sessionIds.length > 0
      ? await Session.find({ _id: { $in: sessionIds }, deletedAt: { $exists: false } })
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

  const latestDaily = await DailyLog.findOne({ weightKg: { $gt: 0 } }).sort({ date: -1 });
  const userBodyweightKg = latestDaily?.weightKg ?? null;

  const detail = calculateExerciseDetail({
    exerciseSlug,
    exerciseType: exerciseDoc.type,
    prescribedRestSec,
    sessions: exerciseSessions,
    userBodyweightKg,
  });

  return {
    exercise: exerciseDoc.name,
    slug: exerciseDoc.slug,
    type: exerciseDoc.type,
    increment: exerciseDoc.increment,
    bestSet: detail.bestSet,
    volumeTrend: (detail.volumeTrend || []).slice(-6),
    repsAtLoad: (detail.repsAtLoad || []).slice(-6),
    pullUp1RM: detail.pullUp1RM,
    stallInfo: detail.stallInfo,
    fatigueProfile: detail.fatigueProfile,
    restAdherence: detail.restAdherence,
  };
}

export async function get_volume(args: { week?: string } = {}) {
  const { weekStart, weekEnd } = calculateWeeklyVolume([], {}, undefined, args.week);

  const sessions = await Session.find({
    date: { $gte: weekStart, $lte: weekEnd },
    deletedAt: { $exists: false },
    status: { $in: ['completed', 'in_progress'] },
  });

  const sessionIds = sessions.map((s) => s._id);
  const sets =
    sessionIds.length > 0
      ? await SetLog.find({ sessionId: { $in: sessionIds }, deletedAt: { $exists: false } })
      : [];

  const exercises = await Exercise.find();
  const muscleMap: Record<string, string> = {};
  for (const ex of exercises) {
    muscleMap[ex.slug] = ex.primaryMuscle;
  }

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
    undefined,
    args.week,
  );

  return {
    weekStart: summary.weekStart,
    weekEnd: summary.weekEnd,
    totalHardSets: summary.totalHardSets,
    muscles: summary.muscles,
  };
}

export async function get_effort_balance(args: { week?: string } = {}) {
  const exercises = await Exercise.find();
  const muscleMap: Record<string, string> = {};
  for (const ex of exercises) {
    muscleMap[ex.slug] = ex.primaryMuscle;
  }

  const refDateStr = args.week ?? getTodayDateIST();
  const { windowStart, windowEnd } = calculateEffortAndBalance({
    sets: [],
    exerciseMuscleMap: muscleMap,
    referenceDate: refDateStr,
  }).fourWeekVolume;

  const sessions = await Session.find({
    date: { $gte: windowStart, $lte: windowEnd },
    deletedAt: { $exists: false },
  });

  const sessionIds = sessions.map((s) => s._id);
  const sessionDateMap = new Map<string, string>();
  for (const s of sessions) {
    sessionDateMap.set(String(s._id), s.date);
  }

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
  }));

  const result = calculateEffortAndBalance({
    sets: timedSets,
    exerciseMuscleMap: muscleMap,
    referenceDate: refDateStr,
  });

  return {
    referenceDate: refDateStr,
    effortShare: result.effortShare,
    fourWeekVolume: result.fourWeekVolume,
    balanceRatios: result.balanceRatios,
  };
}

export async function get_readiness() {
  const todayStr = getTodayDateIST();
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

  const lastSession = await Session.findOne({ deletedAt: { $exists: false } }).sort({
    date: -1,
    startedAt: -1,
  });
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

  if (!readiness) {
    return { readiness: null, message: 'Insufficient sleep/fatigue data to compute readiness.' };
  }

  return { readiness };
}

export async function get_recent_sessions(args: { limit?: number } = {}) {
  const limit = Math.min(Math.max(args.limit ?? 5, 1), 10);

  const sessions = await Session.find({ deletedAt: { $exists: false } })
    .sort({ date: -1, startedAt: -1 })
    .limit(limit);

  if (sessions.length === 0) {
    return { sessions: [], message: 'No workout sessions logged yet.' };
  }

  const sessionIds = sessions.map((s) => s._id);
  const sets = await SetLog.find({
    sessionId: { $in: sessionIds },
    deletedAt: { $exists: false },
  }).sort({ setIndex: 1 });

  const setsBySession = new Map<string, typeof sets>();
  for (const set of sets) {
    const sid = String(set.sessionId);
    if (!setsBySession.has(sid)) {
      setsBySession.set(sid, []);
    }
    setsBySession.get(sid)!.push(set);
  }

  const exercises = await Exercise.find();
  const nameMap = new Map(exercises.map((e) => [e.slug, e.name]));

  const formattedSessions = sessions.map((s) => {
    const sessionSets = setsBySession.get(String(s._id)) ?? [];
    const exerciseGroupMap = new Map<
      string,
      Array<{
        setIndex: number;
        load?: number;
        loadUnit: string;
        reps?: number;
        rir?: number;
        isWarmup: boolean;
        status?: string;
      }>
    >();

    for (const set of sessionSets) {
      if (!exerciseGroupMap.has(set.exercise)) {
        exerciseGroupMap.set(set.exercise, []);
      }
      exerciseGroupMap.get(set.exercise)!.push({
        setIndex: set.setIndex,
        load: set.load,
        loadUnit: set.loadUnit,
        reps: set.reps,
        rir: set.rir,
        isWarmup: set.isWarmup,
        status: set.status,
      });
    }

    const exercisesSummary = Array.from(exerciseGroupMap.entries()).map(([slug, setsList]) => ({
      exerciseSlug: slug,
      exerciseName: nameMap.get(slug) || slug,
      sets: setsList,
    }));

    return {
      date: s.date,
      planDayKey: s.planDayKey,
      status: s.status,
      fatigue: s.fatigue,
      exercises: exercisesSummary,
      userNotes: sanitizeUserNote(s.notes),
      skipReason: s.skipReason,
      skipNote: sanitizeUserNote(s.skipNote),
    };
  });

  return { sessions: formattedSessions };
}

export async function get_skips(args: { weeks?: number } = {}) {
  const weeksParam = args.weeks ?? 4;
  const weeks = Math.min(Math.max(weeksParam, 1), 52);

  const refDateStr = getTodayDateIST();
  const [ry, rm, rd] = refDateStr.split('-').map(Number);
  const fromDate = new Date(Date.UTC(ry ?? 2026, (rm ?? 1) - 1, (rd ?? 1) - weeks * 7, 12, 0, 0));
  const fromStr = fromDate.toISOString().slice(0, 10);

  const sessions = await Session.find({
    date: { $gte: fromStr },
    status: { $in: ['completed', 'skipped'] },
    deletedAt: { $exists: false },
  }).sort({ date: 1 });

  const adherenceInputs: AdherenceSessionInput[] = sessions.map((s) => ({
    date: s.date,
    status: (s.status ?? 'completed') as SessionStatus,
    skipReason: s.skipReason as SkipReason | undefined,
  }));

  const adherence = calculateAdherence(adherenceInputs);

  const reasonCounts: Record<string, number> = {};
  for (const s of sessions) {
    if (s.skipReason) {
      reasonCounts[s.skipReason] = (reasonCounts[s.skipReason] || 0) + 1;
    }
  }

  const skippedSets = await SetLog.find({
    status: 'skipped',
    deletedAt: { $exists: false },
  });

  const exerciseCounts: Record<string, number> = {};
  for (const set of skippedSets) {
    exerciseCounts[set.exercise] = (exerciseCounts[set.exercise] || 0) + 1;
    if (set.skipReason) {
      reasonCounts[set.skipReason] = (reasonCounts[set.skipReason] || 0) + 1;
    }
  }

  const reasonBreakdown = Object.entries(reasonCounts)
    .map(([reason, count]) => ({ reason, count }))
    .sort((a, b) => b.count - a.count);

  const exerciseSlugs = Object.keys(exerciseCounts);
  const exercises =
    exerciseSlugs.length > 0 ? await Exercise.find({ slug: { $in: exerciseSlugs } }) : [];
  const nameMap = new Map(exercises.map((e) => [e.slug, e.name]));

  const mostSkippedExercises = Object.entries(exerciseCounts)
    .map(([slug, count]) => ({ slug, name: nameMap.get(slug) || slug, count }))
    .sort((a, b) => b.count - a.count);

  return {
    evaluatedWeeks: weeks,
    adherence,
    reasonBreakdown,
    mostSkippedExercises,
  };
}

export async function get_deload() {
  const sessions = await Session.find({
    status: { $ne: 'skipped' },
    deletedAt: { $exists: false },
  })
    .sort({ date: -1, startedAt: -1 })
    .limit(2);

  const deloadSessions: DeloadSession[] = [];
  for (const session of sessions) {
    const sets = await SetLog.find({
      sessionId: session._id,
      isWarmup: false,
      deletedAt: { $exists: false },
    });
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

  const { weekStart, weekEnd } = getWeekRange();
  const skippedThisWeek = await Session.find({
    date: { $gte: weekStart, $lte: weekEnd },
    status: 'skipped',
    skipReason: { $in: ['sick', 'injury_pain'] },
    deletedAt: { $exists: false },
  });
  const skippedDaysInWeek: DeloadSession[] = skippedThisWeek.map((s) => ({
    date: s.date,
    exerciseReps: {},
    status: 'skipped' as SessionStatus,
    skipReason: s.skipReason as SkipReason | undefined,
  }));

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

  return {
    suggestDeload: recommendation.suggestDeload,
    reasons: structured.reasons,
    actions: structured.actions,
    overallSeverity: structured.overallSeverity,
    formula: structured.formula,
  };
}

export async function get_meals(args: { days?: number } = {}) {
  const daysLimit = Math.min(Math.max(args.days ?? 7, 1), 30);
  const dailyLogs = await DailyLog.find().sort({ date: -1 }).limit(daysLimit);

  if (dailyLogs.length === 0) {
    return { days: [], message: 'No nutritional logs found.' };
  }

  const days = dailyLogs.reverse().map((l) => ({
    date: l.date,
    calories: l.calories ?? null,
    proteinG: l.proteinG ?? null,
    steps: l.steps ?? null,
    sleepHours: l.sleepHours ?? null,
    userNote: sanitizeUserNote(l.note),
  }));

  return { days };
}

export async function get_plan() {
  const planDays = await PlanDay.find().sort({ key: 1 });
  const exercises = await Exercise.find();
  const nameMap = new Map(exercises.map((e) => [e.slug, e.name]));

  const days = planDays.map((d) => ({
    key: d.key,
    name: d.name,
    kind: d.kind,
    items: d.items.map((item) => ({
      exerciseSlug: item.exercise,
      exerciseName: nameMap.get(item.exercise) || item.exercise,
      targetSets: item.sets,
      repMin: item.repMin,
      repMax: item.repMax,
      restSec: item.restSec,
      notes: sanitizeUserNote(item.notes),
    })),
  }));

  return { days };
}

// ─── Gemini Function Declarations ───────────────────────────────────────────

export const coachFunctionDeclarations: FunctionDeclaration[] = [
  {
    name: 'get_weight_trend',
    description:
      'Fetches the user’s recent bodyweight entries, 7-day moving averages, weekly rate of weight change, and bulk/cut trend status.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        days: {
          type: Type.INTEGER,
          description: 'Number of past days to inspect (default 30).',
        },
      },
    },
  },
  {
    name: 'get_weekly_stats',
    description:
      'Fetches weekly summary table (weight, calories, protein/kg, sleep, steps), trend band corridor, rate history, 4/8-week forward projections, and adaptive maintenance calorie estimate.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'get_exercise_history',
    description:
      'Fetches historical sets, best load/reps, estimated 1RM, volume trend, and stall status for a specific exercise.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        exerciseSlug: {
          type: Type.STRING,
          description:
            'Slug identifier of the exercise (e.g. "incline-db-press", "weighted-pull-up", "bulgarian-split-squat").',
        },
      },
      required: ['exerciseSlug'],
    },
  },
  {
    name: 'get_volume',
    description:
      'Fetches weekly hard sets per muscle group versus target volume bands (maintenance, MEV, MRV).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        week: {
          type: Type.STRING,
          description:
            'Date within the target week in YYYY-MM-DD format (defaults to current week).',
        },
      },
    },
  },
  {
    name: 'get_effort_balance',
    description:
      'Fetches training effort distribution (RIR 0-2 share vs RIR 3+), 4-week rolling muscle volume, and push/pull + quad/hamstring ratios.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        week: {
          type: Type.STRING,
          description: 'Date in YYYY-MM-DD format for the reference week (defaults to today).',
        },
      },
    },
  },
  {
    name: 'get_readiness',
    description:
      'Fetches today’s recovery readiness score (0-100), rating, and breakdown across sleep duration, session fatigue, and spacing.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'get_recent_sessions',
    description:
      'Fetches recent logged workout sessions including dates, plan days, exercises performed, loads, reps, RIR, fatigue, and sanitized notes.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        limit: {
          type: Type.INTEGER,
          description: 'Number of recent sessions to retrieve (1 to 10, default 5).',
        },
      },
    },
  },
  {
    name: 'get_skips',
    description:
      'Fetches workout adherence statistics, missed sessions, skip reasons (illness, fatigue, schedule), and most skipped movements.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        weeks: {
          type: Type.INTEGER,
          description: 'Number of past weeks to evaluate (default 4).',
        },
      },
    },
  },
  {
    name: 'get_deload',
    description:
      'Evaluates systemic fatigue, consecutive rep performance drops, and sleep debt to determine if a deload week is recommended.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'get_meals',
    description:
      'Fetches nutritional intake logs (calories, protein in grams, steps, sleep) across recent days.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        days: {
          type: Type.INTEGER,
          description: 'Number of recent days to retrieve (default 7).',
        },
      },
    },
  },
  {
    name: 'get_plan',
    description:
      'Fetches the user’s prescribed training split (e.g. Push, Pull, Legs), scheduled exercises, target sets, rep ranges, and rest periods.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
];

// ─── Dispatcher ─────────────────────────────────────────────────────────────

export async function executeCoachTool(
  toolName: string,
  args: Record<string, unknown> = {},
): Promise<{ result?: Record<string, unknown>; error?: string }> {
  try {
    switch (toolName) {
      case 'get_weight_trend':
        return { result: await get_weight_trend(args as { days?: number }) };
      case 'get_weekly_stats':
        return { result: await get_weekly_stats() };
      case 'get_exercise_history':
        return { result: await get_exercise_history(args as { exerciseSlug: string }) };
      case 'get_volume':
        return { result: await get_volume(args as { week?: string }) };
      case 'get_effort_balance':
        return { result: await get_effort_balance(args as { week?: string }) };
      case 'get_readiness':
        return { result: await get_readiness() };
      case 'get_recent_sessions':
        return { result: await get_recent_sessions(args as { limit?: number }) };
      case 'get_skips':
        return { result: await get_skips(args as { weeks?: number }) };
      case 'get_deload':
        return { result: await get_deload() };
      case 'get_meals':
        return { result: await get_meals(args as { days?: number }) };
      case 'get_plan':
        return { result: await get_plan() };
      default:
        return { error: `Unknown tool name: ${toolName}` };
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { error: `Tool execution failed for ${toolName}: ${message}` };
  }
}
