import { bodyweight, timed } from './hybrid.js';
import { isRecordEligible, recordKey, topRecordSets } from './livePRs.js';
import { isValidWorkingSet, type SetStatus } from './types.js';

export interface LiftSet {
  rir?: number;
  seconds?: number;
  loadUnit?: 'total' | 'perHand';
  load?: number;
  reps?: number;
  isWarmup?: boolean;
  status?: SetStatus;
  deletedAt?: string | Date | null;
}

export interface LiftSessionInput {
  bodyweightKg?: number;
  weightDate?: string;
  sessionId: string;
  date: string;
  sets: LiftSet[];
}

export interface LiftSessionPoint {
  sets?: LiftSet[];
  repPR?: boolean;
  seconds?: number;
  totalReps?: number;
  totalSeconds?: number;
  added1RM?: number;
  weightDate?: string;
  loadUnit?: 'total' | 'perHand';
  sessionId: string;
  date: string;
  topLoad: number;
  topReps: number;
  /**
   * Estimated 1RM using the Epley formula. Only set when the best set for the
   * session was performed with ≤10 reps; Epley is unreliable above that threshold.
   * For higher-rep sessions use `topLoad` / `topReps` as the progression metric.
   */
  estimated1RM?: number;
  isPR: boolean;
}

export interface ExercisePRs {
  exerciseSlug: string;
  maxLoad: number;
  best1RM: number;
  history: LiftSessionPoint[];
}

/**
 * Calculates estimated 1RM using Epley formula:
 * 1RM = load * (1 + reps / 30)
 * Returns value rounded to 1 decimal place.
 *
 * NOTE: The Epley formula is unreliable above ~10 reps. Use `calculate1RM`
 * only when reps ≤ 10; for higher-rep sets prefer tracking load × reps (volume)
 * or best reps at each load via `calculateRepsAtLoadOverTime`.
 */
export function calculate1RM(load: number, reps: number): number {
  if (load <= 0 || reps <= 0) return 0;
  if (reps === 1) return load;
  const est = load * (1 + reps / 30);
  return Math.round(est * 10) / 10;
}

/** Maximum rep count for which an estimated 1RM is considered reliable. */
export const MAX_REPS_FOR_1RM_ESTIMATE = 10;

/**
 * Processes chronological workout sessions to compute progression history and identify PR milestones.
 *
 * `estimated1RM` on each history point is only populated when the best set for
 * that session used ≤ MAX_REPS_FOR_1RM_ESTIMATE (10) reps; Epley is unreliable
 * above that threshold.
 */
export function matchingLoads<T extends LiftSessionInput>(rows: T[], slug: string) {
  if (bodyweight(slug) || slug === 'weighted-pull-up') return { sessions: rows };
  const unit = [...rows]
    .sort((a, b) => b.date.localeCompare(a.date))
    .flatMap((row) => row.sets)
    .find((s) => isValidWorkingSet(s) && (s.load ?? 0) > 0)?.loadUnit;
  return {
    loadUnit: unit,
    sessions: rows.some((row) => row.sets.some((s) => s.loadUnit !== unit))
      ? rows
          .map((row) => ({ ...row, sets: row.sets.filter((s) => s.loadUnit === unit) }))
          .filter((row) => row.sets.length > 0)
      : rows,
  };
}
export function calculateLiftProgress(
  sessions: LiftSessionInput[],
  exerciseSlug: string,
): ExercisePRs {
  // Sort chronologically ascending
  const sortedSessions = [...matchingLoads(sessions, exerciseSlug).sessions].sort((a, b) =>
    a.date.localeCompare(b.date),
  );

  const bw = bodyweight(exerciseSlug);
  const hold = timed(exerciseSlug);
  const weighted = exerciseSlug === 'weighted-pull-up';
  const variationBests = new Map<string, number>();
  const bestReps = new Map<number, number>();
  let runningMaxLoad = 0;
  let runningBest1RM = 0;
  const history: LiftSessionPoint[] = [];

  for (const session of sortedSessions) {
    // One eligibility rule drives Progress, the saved timeline and live badges.
    const workingSets = session.sets.filter(
      (s) => (hold || s.load != null) && isRecordEligible(exerciseSlug, s),
    );

    if (workingSets.length === 0) continue;

    if (bw) {
      const values = workingSets.map((s) => (hold ? s.seconds : s.reps) ?? 0);
      const variations = workingSets.map((s) => `${recordKey(exerciseSlug, s)}:${s.load ?? 0}`);
      // All attempts in one workout share the same historical baseline.
      const isPR = values.some((value, i) => {
        const previous = variationBests.get(variations[i]!);
        return previous !== undefined && value > previous;
      });
      values.forEach((value, i) => {
        const key = variations[i]!;
        variationBests.set(key, Math.max(value, variationBests.get(key) ?? 0));
      });
      const best = Math.max(...values),
        total = values.reduce((a, b) => a + b, 0);
      history.push({
        sets: workingSets,
        sessionId: session.sessionId,
        date: session.date,
        topLoad: 0,
        topReps: hold ? 0 : best,
        ...(hold ? { seconds: best, totalSeconds: total } : { totalReps: total }),
        isPR,
      });
      continue;
    }
    const top = topRecordSets(exerciseSlug, workingSets);
    const sessionTopLoad = top[0]!.load!;
    const sessionTopReps = Math.max(...top.map((s) => s.reps!));
    let sessionBest1RM = 0;

    for (const set of workingSets) {
      const load = set.load ?? 0;
      const reps = set.reps ?? 0;
      const est1RM =
        reps <= MAX_REPS_FOR_1RM_ESTIMATE
          ? weighted
            ? session.bodyweightKg
              ? calculate1RM(load + session.bodyweightKg, reps)
              : 0
            : calculate1RM(load, reps)
          : 0;

      if (est1RM > sessionBest1RM) {
        sessionBest1RM = est1RM;
      }
    }

    const isFirst = history.length === 0;
    const isWeightPR = sessionTopLoad > runningMaxLoad;
    const is1RMPR = runningBest1RM > 0 && sessionBest1RM > runningBest1RM;
    const previous = bestReps.get(sessionTopLoad);
    const isPR = !isFirst && (isWeightPR || is1RMPR);
    const repPR = previous !== undefined && sessionTopReps > previous;
    bestReps.set(sessionTopLoad, Math.max(previous ?? 0, sessionTopReps));

    if (sessionTopLoad > runningMaxLoad) runningMaxLoad = sessionTopLoad;
    if (sessionBest1RM > runningBest1RM) runningBest1RM = sessionBest1RM;

    const estimated1RM = sessionBest1RM > 0 ? sessionBest1RM : undefined;

    history.push({
      sets: workingSets,
      sessionId: session.sessionId,
      date: session.date,
      loadUnit: workingSets[0]?.loadUnit,
      ...(weighted && estimated1RM && session.bodyweightKg
        ? {
            added1RM: Math.round((estimated1RM - session.bodyweightKg) * 10) / 10,
            weightDate: session.weightDate,
          }
        : {}),
      repPR,
      topLoad: sessionTopLoad,
      topReps: sessionTopReps,
      estimated1RM,
      isPR,
    });
  }

  return {
    exerciseSlug,
    maxLoad: runningMaxLoad,
    best1RM: runningBest1RM,
    history,
  };
}
