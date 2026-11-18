import { Session } from '../models/Session.js';
import { SetLog } from '../models/SetLog.js';

export interface PurgeResult {
  purgedSessions: number;
  purgedSets: number;
}

/**
 * Permanently removes soft-deleted sessions and their corresponding sets that have been
 * soft-deleted for longer than the retention window (default 30 days).
 *
 * Cascading guarantee: All sets belonging to an expired session are deleted together
 * with their parent session, preventing any orphaned set records.
 */
export async function purgeSoftDeletedRecords(cutoffDate?: Date): Promise<PurgeResult> {
  const cutoff = cutoffDate ?? new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  // 1. Find all soft-deleted sessions older than the cutoff
  const expiredSessions = await Session.find({
    deletedAt: { $exists: true, $ne: null, $lte: cutoff },
  })
    .select('_id')
    .lean();

  const expiredSessionIds = expiredSessions.map((s) => s._id);

  let purgedSets = 0;

  // 2. Cascading delete: permanently delete all sets belonging to the expired sessions
  if (expiredSessionIds.length > 0) {
    const sessionSetsDelete = await SetLog.deleteMany({
      sessionId: { $in: expiredSessionIds },
    });
    purgedSets += sessionSetsDelete.deletedCount ?? 0;
  }

  // 3. Permanently delete any standalone soft-deleted sets older than the cutoff
  const orphanSetsDelete = await SetLog.deleteMany({
    deletedAt: { $exists: true, $ne: null, $lte: cutoff },
  });
  purgedSets += orphanSetsDelete.deletedCount ?? 0;

  // 4. Permanently delete the expired sessions
  const sessionDelete = await Session.deleteMany({
    _id: { $in: expiredSessionIds },
  });
  const purgedSessions = sessionDelete.deletedCount ?? 0;

  return {
    purgedSessions,
    purgedSets,
  };
}
