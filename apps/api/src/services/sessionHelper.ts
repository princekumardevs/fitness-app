import { Session } from '../models/Session.js';
import { SetLog } from '../models/SetLog.js';

export function getExerciseAliases(slug: string): string[] {
  if (slug === 'pull-up' || slug === 'pullup') return ['pull-up', 'weighted-pull-up', 'pull-up-bw'];
  if (slug === 'weighted-pull-up') return ['weighted-pull-up', 'pull-up', 'pull-up-bw'];
  if (slug === 'pull-up-bw') return ['pull-up-bw', 'pull-up', 'weighted-pull-up'];
  return [slug];
}

export interface PriorSessionSetsInfo {
  sessionDate: string | null;
  sets: Array<{
    _id?: unknown;
    sessionId: unknown;
    exercise: string;
    setIndex: number;
    load?: number;
    loadUnit: 'perHand' | 'total';
    reps?: number;
    rir?: number;
    isWarmup: boolean;
    clientId: string;
    updatedAt: Date | string;
  }>;
}

export async function computeLastSetsByExercise(
  currentSessionId: unknown,
  exerciseSlugs: string[],
): Promise<Record<string, PriorSessionSetsInfo>> {
  const result: Record<string, PriorSessionSetsInfo> = {};
  if (!exerciseSlugs || exerciseSlugs.length === 0) return result;

  await Promise.all(
    exerciseSlugs.map(async (slug) => {
      const aliases = getExerciseAliases(slug);
      const query: Record<string, unknown> = {
        exercise: { $in: aliases },
        deletedAt: { $exists: false },
      };
      if (currentSessionId) {
        query['sessionId'] = { $ne: currentSessionId };
      }

      const lastSet = await SetLog.findOne(query).sort({ _id: -1 }).lean();
      if (!lastSet) return;

      const [priorSession, priorSets] = await Promise.all([
        Session.findById(lastSet.sessionId).lean(),
        SetLog.find({
          sessionId: lastSet.sessionId,
          exercise: { $in: aliases },
          deletedAt: { $exists: false },
        })
          .sort({ setIndex: 1 })
          .lean(),
      ]);

      const entry: PriorSessionSetsInfo = {
        sessionDate: priorSession?.date ?? null,
        sets: priorSets.map((s) => ({
          _id: s._id ? String(s._id) : undefined,
          sessionId: String(s.sessionId),
          exercise: s.exercise,
          setIndex: s.setIndex,
          load: s.load,
          loadUnit: s.loadUnit,
          reps: s.reps,
          rir: s.rir,
          isWarmup: s.isWarmup,
          clientId: s.clientId,
          updatedAt: s.updatedAt,
        })),
      };

      result[slug] = entry;
      for (const a of aliases) {
        result[a] = entry;
      }
    }),
  );

  return result;
}

export interface SessionSummary {
  durationMin: number | null;
  totalHardSets: number;
  hasPR: boolean;
}

export async function computeSessionSummary(sessionId: unknown): Promise<SessionSummary> {
  const session = await Session.findById(sessionId).lean();
  if (!session) return { durationMin: null, totalHardSets: 0, hasPR: false };

  const sets = await SetLog.find({ sessionId, deletedAt: { $exists: false } }).lean();

  const hardSets = sets.filter((s) => !s.isWarmup && s.rir !== undefined && s.rir <= 2);
  const totalHardSets = hardSets.length;

  let durationMin: number | null = null;
  if (session.startedAt && session.finishedAt) {
    durationMin = Math.round(
      (new Date(session.finishedAt).getTime() - new Date(session.startedAt).getTime()) / 60000,
    );
  }

  // PR: any hard set has a load higher than all prior sets for that exercise
  let hasPR = false;
  if (hardSets.length > 0) {
    const slugs = [...new Set(hardSets.map((s) => s.exercise))];
    for (const slug of slugs) {
      const sessionTopLoad = Math.max(
        ...hardSets.filter((s) => s.exercise === slug && s.load != null).map((s) => s.load ?? 0),
      );
      if (sessionTopLoad <= 0) continue;
      const prior = await SetLog.findOne({
        exercise: slug,
        sessionId: { $ne: sessionId },
        load: { $gt: 0 },
        isWarmup: false,
        deletedAt: { $exists: false },
      })
        .sort({ load: -1 })
        .lean();
      if (!prior || (prior.load ?? 0) < sessionTopLoad) {
        hasPR = true;
        break;
      }
    }
  }

  return { durationMin, totalHardSets, hasPR };
}
