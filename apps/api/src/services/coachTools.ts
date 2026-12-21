import { weightsFor } from './workoutHistory.js';
import {
  scheduledDays,
  isSkill,
  extraMuscles,
  exerciseName,
  bodyweight,
  getDayKeyFromDate,
  performedPlan,
  shiftDateIST,
  timed,
} from '@fitness-app/shared';
import {
  analyticsStatus,
  completedFilter,
  liveSessionFilter,
  loadDeloadSessions,
  workingSetFilter,
} from './workoutHistory.js';
import { loadAdherence } from './adherence.js';
import { nutritionFacts } from './nutritionCoach.js';
import { Settings } from '../models/Settings.js';
import type { ToolDefinition } from './llm/types.js';
import {
  computeWeightTrend,
  computeWeeklyRows,
  computeWeeklyRateHistory,
  calculateWeeklyVolume,
  calculateEffortAndBalance,
  calculateReadinessScore,
  evaluateDeload,
  evaluateStructuredDeload,
  calculateExerciseDetail,
  getTodayDateIST,
  getWeekRange,
  type DailyWeightEntry,
  type DailyLogEntry,
  type DeloadSession,
  type ExerciseSessionInput,
  type SessionStatus,
  type SkipReason,
  type SetStatus,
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

  const entries: DailyWeightEntry[] = allLogs.map((l) => ({
    date: l.date,
    weightKg: l.weightKg,
  }));

  const points = computeWeightTrend(entries);
  if (!points.some((p) => p.weightKg !== null))
    return { points: [], latest: null, message: 'No weight data logged yet.' };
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
    })),
    latest: latest
      ? {
          date: latest.date,
          weightKg: latest.weightKg,
          movingAverage: latest.movingAverage,
          weeklyRate: latest.weeklyRate,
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
  const rateHistory = computeWeeklyRateHistory(trendPoints);

  return { rows: rows.slice(-8), rateHistory: rateHistory.slice(-8) };
}

export async function get_exercise_history(args: { exerciseSlug: string }) {
  const { exerciseSlug } = args;
  if (typeof exerciseSlug !== 'string' || !exerciseSlug.trim()) {
    return { error: 'exerciseSlug argument is required.' };
  }

  if (isSkill(exerciseSlug)) {
    const ids = (await Session.find(completedFilter).select('_id').lean()).map((s) => s._id);
    const practice = await SetLog.find({
      sessionId: { $in: ids },
      exercise: exerciseSlug,
      status: { $nin: ['skipped', 'planned'] },
      deletedAt: { $exists: false },
      isWarmup: false,
    })
      .sort({ updatedAt: -1 })
      .limit(12)
      .select('seconds reps assistance rir')
      .lean();
    return { practice, skill: true };
  }
  const exerciseDoc =
    (await Exercise.findOne({ slug: exerciseSlug })) ??
    (extraMuscles[exerciseSlug]
      ? {
          slug: exerciseSlug,
          name: exerciseName(exerciseSlug),
          type: bodyweight(exerciseSlug) ? ('bodyweight' as const) : ('load' as const),
          increment: bodyweight(exerciseSlug) ? 0 : 2.5,
        }
      : null);
  if (!exerciseDoc) {
    return { error: `Exercise "${exerciseSlug}" not found in catalog.` };
  }

  const planDays = await PlanDay.find();
  let prescribedRestSec = 90;
  for (const day of planDays) {
    const found = day.items.find((item) => item.exercise === exerciseSlug);
    if (found && found.restSec) {
      prescribedRestSec = found.restSec;
      break;
    }
  }

  const sets = await SetLog.find({
    exercise: exerciseSlug,
    ...workingSetFilter,
  }).sort({ setIndex: 1 });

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
      updatedAt: s.updatedAt ? s.updatedAt.toISOString() : undefined,
    });
  }

  const sessionIds = Object.keys(setsBySession);
  const sessions =
    sessionIds.length > 0
      ? await Session.find({
          _id: { $in: sessionIds },
          ...completedFilter,
          date: { $lte: getTodayDateIST() },
        }).sort({ date: 1, startedAt: 1 })
      : [];
  const weight = await weightsFor(exerciseSlug);
  const exerciseSessions: ExerciseSessionInput[] = sessions.map((s) => ({
    ...weight(s.date),
    sessionId: String(s._id),
    date: s.date,
    sets: setsBySession[String(s._id)] ?? [],
  }));

  const detail = calculateExerciseDetail({
    exerciseSlug,
    exerciseType: exerciseDoc.type,
    increment: exerciseDoc.increment,
    prescribedRestSec,
    sessions: exerciseSessions,
  });

  return {
    exercise: exerciseDoc.name,
    slug: exerciseDoc.slug,
    type: exerciseDoc.type,
    increment: exerciseDoc.increment,
    ...(!detail.bestSet ? { message: 'No completed working sets for this exercise.' } : {}),
    loadUnit: detail.loadUnit,
    bestSet: detail.bestSet,
    volumeTrend: (detail.volumeTrend || []).slice(-6),
    repsAtLoad: (detail.repsAtLoad || []).slice(-6),
    pullUp1RM: exerciseSlug === 'weighted-pull-up' ? detail.pullUp1RM : null,
    stallInfo: detail.volumeTrend.length < 3 ? 'Collecting data' : detail.stallInfo,
    fatigueProfile: detail.fatigueProfile,
    restAdherence: detail.restAdherence,
  };
}

