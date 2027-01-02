import {
  calculateEffortAndBalance,
  calculateFourWeekVolume,
  calculateReadinessScore,
  calculateWeeklyVolume,
  evaluateDeload,
  evaluateStructuredDeload,
  extraMuscles,
  getTodayDateIST,
  getWeekRange,
  isValidWorkingSet,
  scheduledGymIntro,
  trainingSchedule,
  shiftDateIST,
  skills,
  type DeloadSession,
} from '@fitness-app/shared';
import { Exercise } from '../models/Exercise.js';
import { Settings } from '../models/Settings.js';
import { Session, type ISession } from '../models/Session.js';
import { SetLog } from '../models/SetLog.js';
import { DailyLog } from '../models/DailyLog.js';

export async function weightsFor(slug: string, includePrior = false) {
  const weights =
    slug === 'weighted-pull-up' || slug === 'pull-up-bw'
      ? await DailyLog.find({ weightKg: { $gt: 0 } })
          .sort({ date: -1 })
          .select('date weightKg')
          .lean()
      : [];
  return (date: string) => {
    const weight = weights.find((w) => (includePrior ? w.date <= date : w.date === date));
    return weight?.weightKg != null
      ? { bodyweightKg: weight.weightKg, weightDate: weight.date }
      : {};
  };
}

export const workingSetFilter = {
  $nor: [{ exercise: { $in: skills } }],
  deletedAt: { $exists: false },
  status: { $nin: ['skipped', 'planned'] as const },
  isWarmup: { $ne: true },
  reps: { $gte: 1 },
};

// Older Finish actions wrote a BSON date without changing the status.
const legacyFinish = {
  finishedAt: { $type: 'date' as const },
  $or: [{ status: 'in_progress' as const }, { status: { $exists: false as const } }],
};
export const completedFilter = {
  deletedAt: { $exists: false as const },
  $or: [{ status: 'completed' as const }, legacyFinish],
};

// Live volume and skip counts also reflect sets logged during the current workout.
export const liveSessionFilter = {
  deletedAt: completedFilter.deletedAt,
  $or: [...completedFilter.$or, { status: 'in_progress' as const }],
};

// Use lean reads here. Hydration defaults an absent status to planned.
export function analyticsStatus({ status, finishedAt }: Pick<ISession, 'status' | 'finishedAt'>) {
  if (
    (status === undefined || status === 'in_progress') &&
    finishedAt instanceof Date &&
    Number.isFinite(finishedAt.getTime())
  )
    return 'completed';
  return status;
}

export async function loadReadiness() {
  const today = getTodayDateIST();
  const logs = await DailyLog.find({ date: { $gte: shiftDateIST(today, -6), $lte: today } })
    .select('date sleepHours')
    .lean();
  const sleeps = logs
    .map((log) => log.sleepHours)
    .filter((hours): hours is number => typeof hours === 'number' && hours > 0);
  const recentAvgSleep = sleeps.length
    ? Math.round((sleeps.reduce((a, b) => a + b, 0) / sleeps.length) * 10) / 10
    : null;

  // Recovery spacing needs the last completed session even after a week off.
  const lastSession = await Session.findOne({ ...completedFilter, date: { $lte: today } })
    .sort({ date: -1, startedAt: -1 })
    .select('date fatigue')
    .lean();
  return calculateReadinessScore({
    sleepHours: logs.find((log) => log.date === today)?.sleepHours ?? null,
    recentAvgSleep,
    lastSessionFatigue: lastSession?.fatigue ?? null,
    daysSinceLastSession: lastSession?.date
      ? (Date.parse(today) - Date.parse(lastSession.date)) / 86_400_000
      : null,
  });
}

async function loadLiveVolumeInputs(start: string, end: string) {
  const sessions = await Session.find({ date: { $gte: start, $lte: end }, ...liveSessionFilter });
  const sets = sessions.length
    ? await SetLog.find({
        sessionId: { $in: sessions.map((s) => s._id) },
        deletedAt: { $exists: false },
      })
    : [];
  const muscleMap = { ...extraMuscles };
  for (const exercise of await Exercise.find()) {
    muscleMap[exercise.slug] = exercise.primaryMuscle;
  }
  const settings = await Settings.findOne();
  return {
    sessions,
    sets,
    muscleMap,
    targets: settings?.targets,
    schedule: trainingSchedule(settings),
  };
}

