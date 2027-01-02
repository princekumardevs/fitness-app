import { usesTotalLoad } from './progression.js';
import { matchingLoads, calculate1RM, MAX_REPS_FOR_1RM_ESTIMATE } from './prs.js';
import { isValidWorkingSet, type SetStatus } from './types.js';

// ─── Interfaces ──────────────────────────────────────────────────────────────

export interface ExerciseSetInput {
  loadUnit?: 'total' | 'perHand';
  load?: number;
  reps?: number;
  rir?: number;
  isWarmup?: boolean;
  status?: SetStatus;
  deletedAt?: string | Date | null;
  updatedAt?: string; // ISO timestamp
}

export interface ExerciseSessionInput {
  bodyweightKg?: number;
  weightDate?: string;
  sessionId: string;
  date: string;
  sets: ExerciseSetInput[];
}

export interface BestSetResult {
  sessionId: string;
  date: string;
  load: number | null;
  reps: number;
  rir?: number;
  estimated1RM?: number;
}

export interface LoadRepsPoint {
  date: string;
  sessionId: string;
  reps: number[];
  maxReps: number;
  totalReps: number;
}

export interface LoadGroup {
  load: number;
  history: LoadRepsPoint[];
}

export interface VolumeTrendPoint {
  sessionId: string;
  date: string;
  totalVolume: number;
  totalReps: number;
  totalSets: number;
}

export interface WeightedPullUp1RMResult {
  sessionDate?: string;
  weightDate?: string;
  bodyweightKg: number;
  addedLoad: number;
  effectiveLoad: number;
  reps: number;
  total1RM: number;
  added1RM: number;
}

export interface StallDetectionResult {
  isStalled: boolean;
  sessionsChecked: number;
  reason: string;
  suggestions: string[];
}

export type FatigueRating = 'resilient' | 'moderate' | 'high_fatigue';

export interface FatigueProfilePoint {
  sessionId: string;
  date: string;
  firstSetReps: number;
  lastSetReps: number;
  repDrop: number;
  dropPercentage: number;
  rating: FatigueRating;
}

export type RestAdherenceStatus = 'on_target' | 'rushing' | 'resting_too_long' | 'no_data';

export interface RestAdherenceResult {
  prescribedRestSec: number;
  averageActualRestSec: number | null;
  adherencePercentage: number | null;
  status: RestAdherenceStatus;
}

export interface ExerciseDetailCompositeInput {
  gym?: boolean;
  exerciseSlug: string;
  exerciseType: 'load' | 'bodyweight' | 'timed';
  prescribedRestSec: number;
  sessions: ExerciseSessionInput[];
  increment?: number;
  userBodyweightKg?: number | null;
}

export interface ExerciseDetailResult {
  loadUnit?: 'total' | 'perHand';
  exerciseSlug: string;
  bestSet: BestSetResult | null;
  volumeTrend: VolumeTrendPoint[];
  repsAtLoad: LoadGroup[];
  pullUp1RM: WeightedPullUp1RMResult | null;
  stallInfo: StallDetectionResult;
  fatigueProfile: FatigueProfilePoint[];
  restAdherence: RestAdherenceResult;
}

// ─── 1. findBestSet ──────────────────────────────────────────────────────────

/**
 * Finds the all-time best set for an exercise.
 *
 * Formula / Criteria:
 *   - Load exercises: highest estimated 1RM (Epley formula: load * (1 + reps/30)).
 *     `estimated1RM` is only populated when reps ≤ MAX_REPS_FOR_1RM_ESTIMATE (10);
 *     Epley is unreliable above that threshold. For higher-rep sets the caller
 *     should use `repsAtLoad` (best reps at each load) as the progression metric.
 *   - Bodyweight / 0 load: highest reps count.
 *   - Warmups are strictly ignored.
 */
