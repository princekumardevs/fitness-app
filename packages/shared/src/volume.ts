import { isHardSet, type SetStatus } from './types.js';
import { getWeekRange } from './date.js';

export { getWeekRange };

export interface VolumeBand {
  min: number;
  max: number;
}

export interface MuscleVolume {
  muscle: string;
  hardSets: number;
  targetMin: number | null;
  targetMax: number | null;
  status: 'below' | 'optimal' | 'above' | 'unrated';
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
  sets: Array<{
    exercise: string;
    reps?: number;
    rir?: number;
    isWarmup?: boolean;
    status?: SetStatus;
    deletedAt?: string | Date | null;
  }>,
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
    if (isHardSet(set)) {
      const primaryMuscle = exerciseMuscleMap[set.exercise];
      if (typeof primaryMuscle === 'string' && primaryMuscle) {
        counts[primaryMuscle] = (counts[primaryMuscle] ?? 0) + 1;
        totalHardSets += 1;
      }
    }
  }

  const muscles: MuscleVolume[] = Object.keys(counts).map((muscle) => {
    const band = customBands[muscle];
    const hardSets = counts[muscle] ?? 0;
    let status: 'below' | 'optimal' | 'above' | 'unrated' = 'below';

    if (!band) status = 'unrated';
    else if (hardSets >= band.min && hardSets <= band.max) {
      status = 'optimal';
    } else if (hardSets > band.max) {
      status = 'above';
    }

    return {
      muscle,
      hardSets,
      targetMin: band?.min ?? null,
      targetMax: band?.max ?? null,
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
