import { isSkill } from './hybrid.js';
import { getWeekRange, shiftDateIST } from './date.js';
import { isHardSet, type SetStatus } from './types.js';
import { DEFAULT_VOLUME_BANDS, type VolumeBand } from './volume.js';

// ─── Interfaces ──────────────────────────────────────────────────────────────

export interface TimedSetInput {
  date: string; // YYYY-MM-DD
  exercise: string; // slug
  rir?: number;
  isWarmup?: boolean;
  reps?: number;
  status?: SetStatus;
  deletedAt?: string | Date | null;
}

export type EffortStatus = 'high_effort' | 'moderate_effort' | 'low_effort' | 'insufficient_data';

export interface RIRBreakdown {
  rir0: number; // failure
  rir1: number;
  rir2: number;
  rir3Plus: number;
}

export interface EffortShareResult {
  rated?: number;
  ratedHardPercentage?: number;
  failurePercentage?: number | null;
  totalWorkingSets: number;
  hardSets: number;
  hardSetPercentage: number | null;
  breakdown: RIRBreakdown;
  status: EffortStatus;
}

export interface FourWeekMuscleVolume {
  muscle: string;
  fourWeekTotal: number;
  weeklyAverage: number;
  targetWeeklyMin: number | null;
  targetWeeklyMax: number | null;
  status: 'below' | 'optimal' | 'above' | 'unrated';
}

export interface FourWeekVolumeSummary {
  windowStart: string; // YYYY-MM-DD
  windowEnd: string; // YYYY-MM-DD
  muscles: FourWeekMuscleVolume[];
  totalHardSets: number;
}

export type RatioStatus =
  | 'balanced'
  | 'push_dominant'
  | 'pull_dominant'
  | 'quad_dominant'
  | 'hamstring_dominant'
  | 'insufficient_data';

export interface RatioItem {
  ratio: number | null;
  status: RatioStatus;
  suggestion: string;
}

export interface PushPullRatioResult extends RatioItem {
  pushSets: number;
  pullSets: number;
}

export interface QuadHamstringRatioResult extends RatioItem {
  quadSets: number;
  hamstringSets: number;
}

export interface BalanceRatiosResult {
  pushPull: PushPullRatioResult;
  quadHamstring: QuadHamstringRatioResult;
}

export interface EffortAndBalanceInput {
  sets: TimedSetInput[];
  exerciseMuscleMap: Record<string, string>;
  referenceDate?: string; // YYYY-MM-DD, defaults to today
  customBands?: Record<string, VolumeBand>;
}

export interface EffortAndBalanceSummary {
  effortShare: EffortShareResult;
  fourWeekVolume: FourWeekVolumeSummary;
  balanceRatios: BalanceRatiosResult;
}

// ─── 1. calculateEffortShare ─────────────────────────────────────────────────

/**
 * Calculates the share of hard sets (RIR 0–2) against total working sets.
 *
 * Formula:
 *   Hard sets = count of non-warmup sets with RIR <= 2
 *   Hard set percentage = (hardSets / totalWorkingSets) * 100
 *
 * Status:
 *   - high_effort: >= 80% (PRD optimal training intensity)
 *   - moderate_effort: 60% - 79%
 *   - low_effort: < 60%
 *   - insufficient_data: 0 working sets
 */
export function calculateEffortShare(
  sets: Array<{
    rir?: number;
    isWarmup?: boolean;
    reps?: number;
    status?: SetStatus;
    deletedAt?: string | Date | null;
  }>,
): EffortShareResult {
  const workingSets = sets.filter(
    (s) =>
      !('exercise' in s && typeof s.exercise === 'string' && isSkill(s.exercise)) &&
      !s.isWarmup &&
      s.status !== 'skipped' &&
      s.status !== 'planned' &&
      !s.deletedAt &&
      (s.reps === undefined || s.reps > 0),
  );

  if (workingSets.length === 0) {
    return {
      totalWorkingSets: 0,
      hardSets: 0,
      hardSetPercentage: null,
      breakdown: { rir0: 0, rir1: 0, rir2: 0, rir3Plus: 0 },
      status: 'insufficient_data',
    };
  }

  let rir0 = 0;
  let rir1 = 0;
  let rir2 = 0;
  let rir3Plus = 0;

  for (const set of workingSets) {
    if (set.rir === undefined || set.rir === null) continue;
    if (set.rir === 0) rir0++;
    else if (set.rir === 1) rir1++;
    else if (set.rir === 2) rir2++;
    else if (set.rir >= 3) rir3Plus++;
  }

  const hardSets = rir0 + rir1 + rir2;
  const rated = hardSets + rir3Plus;
  const hardSetPercentage = Math.round((hardSets / workingSets.length) * 100);
  if (!rated)
    return {
      ...calculateEffortShare([]),
      totalWorkingSets: workingSets.length,
      rated: 0,
      failurePercentage: null,
    };

  let status: EffortStatus = 'low_effort';
  if (hardSetPercentage >= 80) {
    status = 'high_effort';
  } else if (hardSetPercentage >= 60) {
    status = 'moderate_effort';
  }

  return {
    rated,
    ratedHardPercentage: Math.round((1000 * hardSets) / rated) / 10,
    failurePercentage: Math.round((1000 * rir0) / rated) / 10,
    totalWorkingSets: workingSets.length,
    hardSets,
    hardSetPercentage,
    breakdown: { rir0, rir1, rir2, rir3Plus },
    status,
  };
}