export function findBestSet(sessions: ExerciseSessionInput[]): BestSetResult | null {
  let best: BestSetResult | null = null;
  let highestScore = -1;

  for (const session of sessions) {
    for (const set of session.sets) {
      if (!isValidWorkingSet(set)) continue;
      const reps = set.reps ?? 0;

      const load = typeof set.load === 'number' && !isNaN(set.load) ? set.load : null;
      let score = 0;
      let est1RM: number | undefined;

      if (load !== null && load > 0) {
        const rawEst = calculate1RM(load, reps);
        score = rawEst;
        // Only expose the estimate when Epley is reliable (≤ 10 reps)
        if (reps <= MAX_REPS_FOR_1RM_ESTIMATE) {
          est1RM = rawEst;
        }
      } else {
        // Bodyweight or no load: score by reps
        score = reps;
      }

      if (score > highestScore) {
        highestScore = score;
        best = {
          sessionId: session.sessionId,
          date: session.date,
          load,
          reps,
          rir: set.rir,
          estimated1RM: est1RM,
        };
      }
    }
  }

  return best;
}

// ─── 2. calculateRepsAtLoadOverTime ───────────────────────────────────────────

/**
 * Groups working sets by load (kg) and tracks rep counts over chronological sessions.
 * Allows visualizing how rep strength grew at 10kg, 12.5kg, 15kg, etc.
 */
export function calculateRepsAtLoadOverTime(sessions: ExerciseSessionInput[]): LoadGroup[] {
  const sortedSessions = [...sessions].sort((a, b) => a.date.localeCompare(b.date));
  const loadMap = new Map<number, LoadRepsPoint[]>();

  for (const session of sortedSessions) {
    // Group sets within this session by load
    const sessionLoadSets = new Map<number, number[]>();

    for (const set of session.sets) {
      if (!isValidWorkingSet(set)) continue;
      const reps = set.reps ?? 0;

      const load = typeof set.load === 'number' && !isNaN(set.load) ? set.load : 0;
      const currentList = sessionLoadSets.get(load) ?? [];
      currentList.push(reps);
      sessionLoadSets.set(load, currentList);
    }

    for (const [load, repsArray] of sessionLoadSets.entries()) {
      const maxReps = Math.max(...repsArray);
      const totalReps = repsArray.reduce((acc, r) => acc + r, 0);

      const history = loadMap.get(load) ?? [];
      history.push({
        date: session.date,
        sessionId: session.sessionId,
        reps: repsArray,
        maxReps,
        totalReps,
      });
      loadMap.set(load, history);
    }
  }

  return [...loadMap.entries()]
    .sort(([loadA], [loadB]) => loadA - loadB)
    .map(([load, history]) => ({
      load,
      history,
    }));
}

// ─── 3. calculateVolumeTrend ─────────────────────────────────────────────────

/**
 * Calculates total session volume (load * reps) or total reps for bodyweight over time.
 *
 * Formula:
 *   volume = sum(load * reps) across working sets
 *   (or sum(reps) if bodyweight exercise)
 */
export function calculateVolumeTrend(
  sessions: ExerciseSessionInput[],
  exerciseType: 'load' | 'bodyweight' | 'timed' = 'load',
): VolumeTrendPoint[] {
  const sortedSessions = [...sessions].sort((a, b) => a.date.localeCompare(b.date));
  const result: VolumeTrendPoint[] = [];

  for (const session of sortedSessions) {
    const workingSets = session.sets.filter((s) => isValidWorkingSet(s));
    if (workingSets.length === 0) continue;

    let totalVolume = 0;
    let totalReps = 0;

    for (const set of workingSets) {
      const reps = set.reps ?? 0;
      const load = typeof set.load === 'number' && !isNaN(set.load) ? set.load : 0;

      totalReps += reps;
      if (exerciseType === 'bodyweight' && load === 0) {
        totalVolume += reps;
      } else {
        totalVolume += Math.round(load * reps * 10) / 10;
      }
    }

    result.push({
      sessionId: session.sessionId,
      date: session.date,
      totalVolume: Math.round(totalVolume * 10) / 10,
      totalReps,
      totalSets: workingSets.length,
    });
  }

  return result;
}

// ─── 4. calculateWeightedPullUp1RM ───────────────────────────────────────────

