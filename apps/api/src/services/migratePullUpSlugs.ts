/**
 * migratePullUpSlugs — core migration service
 *
 * Re-keys SetLog documents that have exercise slug in
 * ['weighted-pull-up', 'pull-up', 'pull-up-bw'] to the correct variant:
 *
 *   • session.planDayKey === 'D2'  OR  set.load > 0  → 'weighted-pull-up'
 *   • session.planDayKey === 'D5'  OR  load ≤ 0 / undefined  → 'pull-up-bw'
 *   • Already at the right slug  → skip (not counted)
 */
import { Session } from '../models/Session.js';
import { SetLog } from '../models/SetLog.js';

export interface MigrationResult {
  dryRun: boolean;
  scanned: number;
  toWeighted: number;
  toBW: number;
  ambiguous: number;
  skipped: number;
  errors: string[];
}

const PULL_UP_SLUGS = ['weighted-pull-up', 'pull-up', 'pull-up-bw'] as const;
const WEIGHTED_SLUG = 'weighted-pull-up';
const BW_SLUG = 'pull-up-bw';

/**
 * Core migration logic — usable both from the CLI script runner and from tests.
 */
export async function migratePullUpSlugs(
  opts: { dryRun: boolean } = { dryRun: true },
): Promise<MigrationResult> {
  const result: MigrationResult = {
    dryRun: opts.dryRun,
    scanned: 0,
    toWeighted: 0,
    toBW: 0,
    ambiguous: 0,
    skipped: 0,
    errors: [],
  };

  // Fetch all sets that need attention — includes soft-deleted, skipped, edited.
  // We do NOT filter deletedAt so soft-deleted sets get re-keyed too.
  const allSets = await SetLog.find({
    exercise: { $in: PULL_UP_SLUGS },
  }).lean();

  result.scanned = allSets.length;
  if (allSets.length === 0) return result;

  // Batch-load all sessions referenced by these sets
  const sessionIds = [...new Set(allSets.map((s) => String(s.sessionId)))];
  const sessions = await Session.find({ _id: { $in: sessionIds } })
    .select('_id planDayKey')
    .lean();
  const sessionMap = new Map<string, string>(sessions.map((s) => [String(s._id), s.planDayKey]));

  for (const set of allSets) {
    try {
      const planDayKey = sessionMap.get(String(set.sessionId)) ?? '';
      const hasLoad = typeof set.load === 'number' && set.load > 0;
      const currentSlug = set.exercise;

      let targetSlug: string;

      if (planDayKey === 'D2') {
        targetSlug = WEIGHTED_SLUG;
      } else if (planDayKey === 'D5') {
        targetSlug = BW_SLUG;
      } else if (hasLoad) {
        // Unknown plan day but has real load → weighted
        targetSlug = WEIGHTED_SLUG;
      } else {
        // No load, unknown day → bodyweight
        targetSlug = BW_SLUG;
      }

      // Already at correct slug — skip without counting
      if (currentSlug === targetSlug) {
        result.skipped++;
        continue;
      }

      if (targetSlug === WEIGHTED_SLUG) {
        result.toWeighted++;
      } else {
        result.toBW++;
      }

      if (!opts.dryRun) {
        await SetLog.updateOne({ _id: set._id }, { $set: { exercise: targetSlug } });
      }
    } catch (err) {
      result.errors.push(
        `Set ${String(set._id)}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  return result;
}
