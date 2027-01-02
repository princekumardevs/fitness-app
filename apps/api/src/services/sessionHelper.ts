import { Types } from 'mongoose';
import { isHardSet, type PriorWork } from '@fitness-app/shared';
import { Session, type ISession } from '../models/Session.js';
import { Exercise } from '../models/Exercise.js';
import { SetLog, type ISetLog } from '../models/SetLog.js';

export interface PriorSessionSetsInfo {
  target?: PriorWork['target'];
  completeForProgression?: boolean;
  increment?: number;
  sessionDate: string | null;
  sets: Array<{
    _id?: unknown;
    sessionId: unknown;
    exercise: string;
    setIndex: number;
    load?: number;
    loadUnit: 'perHand' | 'total';
    reps?: number;
    seconds?: number;
    assistance?: string;
    rir?: number;
    isWarmup: boolean;
    clientId: string;
    updatedAt: Date | string;
  }>;
}

export async function computeLastSetsByExercise(
  currentSessionId: unknown,
  exerciseSlugs: string[],
  sourceId?: string,
): Promise<Record<string, PriorSessionSetsInfo>> {
  const result: Record<string, PriorSessionSetsInfo> = {};
  if (!exerciseSlugs || exerciseSlugs.length === 0) return result;

  // Preserve the last inserted set per slug, independently of workout date.
  const latest = await SetLog.aggregate<{
    _id: string;
    sessionId: ISetLog['sessionId'];
    date: string;
    latestDate: string;
    increment?: number;
    parent: Pick<ISession, 'finishedAt' | 'status' | 'exercises' | 'prescription' | 'replacements'>;
  }>([
    {
      $match: {
        exercise: { $in: exerciseSlugs },
        deletedAt: { $exists: false },
        ...(sourceId
          ? { sessionId: new Types.ObjectId(sourceId) }
          : currentSessionId
            ? { sessionId: { $ne: currentSessionId } }
            : {}),
      },
    },
    {
      $lookup: {
        from: Session.collection.name,
        localField: 'sessionId',
        foreignField: '_id',
        as: 'parent',
      },
    },
    { $unwind: '$parent' },
    {
      $match: {
        'parent.deletedAt': { $exists: false },
        'parent.status': { $nin: ['skipped', 'planned'] },
      },
    },
    // Keep the historical display order, but don't let a newer skipped
    // or incomplete attempt make an older workout eligible for an increase.
    { $set: { excluded: { $in: ['$status', ['skipped', 'planned']] } } },
    {
      $group: {
        _id: '$exercise',
        latestDate: { $max: '$parent.date' },
        selected: {
          $top: {
            sortBy: { excluded: 1, _id: -1 },
            output: {
              sessionId: '$sessionId',
              date: '$parent.date',
              excluded: '$excluded',
              parent: {
                finishedAt: '$parent.finishedAt',
                status: '$parent.status',
                exercises: '$parent.exercises',
                prescription: '$parent.prescription',
                replacements: '$parent.replacements',
              },
            },
          },
        },
      },
    },
    { $match: { 'selected.excluded': false } },
    { $replaceWith: { $mergeObjects: ['$$ROOT', '$selected'] } },
    {
      $lookup: {
        from: Exercise.collection.name,
        localField: '_id',
        foreignField: 'slug',
        as: 'catalog',
      },
    },
    {
      $project: {
        sessionId: 1,
        date: 1,
        latestDate: 1,
        parent: 1,
        increment: { $first: '$catalog.increment' },
      },
    },
  ]);
  if (!latest.length) return result;
  const sets = await SetLog.find({
    $or: latest.map((row) => ({ exercise: row._id, sessionId: row.sessionId })),
    deletedAt: { $exists: false },
  })
    .sort({ setIndex: 1 })
    .lean();
  for (const row of latest) {
    const rows = sets.filter((s) => s.exercise === row._id);
    const work = rows.filter((s) => !s.isWarmup);
    const target = performedPlan(row.parent)?.items?.find((i) => i.exercise === row._id);
    result[row._id] = {
      ...(row.parent.prescription?.program === 'gym' && target
        ? {
            target: {
              sets: target.sets,
              repMin: target.repMin,
              repMax: target.repMax,
              rir: target.rir,
            },
          }
        : {}),
      sessionDate: row.date ?? null,
      increment: row.increment,
      completeForProgression:
        !sourceId &&
        row.date === row.latestDate &&
        (row.parent.status === 'completed' || (!row.parent.status && !!row.parent.finishedAt)) &&
        !row.parent.exercises?.some((e) => e.exercise === row._id && e.status === 'skipped') &&
        work.length >= (target?.sets ?? 1) &&
        work.every((s) => (!s.status || s.status === 'done') && (s.reps ?? 0) > 0 && s.rir != null),
      sets: rows
        .filter((s) => s.status !== 'skipped' && s.status !== 'planned')
        .map((s) => ({
          _id: s._id ? String(s._id) : undefined,
          sessionId: String(s.sessionId),
          exercise: s.exercise,
          setIndex: s.setIndex,
          load: s.load,
          loadUnit: s.loadUnit,
          reps: s.reps,
          seconds: s.seconds,
          assistance: s.assistance,
          rir: s.rir,
          isWarmup: s.isWarmup,
          clientId: s.clientId,
          updatedAt: s.updatedAt,
        })),
    };
  }
  return result;
}

export interface SessionSummary {
  durationMin: number | null;
  totalHardSets: number;
  hasPR: boolean;
}

type SummarySession = Pick<ISession, 'startedAt' | 'finishedAt'> & { _id: ISetLog['sessionId'] };

export async function withSessionSummaries<T extends SummarySession>(
  page: T[],
): Promise<(T & SessionSummary)[]> {
  if (!page.length) return [];
  const sets = await SetLog.find({
    sessionId: { $in: page.map((s) => s._id) },
    deletedAt: { $exists: false },
  })
    .select('sessionId exercise isWarmup rir load reps status')
    .lean();
  const hardSets = sets.filter(isHardSet);
  const slugs = [...new Set(hardSets.filter((s) => (s.load ?? 0) > 0).map((s) => s.exercise))];
  // The two heaviest distinct sessions suffice to exclude the current session, including ties.
  const best = slugs.length
    ? await SetLog.aggregate<{
        _id: string;
        leaders: { sessionId: ISetLog['sessionId']; load: number }[];
      }>([
        {
          $match: {
            exercise: { $in: slugs },
            load: { $gt: 0 },
            isWarmup: false,
            deletedAt: { $exists: false },
          },
        },
        {
          $group: {
            _id: { exercise: '$exercise', sessionId: '$sessionId' },
            load: { $max: '$load' },
          },
        },
        { $sort: { load: -1 } },
        {
          $group: {
            _id: '$_id.exercise',
            leaders: { $push: { sessionId: '$_id.sessionId', load: '$load' } },
          },
        },
        { $project: { leaders: { $slice: ['$leaders', 2] } } },
      ])
    : [];
  const leaders = new Map(best.map((row) => [row._id, row.leaders]));
  return page.map((session) => {
    const current = hardSets.filter((s) => s.sessionId.equals(session._id));
    const hasPR = current.some((s) => {
      const other = leaders.get(s.exercise)?.find((row) => !row.sessionId.equals(session._id));
      return (s.load ?? 0) > (other?.load ?? 0);
    });
    const durationMin =
      session.startedAt && session.finishedAt
        ? Math.round((session.finishedAt.getTime() - session.startedAt.getTime()) / 60000)
        : null;
    return { ...session, durationMin, totalHardSets: current.length, hasPR };
  });
}
import { performedPlan } from '@fitness-app/shared';