/**
 * Computes 1RM for weighted pull-ups including bodyweight.
 *
 * Formula:
 *   effectiveLoad = bodyweightKg + addedLoadKg
 *   total1RM = effectiveLoad * (1 + reps / 30) (Epley)
 *   added1RM = total1RM - bodyweightKg
 *
 * Returns null if bodyweightKg is not provided or <= 0.
 */
export function calculateWeightedPullUp1RM(
  bodyweightKg: number,
  addedLoadKg: number,
  reps: number,
): WeightedPullUp1RMResult | null {
  if (bodyweightKg <= 0 || isNaN(bodyweightKg)) return null;
  if (reps <= 0 || reps > MAX_REPS_FOR_1RM_ESTIMATE || isNaN(reps)) return null;

  const addedLoad = Math.max(
    0,
    typeof addedLoadKg === 'number' && !isNaN(addedLoadKg) ? addedLoadKg : 0,
  );
  const effectiveLoad = bodyweightKg + addedLoad;

  let total1RM: number;
  if (reps === 1) {
    total1RM = effectiveLoad;
  } else {
    total1RM = Math.round(effectiveLoad * (1 + reps / 30) * 10) / 10;
  }

  const added1RM = Math.round((total1RM - bodyweightKg) * 10) / 10;

  return {
    bodyweightKg,
    addedLoad,
    effectiveLoad,
    reps,
    total1RM,
    added1RM,
  };
}

// ─── 5. detectExerciseStall ───────────────────────────────────────────────────

/**
 * Evaluates whether an exercise has stalled over the last 3 sessions.
 *
 * Stall condition:
 *   Checked over 3 consecutive sessions. If max reps at top load have not
 *   increased (or both max load and total reps are stagnant/declining),
 *   isStalled = true.
 *
 * Specific suggestions:
 *   - Dumbbell exercises at >= 15kg cap:
 *     Progress with tempo (3s eccentric), 2s pause at deep stretch, or 1 extra back-off set.
 *   - Bodyweight exercises:
 *     Add load (backpack / belt with 2.5kg) or add an extra set.
 *   - Standard load:
 *     Micro-load (+1.25kg), add 1 working set, or take a 1-week deload on this lift.
 */
export function detectExerciseStall(
  sessions: ExerciseSessionInput[],
  options: {
    type: 'load' | 'bodyweight' | 'timed';
    currentLoad?: number;
    gym?: boolean;
    slug?: string;
    increment?: number;
  },
): StallDetectionResult {
  const validSessions = [...sessions]
    .filter((s) => s.sets.some((x) => isValidWorkingSet(x)))
    .sort((a, b) => a.date.localeCompare(b.date));

  // Must have at least 3 valid completed sessions
  if (validSessions.length < 3) {
    return {
      isStalled: false,
      sessionsChecked: validSessions.length,
      reason: 'At least 3 completed sessions required to evaluate stall status.',
      suggestions: [],
    };
  }

  // Inspect the last 3 valid sessions
  const last3 = validSessions.slice(-3);

  // Get top working set stats for each session
  const stats = last3.map((s) => {
    const working = s.sets.filter((x) => isValidWorkingSet(x));
    const topLoad = Math.max(0, ...working.map((w) => w.load ?? 0));
    const topRepsAtTopLoad = Math.max(
      0,
      ...working.filter((w) => (w.load ?? 0) === topLoad).map((w) => w.reps ?? 0),
    );
    const totalReps = working.reduce((sum, w) => sum + (w.reps ?? 0), 0);
    return { topLoad, topRepsAtTopLoad, totalReps };
  });

  const [s1, , s3] = stats as [(typeof stats)[0], (typeof stats)[0], (typeof stats)[0]];

  // Progression check: Did either load increase or top reps increase from s1 to s3?
  const isProgressing =
    s3.topLoad > s1.topLoad ||
    (s3.topLoad === s1.topLoad && s3.topRepsAtTopLoad > s1.topRepsAtTopLoad) ||
    s3.totalReps > s1.totalReps;

  if (isProgressing) {
    return {
      isStalled: false,
      sessionsChecked: 3,
      reason: 'Performance is actively progressing across recent sessions.',
      suggestions: [],
    };
  }

  // Stalled! Formulate recommendations based on equipment cap and exercise type
  const isDBCap =
    options.type === 'load' &&
    !usesTotalLoad(options.slug ?? '') &&
    (options.currentLoad ?? s3.topLoad) >= 15;
  const isBodyweight = options.type === 'bodyweight';

  const suggestions: string[] = [];

  if (options.gym) {
    suggestions.push(
      'Check the station setup and build reps at your prescribed RIR before increasing load.',
    );
  } else if (isDBCap) {
    suggestions.push(
      'Dumbbell 15kg cap reached: Progress via tempo with a 3-second eccentric on every rep.',
      'Add a 2-second pause in the fully stretched position to increase mechanical tension.',
      'Add 1 back-off set or increase target rep range (e.g. up to 15–20 reps).',
    );
  } else if (isBodyweight) {
    suggestions.push(
      ...(options.increment === 0 && !s3.topLoad
        ? []
        : ['Add external load: wear a weighted backpack or dip belt with +2.5kg.']),
      'Introduce pause reps or slow 3-second eccentric cadence.',
      'Add 1 extra working set to accumulate additional volume.',
    );
  } else {
    suggestions.push(
      ...(options.increment === 0 || options.type === 'timed'
        ? []
        : ['Micro-load with smaller jumps (+1.25kg or +1kg) if available.']),
      `Add 1 working set to break through the volume threshold.`,
      `Consider a 1-week deload on this exercise (reduce sets by ~40%) to shed accumulated fatigue.`,
    );
  }

  return {
    isStalled: true,
    sessionsChecked: 3,
    reason: `Performance unchanged across 3 consecutive sessions (${s3.topLoad}kg × ${s3.topRepsAtTopLoad} reps).`,
    suggestions,
  };
}

