import type { DeloadSession } from '@fitness-app/shared';
import { Session } from '../models/Session.js';
import { SetLog } from '../models/SetLog.js';

export const workingSetFilter = {
  deletedAt: { $exists: false },
  status: { $nin: ['skipped', 'planned'] as const },
  isWarmup: { $ne: true },
  reps: { $gte: 1 },
};

export const completedFilter = { deletedAt: { $exists: false }, status: 'completed' } as const;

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
        status: session.status,
        skipReason: session.skipReason,
      };
    }),
  );
}
