import { skills, type DeloadSession } from '@fitness-app/shared';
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

export async function loadDeloadSessions(): Promise<DeloadSession[]> {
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
