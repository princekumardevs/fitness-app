export interface LiftSet {
  load?: number;
  reps?: number;
  isWarmup?: boolean;
}

export interface LiftSessionInput {
  sessionId: string;
  date: string;
  sets: LiftSet[];
}

export interface LiftSessionPoint {
  sessionId: string;
  date: string;
  topLoad: number;
  topReps: number;
  estimated1RM: number;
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
 */
export function calculate1RM(load: number, reps: number): number {
  if (load <= 0 || reps <= 0) return 0;
  if (reps === 1) return load;
  const est = load * (1 + reps / 30);
  return Math.round(est * 10) / 10;
}

/**
 * Processes chronological workout sessions to compute progression history and identify PR milestones.
 */
export function calculateLiftProgress(
  sessions: LiftSessionInput[],
  exerciseSlug: string,
): ExercisePRs {
  // Sort chronologically ascending
  const sortedSessions = [...sessions].sort((a, b) => a.date.localeCompare(b.date));

  let runningMaxLoad = 0;
  let runningBest1RM = 0;
  const history: LiftSessionPoint[] = [];

  for (const session of sortedSessions) {
    const workingSets = session.sets.filter(
      (s) => !s.isWarmup && s.load !== undefined && s.load > 0 && s.reps !== undefined && s.reps > 0,
    );

    if (workingSets.length === 0) continue;

    let sessionTopLoad = 0;
    let sessionTopReps = 0;
    let sessionBest1RM = 0;

    for (const set of workingSets) {
      const load = set.load ?? 0;
      const reps = set.reps ?? 0;
      const est1RM = calculate1RM(load, reps);

      if (load > sessionTopLoad || (load === sessionTopLoad && reps > sessionTopReps)) {
        sessionTopLoad = load;
        sessionTopReps = reps;
      }

      if (est1RM > sessionBest1RM) {
        sessionBest1RM = est1RM;
      }
    }

    const isFirst = history.length === 0;
    const isWeightPR = sessionTopLoad > runningMaxLoad;
    const is1RMPR = sessionBest1RM > runningBest1RM;
    const isPR = isFirst || isWeightPR || is1RMPR;

    if (sessionTopLoad > runningMaxLoad) runningMaxLoad = sessionTopLoad;
    if (sessionBest1RM > runningBest1RM) runningBest1RM = sessionBest1RM;

    history.push({
      sessionId: session.sessionId,
      date: session.date,
      topLoad: sessionTopLoad,
      topReps: sessionTopReps,
      estimated1RM: sessionBest1RM,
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

