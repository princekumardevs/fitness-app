import { isValidWorkingSet, type SetStatus } from './types.js';

export const DUMBBELL_LOAD_LADDER = [2.5, 5, 5.6, 7.5, 10, 12.5, 15] as const;
const TOTAL_LOAD_SLUGS = new Set(['weighted-pull-up', 'db-hip-thrust', 'weighted-crunch']);

export interface ProgressionInput {
  exercise: {
    slug: string;
    name: string;
    type: 'load' | 'bodyweight' | 'timed';
    increment: number; // e.g. 2.5
  };
  targetSets: number;
  targetRepMin: number;
  targetRepMax: number;
  lastSessionSets?: Array<{
    load?: number;
    reps?: number;
    rir?: number;
    isWarmup?: boolean;
    status?: SetStatus;
    deletedAt?: string | Date | null;
  }>;
  sessionHadSkips?: boolean;
}

export interface ProgressionSuggestion {
  suggestedLoad?: number;
  suggestedRepsMin: number;
  suggestedRepsMax: number;
  action: 'increase_load' | 'beat_reps' | 'non_load_progression' | 'add_reps' | 'initial';
  reason: string;
}

export function usesTotalLoad(slug: string): boolean {
  return TOTAL_LOAD_SLUGS.has(slug);
}

export function suggestNext(input: ProgressionInput): ProgressionSuggestion {
  const { exercise, targetSets, targetRepMin, targetRepMax, lastSessionSets = [] } = input;

  const hasSkippedSets = lastSessionSets.some((s) => s.status === 'skipped');
  const sessionHadSkips = Boolean(input.sessionHadSkips) || hasSkippedSets;

  // Filter for valid working sets (exclude warm-ups, skipped, planned, soft-deleted, reps < 1)
  const workingSets = lastSessionSets.filter((s) => isValidWorkingSet(s));

  // 1. Initial baseline when no prior working sets exist
  if (workingSets.length === 0) {
    return {
      suggestedLoad: undefined,
      suggestedRepsMin: targetRepMin,
      suggestedRepsMax: targetRepMax,
      action: 'initial',
      reason: `First session — find a working load for ${targetRepMin}–${targetRepMax} reps at RIR 1–2.`,
    };
  }

  // Never base a load-increase suggestion on a session with skipped work or fewer completed sets than planned
  if (sessionHadSkips || workingSets.length < targetSets) {
    const currentLoad = workingSets[0]?.load;
    const loadText = currentLoad !== undefined ? `${currentLoad}kg` : 'current load';
    const detail = sessionHadSkips
      ? 'Prior session had skipped work'
      : `Incomplete prior session (${workingSets.length}/${targetSets} sets)`;
    return {
      suggestedLoad: currentLoad,
      suggestedRepsMin: targetRepMin,
      suggestedRepsMax: targetRepMax,
      action: 'beat_reps',
      reason: `${detail} — no progression suggested based on incomplete data. Repeat ${loadText} for ${targetRepMin}–${targetRepMax} reps.`,
    };
  }

  // 2. Check if every target working set reached the top of the rep range (RIR <= 2 or RIR 3+ too light)
  const isMaxRepPlaceholder = targetRepMax >= 999;
  const allHitMax =
    !isMaxRepPlaceholder &&
    workingSets.every(
      (s) => (s.reps ?? 0) >= targetRepMax && s.rir !== undefined && s.rir !== null,
    );

  if (allHitMax) {
    const hadRir3Plus = workingSets.some((s) => (s.rir ?? 0) >= 3);
    const effortNote = hadRir3Plus ? 'RIR 3+ (too light)' : 'RIR ≤ 2';

    if (exercise.type === 'load') {
      const currentLoad = workingSets[0]?.load;
      if (currentLoad == null || workingSets.some((set) => !Number.isFinite(set.load))) {
        return {
          action: 'beat_reps',
          suggestedRepsMin: targetRepMin,
          suggestedRepsMax: targetRepMax,
          reason: 'Working load missing. Record the load before increasing weight.',
        };
      }
      const isTotalLoad = usesTotalLoad(exercise.slug);

      // Dumbbell cap at 15kg (not applied to weighted pull-up / backpack total-load lifts)
      if (!isTotalLoad && currentLoad >= 15) {
        return {
          suggestedLoad: currentLoad,
          suggestedRepsMin: targetRepMax,
          suggestedRepsMax: targetRepMax,
          action: 'non_load_progression',
          reason: `Hit top of rep range (${targetRepMax} reps) at 15kg cap. Progress with a 2-second pause at stretch, slower eccentrics, one-arm variation, or backpack loading.`,
        };
      }

      const increment = exercise.increment;
      if (increment === 0) {
        return {
          action: 'beat_reps',
          suggestedLoad: currentLoad,
          suggestedRepsMin: targetRepMin,
          suggestedRepsMax: targetRepMax,
          reason: 'No load increment configured. Keep the current load and aim to beat total reps.',
        };
      }
      const nextLoad = isTotalLoad
        ? Math.round((currentLoad + increment) * 100) / 100
        : (DUMBBELL_LOAD_LADDER.find((rung) => rung > currentLoad) ?? 15);

      return {
        suggestedLoad: nextLoad,
        suggestedRepsMin: targetRepMin,
        suggestedRepsMax: targetRepMin,
        action: 'increase_load',
        reason: `All sets hit top of rep range (${targetRepMax} reps) at ${effortNote}. Increased load to ${nextLoad}kg and reset reps to ${targetRepMin}.`,
      };
    }

    if (exercise.type === 'bodyweight') {
      const currentLoad = workingSets[0]?.load;
      if (exercise.increment > 0 || (currentLoad !== undefined && currentLoad > 0)) {
        const nextLoad = Math.round(((currentLoad ?? 0) + (exercise.increment || 2.5)) * 100) / 100;
        return {
          suggestedLoad: nextLoad,
          suggestedRepsMin: targetRepMin,
          suggestedRepsMax: targetRepMin,
          action: 'increase_load',
          reason: `All sets hit top of rep range (${targetRepMax} reps) at ${effortNote}. Progress with added load (${nextLoad}kg via backpack / belt) and reset reps to ${targetRepMin}.`,
        };
      }

      return {
        suggestedLoad: currentLoad,
        suggestedRepsMin: targetRepMax + 1,
        suggestedRepsMax: targetRepMax + 2,
        action: 'add_reps',
        reason: `All sets hit top of rep range (${targetRepMax} reps) at ${effortNote}. Progress by adding reps (${targetRepMax + 1}–${targetRepMax + 2}).`,
      };
    }

    // Timed
    return {
      suggestedRepsMin: targetRepMax + 5,
      suggestedRepsMax: targetRepMax + 10,
      action: 'add_reps',
      reason: `Target time achieved. Increased duration.`,
    };
  }

  // 3. Keep load and target beating previous session reps
  const currentLoad = workingSets[0]?.load;
  const totalReps = workingSets.reduce((sum, s) => sum + (s.reps ?? 0), 0);
  const repsList = workingSets.map((s) => s.reps ?? 0).join(', ');
  const loadText = currentLoad !== undefined ? `${currentLoad}kg` : 'current load';

  return {
    suggestedLoad: currentLoad,
    suggestedRepsMin: targetRepMin,
    suggestedRepsMax: targetRepMax,
    action: 'beat_reps',
    reason: `Keep ${loadText}. Target: beat ${totalReps} total reps from last session (${repsList}).`,
  };
}