// ─── 2. calculateFourWeekVolume ──────────────────────────────────────────────

/**
 * Calculates rolling 4-week hard set volume per primary muscle group.
 *
 * Formula:
 *   4-Week Total = sum of weekly hard sets over 4 consecutive calendar weeks
 *   Weekly Average = 4-Week Total / 4
 *
 * Status is evaluated by comparing the weekly average against target weekly bands:
 *   - optimal: weeklyAverage between targetWeeklyMin and targetWeeklyMax
 *   - above: weeklyAverage > targetWeeklyMax
 *   - below: weeklyAverage < targetWeeklyMin
 */
export function calculateFourWeekVolume(
  sets: TimedSetInput[],
  exerciseMuscleMap: Record<string, string>,
  referenceDate?: string,
  customBands: Record<string, VolumeBand> = DEFAULT_VOLUME_BANDS,
): FourWeekVolumeSummary {
  // Determine the 4-week window bounds [windowStart, windowEnd]
  const { weekEnd } = getWeekRange(referenceDate);
  // 4 weeks = 28 days -> start Monday is 27 days prior to end Sunday
  const windowStart = shiftDateIST(weekEnd, -27);
  const windowEnd = weekEnd;

  const counts: Record<string, number> = {};
  for (const muscle of Object.keys(customBands)) {
    counts[muscle] = 0;
  }

  let totalHardSets = 0;

  for (const set of sets) {
    if (set.date < windowStart || set.date > windowEnd) continue;
    // Preserve backward compat if reps omitted on TimedSetInput in existing callers, otherwise require >= 1
    const effectiveSet = set.reps === undefined ? { ...set, reps: 1 } : set;
    if (!isHardSet(effectiveSet)) continue;

    const primaryMuscle = exerciseMuscleMap[set.exercise];
    if (typeof primaryMuscle === 'string' && primaryMuscle) {
      counts[primaryMuscle] = (counts[primaryMuscle] ?? 0) + 1;
      totalHardSets += 1;
    }
  }

  const muscles: FourWeekMuscleVolume[] = Object.keys(counts).map((muscle) => {
    const band = customBands[muscle];
    const fourWeekTotal = counts[muscle] ?? 0;
    const weeklyAverage = Math.round((fourWeekTotal / 4) * 10) / 10;

    let status: 'below' | 'optimal' | 'above' | 'unrated' = 'below';
    if (!band) status = 'unrated';
    else if (weeklyAverage >= band.min && weeklyAverage <= band.max) {
      status = 'optimal';
    } else if (weeklyAverage > band.max) {
      status = 'above';
    }

    return {
      muscle,
      fourWeekTotal,
      weeklyAverage,
      targetWeeklyMin: band?.min ?? null,
      targetWeeklyMax: band?.max ?? null,
      status,
    };
  });

  return {
    windowStart,
    windowEnd,
    muscles,
    totalHardSets,
  };
}

// ─── 3. calculateBalanceRatios ───────────────────────────────────────────────

/**
 * Computes structural movement balance ratios:
 *
 * 1. Push / Pull Ratio:
 *    Push = chest + side delts + triceps
 *    Pull = lats + rear delts + biceps
 *    Target: 0.80 to 1.25 (1:1 ideal for shoulder health and posture)
 *
 * 2. Quad / Hamstring Ratio:
 *    Quads vs. Hamstrings
 *    Target: 1.00 to 1.50 (1:1 to 3:2 ratio for knee joint stability)
 */
