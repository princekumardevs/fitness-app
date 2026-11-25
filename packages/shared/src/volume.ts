import type { SetStatus } from './types.js';
import { getWeekRange } from './date.js';

export { getWeekRange };

export interface VolumeBand {
  min: number;
  max: number;
}

export interface MuscleVolume {
  muscle: string;
  hardSets: number;
  targetMin: number;
  targetMax: number;
  status: 'below' | 'optimal' | 'above';
}

export interface VolumeSummary {
  weekStart: string;
  weekEnd: string;
  muscles: MuscleVolume[];
  totalHardSets: number;
}

export const DEFAULT_VOLUME_BANDS: Record<string, VolumeBand> = {
  chest: { min: 12, max: 20 },
  lats: { min: 12, max: 20 },
  'side delts': { min: 8, max: 16 },
  'rear delts': { min: 8, max: 16 },
  triceps: { min: 8, max: 16 },
  biceps: { min: 8, max: 16 },
  quads: { min: 6, max: 12 },
  hamstrings: { min: 6, max: 12 },
  glutes: { min: 3, max: 9 },
  calves: { min: 6, max: 12 },
  abs: { min: 6, max: 12 },
};

/**
 * Calculates weekly volume of hard sets grouped by primary muscle against target bands.
 * Hard set: non-warmup set with RIR <= 2 (PRD §6).
 */
export function calculateWeeklyVolume(
  sets: Array<{ exercise: string; rir?: number; isWarmup?: boolean; status?: SetStatus }>,
  exerciseMuscleMap: Record<string, string>,
  customBands: Record<string, VolumeBand> = DEFAULT_VOLUME_BANDS,
  dateStr?: string,
): VolumeSummary {
  const { weekStart, weekEnd } = getWeekRange(dateStr);
  const counts: Record<string, number> = {};

  // Initialize counts for all configured bands
  for (const muscle of Object.keys(customBands)) {
    counts[muscle] = 0;
  }

  let totalHardSets = 0;

  for (const set of sets) {
    // Only count hard sets: !isWarmup && not skipped && rir <= 2
    if (!set.isWarmup && set.status !== 'skipped' && set.rir !== undefined && set.rir <= 2) {
      const primaryMuscle = exerciseMuscleMap[set.exercise];
      if (primaryMuscle && counts[primaryMuscle] !== undefined) {
        counts[primaryMuscle] += 1;
        totalHardSets += 1;
      }
    }
  }

  const muscles: MuscleVolume[] = Object.keys(customBands).map((muscle) => {
    const band = customBands[muscle] ?? { min: 0, max: 0 };
    const hardSets = counts[muscle] ?? 0;
    let status: 'below' | 'optimal' | 'above' = 'below';

    if (hardSets >= band.min && hardSets <= band.max) {
      status = 'optimal';
    } else if (hardSets > band.max) {
      status = 'above';
    }

    return {
      muscle,
      hardSets,
      targetMin: band.min,
      targetMax: band.max,
      status,
    };
  });

  return {
    weekStart,
    weekEnd,
    muscles,
    totalHardSets,
  };
}