export async function loadWeeklyVolume(week = getTodayDateIST()) {
  const { weekStart, weekEnd } = getWeekRange(week);
  const { sets, muscleMap, targets, schedule } = await loadLiveVolumeInputs(weekStart, weekEnd);
  const summary = calculateWeeklyVolume(sets, muscleMap, targets, week);
  const introduction = scheduledGymIntro(schedule, weekStart);
  if (introduction) {
    for (const muscle of summary.muscles) {
      muscle.status = 'unrated';
      muscle.targetMin = muscle.targetMax = null;
    }
  }
  return {
    ...(introduction
      ? { introduction, totalWorkingSets: sets.filter(isValidWorkingSet).length }
      : {}),
    ...summary,
  };
}

export async function loadEffortBalance(referenceDate = getTodayDateIST()) {
  const { windowStart, windowEnd } = calculateFourWeekVolume([], {}, referenceDate);
  const { sessions, sets, muscleMap, targets, schedule } = await loadLiveVolumeInputs(
    windowStart,
    windowEnd,
  );
  const dates = new Map(sessions.map((s) => [String(s._id), s.date]));
  const result = calculateEffortAndBalance({
    referenceDate,
    customBands: targets,
    exerciseMuscleMap: muscleMap,
    sets: sets.map((s) => ({
      date: dates.get(String(s.sessionId)) ?? '',
      exercise: s.exercise,
      rir: s.rir,
      isWarmup: s.isWarmup,
      reps: s.reps ?? 0,
      status: s.status,
    })),
  });
  if (
    [0, 7, 14, 21].some((offset) => scheduledGymIntro(schedule, shiftDateIST(windowStart, offset)))
  ) {
    result.fourWeekVolume.includesGymIntro = true;
    for (const muscle of result.fourWeekVolume.muscles) {
      muscle.status = 'unrated';
      muscle.targetWeeklyMin = muscle.targetWeeklyMax = null;
    }
    for (const ratio of Object.values(result.balanceRatios)) {
      ratio.suggestion =
        'This window includes introductory Gym work. Follow the planned sets and RIR.';
    }
  }
  return result;
}

async function loadDeloadSessions(): Promise<DeloadSession[]> {
  const ids = await SetLog.distinct('sessionId', workingSetFilter);
  const sessions = await Session.find({ ...completedFilter, _id: { $in: ids } })
    .sort({ date: -1, startedAt: -1 })
    .limit(2);
  return Promise.all(
    sessions.map(async (session) => {
      const sets = await SetLog.find({ sessionId: session._id, ...workingSetFilter });
      const exerciseReps: Record<string, number> = {};
      for (const set of sets)
        exerciseReps[set.exercise] = (exerciseReps[set.exercise] ?? 0) + (set.reps ?? 0);
      return {
        date: session.date,
        fatigue: session.fatigue,
        exerciseReps,
        status: 'completed' as const,
        skipReason: session.skipReason,
      };
    }),
  );
}

export async function loadDeload() {
  const recentSessions = await loadDeloadSessions();
  const { weekStart, weekEnd } = getWeekRange();
  const skippedDaysInWeek = await Session.find({
    date: { $gte: weekStart, $lte: weekEnd },
    status: 'skipped',
    skipReason: { $in: ['sick', 'injury_pain'] },
    deletedAt: { $exists: false },
  });
  const logs = await DailyLog.find().sort({ date: -1 }).limit(7);
  const sleeps = logs
    .map((log) => log.sleepHours)
    .filter((hours): hours is number => typeof hours === 'number' && hours > 0);
  const recentAvgSleep = sleeps.length
    ? Math.round((sleeps.reduce((a, b) => a + b, 0) / sleeps.length) * 10) / 10
    : undefined;
  return {
    recommendation: evaluateDeload({ recentSessions, recentAvgSleep, skippedDaysInWeek }),
    structured: evaluateStructuredDeload({ recentSessions, recentAvgSleep }),
  };
}