export function calculateBalanceRatios(muscleCounts: Record<string, number>): BalanceRatiosResult {
  const chest = muscleCounts['chest'] ?? 0;
  const sideDelts = muscleCounts['side delts'] ?? 0;
  const triceps = muscleCounts['triceps'] ?? 0;
  const pushSets = chest + sideDelts + triceps;

  const lats = muscleCounts['lats'] ?? 0;
  const rearDelts = muscleCounts['rear delts'] ?? 0;
  const biceps = muscleCounts['biceps'] ?? 0;
  const pullSets = lats + rearDelts + biceps;

  const quads = muscleCounts['quads'] ?? 0;
  const hamstrings = muscleCounts['hamstrings'] ?? 0;

  // Push / Pull Calculation
  let pushPull: PushPullRatioResult;
  if (pushSets + pullSets < 4 || pullSets === 0) {
    pushPull = {
      pushSets,
      pullSets,
      ratio: null,
      status: 'insufficient_data',
      suggestion: 'Log at least 4 push/pull hard sets to evaluate shoulder balance.',
    };
  } else {
    const ratio = Math.round((pushSets / pullSets) * 100) / 100;
    if (ratio >= 0.8 && ratio <= 1.25) {
      pushPull = {
        pushSets,
        pullSets,
        ratio,
        status: 'balanced',
        suggestion: 'Optimal ~1:1 push to pull balance for shoulder stability and posture.',
      };
    } else if (ratio > 1.25) {
      pushPull = {
        pushSets,
        pullSets,
        ratio,
        status: 'push_dominant',
        suggestion:
          'Push volume exceeds pulling. Add pull volume (rows, pull-ups, rear delts) to balance shoulders.',
      };
    } else {
      pushPull = {
        pushSets,
        pullSets,
        ratio,
        status: 'pull_dominant',
        suggestion:
          'Pull volume exceeds pushing. Consider adding pressing sets to maintain upper body balance.',
      };
    }
  }

  // Quad / Hamstring Calculation
  let quadHamstring: QuadHamstringRatioResult;
  if (quads + hamstrings < 3 || hamstrings === 0) {
    quadHamstring = {
      quadSets: quads,
      hamstringSets: hamstrings,
      ratio: null,
      status: 'insufficient_data',
      suggestion:
        quads >= 3 && hamstrings === 0
          ? 'Missing hamstring work. No rated hard sets recorded.'
          : 'Log at least 3 leg hard sets to evaluate quad/hamstring balance.',
    };
  } else {
    const ratio = Math.round((quads / hamstrings) * 100) / 100;
    if (ratio >= 1.0 && ratio <= 1.5) {
      quadHamstring = {
        quadSets: quads,
        hamstringSets: hamstrings,
        ratio,
        status: 'balanced',
        suggestion: 'Optimal quad-to-hamstring balance for knee joint stability.',
      };
    } else if (ratio > 1.5) {
      quadHamstring = {
        quadSets: quads,
        hamstringSets: hamstrings,
        ratio,
        status: 'quad_dominant',
        suggestion:
          'Quad volume dominates. Add hamstring volume (RDLs, curls) to protect ACL and knee health.',
      };
    } else {
      quadHamstring = {
        quadSets: quads,
        hamstringSets: hamstrings,
        ratio,
        status: 'hamstring_dominant',
        suggestion:
          'Hamstring volume exceeds quads. Ensure sufficient squatting / leg extension volume.',
      };
    }
  }

  return {
    pushPull,
    quadHamstring,
  };
}

// ─── 4. calculateEffortAndBalance (Composite) ────────────────────────────────

export function calculateEffortAndBalance(input: EffortAndBalanceInput): EffortAndBalanceSummary {
  const { sets, exerciseMuscleMap, referenceDate, customBands = DEFAULT_VOLUME_BANDS } = input;

  const effortShare = calculateEffortShare(sets);
  const fourWeekVolume = calculateFourWeekVolume(
    sets,
    exerciseMuscleMap,
    referenceDate,
    customBands,
  );

  // Derive muscle counts from the 4-week window for the balance ratio
  const muscleCounts: Record<string, number> = {};
  for (const m of fourWeekVolume.muscles) {
    muscleCounts[m.muscle] = m.fourWeekTotal;
  }

  const balanceRatios = calculateBalanceRatios(muscleCounts);

  return {
    effortShare,
    fourWeekVolume,
    balanceRatios,
  };
}