// ─── 6. calculateFatigueProfile ───────────────────────────────────────────────

/**
 * Evaluates the intra-session fatigue profile (rep drop from first working set to last working set).
 *
 * Formula:
 *   repDrop = firstSetReps - lastSetReps
 *   dropPercentage = round((repDrop / firstSetReps) * 100)
 *
 * Ratings:
 *   dropPercentage <= 15% -> 'resilient' (exceptional endurance)
 *   15% < dropPercentage <= 35% -> 'moderate' (normal working fatigue)
 *   dropPercentage > 35% -> 'high_fatigue' (steep drop, consider longer rest periods)
 */
export function calculateFatigueProfile(sessions: ExerciseSessionInput[]): FatigueProfilePoint[] {
  const sortedSessions = [...sessions].sort((a, b) => a.date.localeCompare(b.date));
  const result: FatigueProfilePoint[] = [];

  for (const session of sortedSessions) {
    const workingSets = session.sets.filter((s) => isValidWorkingSet(s));
    // Requires at least 2 working sets to measure drop
    if (workingSets.length < 2) continue;

    const firstSetReps = workingSets[0]?.reps ?? 0;
    const lastSetReps = workingSets[workingSets.length - 1]?.reps ?? 0;
    const repDrop = Math.max(0, firstSetReps - lastSetReps);

    const dropPercentage = firstSetReps > 0 ? Math.round((repDrop / firstSetReps) * 100) : 0;

    let rating: FatigueRating = 'moderate';
    if (dropPercentage <= 15) {
      rating = 'resilient';
    } else if (dropPercentage > 35) {
      rating = 'high_fatigue';
    }

    result.push({
      sessionId: session.sessionId,
      date: session.date,
      firstSetReps,
      lastSetReps,
      repDrop,
      dropPercentage,
      rating,
    });
  }

  return result;
}

// ─── 7. calculateRestAdherence ───────────────────────────────────────────────

/**
 * Calculates rest interval adherence against prescribed target rest (seconds).
 *
 * Formula:
 *   averageActualRest = mean(actualRestIntervals)
 *   adherencePercentage = min(100, max(0, round(100 - abs(actual - prescribed) / prescribed * 100)))
 *
 * Status:
 *   on_target: average within +/-20s of prescribed, or adherence >= 80%
 *   rushing: average is >30s shorter than prescribed rest
 *   resting_too_long: average is >60s longer than prescribed rest
 *   no_data: no intervals recorded
 */
