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
  }>;
}

export interface ProgressionSuggestion {
  suggestedLoad?: number;
  suggestedRepsMin: number;
  suggestedRepsMax: number;
  action: 'increase_load' | 'beat_reps' | 'non_load_progression' | 'add_reps' | 'initial';
  reason: string;
}

export function suggestNext(input: ProgressionInput): ProgressionSuggestion {
  const { exercise, targetSets, targetRepMin, targetRepMax, lastSessionSets = [] } = input;

  // Filter for valid working sets (exclude warm-ups)
  const workingSets = lastSessionSets.filter((s) => !s.isWarmup && (s.reps ?? 0) > 0);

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

  // 2. Check if every target working set reached the top of the rep range at RIR <= 2
  const allHitMax =
    workingSets.length >= targetSets &&
    workingSets.every(
      (s) =>
        (s.reps ?? 0) >= targetRepMax &&
        s.rir !== undefined &&
        s.rir !== null &&
        s.rir <= 2,
    );

  if (allHitMax) {
    if (exercise.type === 'load') {
      const currentLoad = workingSets[0]?.load ?? 0;

      // Dumbbell cap at 15kg
      if (currentLoad >= 15) {
        return {
          suggestedLoad: currentLoad,
          suggestedRepsMin: targetRepMax,
          suggestedRepsMax: targetRepMax,
          action: 'non_load_progression',
          reason: `Hit top of rep range (${targetRepMax} reps) at 15kg cap. Progress with a 2-second pause at stretch, slower eccentrics, or backpack loading.`,
        };
      }

      const increment = exercise.increment || 2.5;
      const nextLoad = Math.round((currentLoad + increment) * 100) / 100;

      return {
        suggestedLoad: nextLoad,
        suggestedRepsMin: targetRepMin,
        suggestedRepsMax: targetRepMin,
        action: 'increase_load',
        reason: `All sets hit top of rep range (${targetRepMax} reps) at RIR ≤ 2. Increased load to ${nextLoad}kg and reset reps to ${targetRepMin}.`,
      };
    }

    if (exercise.type === 'bodyweight') {
      return {
        suggestedLoad: workingSets[0]?.load ? workingSets[0].load + (exercise.increment || 2.5) : undefined,
        suggestedRepsMin: targetRepMin,
        suggestedRepsMax: targetRepMax,
        action: 'increase_load',
        reason: `All sets hit top of rep range (${targetRepMax} reps). Progress with added load (backpack / belt) or extra reps.`,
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