export async function get_volume(args: { week?: string } = {}) {
  const { weekStart, weekEnd } = calculateWeeklyVolume([], {}, undefined, args.week);

  const sessions = await Session.find({
    date: { $gte: weekStart, $lte: weekEnd },
    ...liveSessionFilter,
  });

  const sessionIds = sessions.map((s) => s._id);
  const sets =
    sessionIds.length > 0
      ? await SetLog.find({ sessionId: { $in: sessionIds }, deletedAt: { $exists: false } })
      : [];

  const exercises = await Exercise.find();
  const muscleMap: Record<string, string> = { ...extraMuscles };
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
    (await Settings.findOne())?.targets,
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
  const muscleMap: Record<string, string> = { ...extraMuscles };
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
    ...liveSessionFilter,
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
    reps: s.reps ?? 0,
    status: s.status,
  }));

  const result = calculateEffortAndBalance({
    customBands: (await Settings.findOne())?.targets,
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
  const dailyLogs = await DailyLog.find({
    date: { $gte: shiftDateIST(todayStr, -6), $lte: todayStr },
  }).sort({ date: -1 });
  const latestLog = dailyLogs.find((l) => l.date === todayStr);
  const sleepHours = latestLog?.sleepHours ?? null;

  const sleeps = dailyLogs
    .map((l) => l.sleepHours)
    .filter((s): s is number => typeof s === 'number' && s > 0);
  const recentAvgSleep =
    sleeps.length > 0
      ? Math.round((sleeps.reduce((a, b) => a + b, 0) / sleeps.length) * 10) / 10
      : null;

  const lastSession = await Session.findOne({ ...completedFilter, date: { $lte: todayStr } }).sort({
    date: -1,
    startedAt: -1,
  });
  const lastSessionFatigue = lastSession?.fatigue ?? null;

  let daysSinceLastSession: number | null = null;
  if (lastSession?.date) {
    const todayDate = new Date(todayStr + 'T12:00:00Z');
    const sessionDate = new Date(lastSession.date + 'T12:00:00Z');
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

export async function get_recent_sessions(args: { limit?: number; completedOnly?: boolean } = {}) {
  const limit = Math.min(Math.max(args.limit ?? 5, 1), 10);

  const sessions = await Session.find(
    args.completedOnly
      ? { ...completedFilter, date: { $lte: getTodayDateIST() } }
      : { deletedAt: { $exists: false } },
  )
    .sort({ date: -1, startedAt: -1 })
    .limit(limit)
    .lean();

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
        seconds?: number;
        assistance?: string;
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
        seconds: set.seconds,
        assistance: set.assistance,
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
      planName: s.prescription?.name,
      status: analyticsStatus(s),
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

  const { sessions, adherence } = await loadAdherence(weeks);

  const reasonCounts: Record<string, number> = {};
  for (const s of sessions) {
    if (s.skipReason) {
      reasonCounts[s.skipReason] = (reasonCounts[s.skipReason] || 0) + 1;
    }
  }

  const skippedSets = await SetLog.find({
    sessionId: {
      $in: sessions
        .filter((s) => analyticsStatus(s) === 'completed' || s.status === 'in_progress')
        .map((s) => s._id),
    },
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
  const deloadSessions = await loadDeloadSessions();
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
    message: recommendation.reason,
    suggestEasyReturn: recommendation.suggestEasyReturn,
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

export async function get_plan(args: { todayOnly?: boolean } = {}) {
  const block = (await Settings.findOne().lean())?.block;
  const today = getTodayDateIST();
  const planDays = scheduledDays(block, today) ?? (await PlanDay.find().sort({ key: 1 }));
  const exercises = await Exercise.find();
  const nameMap = new Map(exercises.map((e) => [e.slug, e.name]));

  const sessions = args.todayOnly
    ? await Session.find({ date: today, deletedAt: { $exists: false } })
        .sort({ startedAt: -1 })
        .lean()
    : [];
  const saved =
    sessions.find((s) => analyticsStatus(s) === 'in_progress') ??
    sessions.find((s) => s.status === 'planned') ??
    sessions.find((s) => s.status === 'skipped') ??
    sessions[0];
  const day =
    performedPlan(saved) ??
    planDays.find((d) => d.key === (saved?.planDayKey ?? getDayKeyFromDate(today)));
  const days = (args.todayOnly ? (day ? [day] : []) : planDays).map((d) => ({
    key: d.key,
    name: d.name,
    kind: d.kind,
    items: d.items.map((item) => ({
      exerciseSlug: item.exercise,
      exerciseName: nameMap.get(item.exercise) || exerciseName(item.exercise),
      targetSets: item.sets,
      repMin: item.repMin,
      repMax: item.repMax,
      unit: timed(item.exercise) ? 'seconds' : 'reps',
      perSide: 'perSide' in item && item.perSide === true,
      restSec: item.restSec,
      notes: args.todayOnly ? undefined : sanitizeUserNote(item.notes),
    })),
  }));

  return {
    days,
    ...(args.todayOnly ? { date: today, status: saved ? analyticsStatus(saved) : 'template' } : {}),
  };
}

// ─── Tool Declarations (OpenAI-compatible JSON Schema) ───────────────────────
// Consumed by LlmService.toolCall() for both Groq and Gemini providers.

export const coachFunctionDeclarations: ToolDefinition[] = [
  {
    name: 'get_weight_trend',
    description:
      "Fetches the user's recent bodyweight entries, 7-day moving averages, weekly rate of weight change, and bulk/cut trend status.",
    parameters: {
      type: 'object',
      properties: {
        days: {
          type: 'integer',
          description: 'Number of past days to inspect (default 30).',
        },
      },
    },
  },
  {
    name: 'get_weekly_stats',
    description:
      'Fetches weekly summary table (weight, calories, protein/kg, sleep, steps) and observed rate history. Use nutrition facts for goals.',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'get_exercise_history',
    description:
      'Fetches historical sets, best load/reps, estimated 1RM, volume trend, and stall status for a specific exercise.',
    parameters: {
      type: 'object',
      properties: {
        exerciseSlug: {
          type: 'string',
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
      type: 'object',
      properties: {
        week: {
          type: 'string',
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
      type: 'object',
      properties: {
        week: {
          type: 'string',
          description: 'Date in YYYY-MM-DD format for the reference week (defaults to today).',
        },
      },
    },
  },
  {
    name: 'get_readiness',
    description:
      "Fetches today's recovery readiness score (0-100), rating, and breakdown across sleep duration, session fatigue, and spacing.",
    parameters: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'get_recent_sessions',
    description:
      'Fetches recent logged workout sessions including dates, plan days, exercises performed, loads, reps, RIR, fatigue, and sanitized notes.',
    parameters: {
      type: 'object',
      properties: {
        limit: {
          type: 'integer',
          description: 'Number of recent sessions to retrieve (1 to 10, default 5).',
        },
        completedOnly: { type: 'boolean', description: 'Use true for the last finished workout.' },
      },
    },
  },
  {
    name: 'get_skips',
    description:
      'Fetches workout adherence statistics, missed sessions, skip reasons (illness, fatigue, schedule), and most skipped movements.',
    parameters: {
      type: 'object',
      properties: {
        weeks: {
          type: 'integer',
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
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'get_meals',
    description:
      'Fetches nutritional intake logs (calories, protein in grams, steps, sleep) across recent days.',
    parameters: {
      type: 'object',
      properties: {
        days: {
          type: 'integer',
          description: 'Number of recent days to retrieve (default 7).',
        },
      },
    },
  },
  {
    name: 'get_plan',
    description:
      "Fetches the user's prescribed training split (e.g. Push, Pull, Legs), scheduled exercises, target sets, rep ranges, and rest periods.",
    parameters: {
      type: 'object',
      properties: {
        todayOnly: {
          type: 'boolean',
          description: 'Use true for today, including saved changes and skips.',
        },
      },
    },
  },
  {
    name: 'get_adaptive_nutrition',
    description:
      'Read saved goals, authoritative nutrition review and evidence, recent decisions and comparable weekly context. No writes.',
    parameters: { type: 'object', properties: {} },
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
        return { result: await get_plan(args as { todayOnly?: boolean }) };
      case 'get_adaptive_nutrition':
        return { result: await nutritionFacts() };
      default:
        return { error: `Unknown tool name: ${toolName}` };
    }
  } catch {
    return { error: 'Could not retrieve training data for this tool.' };
  }
}