export function calculateRestAdherence(
  intervalsSec: number[],
  prescribedRestSec: number,
): RestAdherenceResult {
  if (intervalsSec.length === 0 || prescribedRestSec <= 0) {
    return {
      prescribedRestSec,
      averageActualRestSec: null,
      adherencePercentage: null,
      status: 'no_data',
    };
  }

  const avgRest = Math.round(intervalsSec.reduce((a, b) => a + b, 0) / intervalsSec.length);

  const delta = Math.abs(avgRest - prescribedRestSec);
  const adherence = Math.min(100, Math.max(0, Math.round((1 - delta / prescribedRestSec) * 100)));

  let status: RestAdherenceStatus = 'on_target';
  if (avgRest < prescribedRestSec - 30) {
    status = 'rushing';
  } else if (avgRest > prescribedRestSec + 60) {
    status = 'resting_too_long';
  }

  return {
    prescribedRestSec,
    averageActualRestSec: avgRest,
    adherencePercentage: adherence,
    status,
  };
}

// ─── 8. calculateExerciseDetail (Composite) ──────────────────────────────────

/**
 * Computes all Batch B insights for a single exercise.
 */
export function calculateExerciseDetail(input: ExerciseDetailCompositeInput): ExerciseDetailResult {
  const { exerciseSlug, exerciseType, prescribedRestSec, userBodyweightKg } = input;
  const { sessions, loadUnit } = matchingLoads(input.sessions, exerciseSlug);

  const bestSet = findBestSet(sessions);
  const volumeTrend = calculateVolumeTrend(sessions, exerciseType);
  const repsAtLoad = calculateRepsAtLoadOverTime(sessions);
  const fatigueProfile = calculateFatigueProfile(sessions);

  // Compute rest intervals from consecutive sets' updatedAt timestamps (if available)
  const allIntervals: number[] = [];
  for (const session of sessions) {
    const working = session.sets.filter((s) => isValidWorkingSet(s) && s.updatedAt);
    for (let i = 1; i < working.length; i++) {
      const prevTime = new Date(working[i - 1]!.updatedAt!).getTime();
      const currTime = new Date(working[i]!.updatedAt!).getTime();
      const diffSec = Math.round((currTime - prevTime) / 1000);
      // Valid workout rest interval between 15s and 600s
      if (diffSec >= 15 && diffSec <= 600) {
        allIntervals.push(diffSec);
      }
    }
  }

  const restAdherence = calculateRestAdherence(allIntervals, prescribedRestSec);

  // Stall detection

  const stallInfo = detectExerciseStall(sessions, {
    type: exerciseType,
    slug: exerciseSlug,
    gym: input.gym,
    increment: input.increment,
  });

  let pullUp1RM: WeightedPullUp1RMResult | null = null;
  if (
    exerciseSlug === 'pull-up-bw' ||
    exerciseSlug === 'weighted-pull-up' ||
    exerciseSlug === 'pull-up'
  ) {
    if (bestSet) delete bestSet.estimated1RM;
    for (const row of sessions)
      for (const set of row.sets) {
        if (!isValidWorkingSet(set) || (!set.load && exerciseSlug !== 'pull-up-bw')) continue;
        const estimate = calculateWeightedPullUp1RM(
          row.bodyweightKg ?? userBodyweightKg ?? 0,
          exerciseSlug === 'pull-up-bw' ? 0 : (set.load ?? 0),
          set.reps ?? 0,
        );
        const exact = !row.weightDate || row.weightDate === row.date;
        const previousExact = pullUp1RM && pullUp1RM.weightDate === pullUp1RM.sessionDate;
        if (
          estimate &&
          (!pullUp1RM ||
            (exact && !previousExact) ||
            (exact === previousExact && estimate.total1RM > pullUp1RM.total1RM))
        )
          pullUp1RM = { ...estimate, weightDate: row.weightDate, sessionDate: row.date };
      }
  }
  return {
    exerciseSlug,
    loadUnit,
    bestSet,
    volumeTrend,
    repsAtLoad,
    pullUp1RM,
    stallInfo,
    fatigueProfile,
    restAdherence,
  };
}
