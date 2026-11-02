export interface DeloadSession {
  date: string;
  fatigue?: number;
  exerciseReps: Record<string, number>;
}

export interface DeloadInput {
  recentSessions: DeloadSession[];
  recentAvgSleep?: number;
}

export interface DeloadRecommendation {
  suggestDeload: boolean;
  reason: string;
  dropCount: number;
  fatigue?: number;
  sleepHours?: number;
}

/**
 * Evaluates deload criteria according to PRD §6:
 * If total reps drop on 3 or more exercises across two consecutive sessions
 * AND the user marks fatigue 4 or higher (or sleep under 6 hours), suggest cutting sets by about 40% for a week.
 */
export function evaluateDeload(input: DeloadInput): DeloadRecommendation {
  const { recentSessions, recentAvgSleep } = input;

  if (recentSessions.length < 2) {
    return {
      suggestDeload: false,
      reason: 'At least 2 completed sessions required to evaluate fatigue and performance trends.',
      dropCount: 0,
      sleepHours: recentAvgSleep,
    };
  }

  const [currentSession, previousSession] = recentSessions;
  if (!currentSession || !previousSession) {
    return {
      suggestDeload: false,
      reason: 'Unable to compare session records.',
      dropCount: 0,
    };
  }

  let dropCount = 0;
  for (const [exercise, currentReps] of Object.entries(currentSession.exerciseReps)) {
    const prevReps = previousSession.exerciseReps[exercise];
    if (prevReps !== undefined && currentReps < prevReps) {
      dropCount += 1;
    }
  }

  const hasPerformanceDrop = dropCount >= 3;
  const hasHighFatigue = currentSession.fatigue !== undefined && currentSession.fatigue >= 4;
  const hasLowSleep = recentAvgSleep !== undefined && recentAvgSleep < 6;

  if (hasPerformanceDrop && (hasHighFatigue || hasLowSleep)) {
    const fatigueText = hasHighFatigue ? `elevated fatigue (${currentSession.fatigue}/5)` : '';
    const sleepText = hasLowSleep ? `insufficient sleep (${recentAvgSleep}h avg)` : '';
    const delimiter = hasHighFatigue && hasLowSleep ? ' and ' : '';

    return {
      suggestDeload: true,
      reason: `Total reps dropped on ${dropCount} exercises over consecutive sessions with ${fatigueText}${delimiter}${sleepText}. Suggest a 1-week deload: cut working sets by ~40% and keep RIR 2–3.`,
      dropCount,
      fatigue: currentSession.fatigue,
      sleepHours: recentAvgSleep,
    };
  }

  return {
    suggestDeload: false,
    reason: 'Recovery indicators normal.',
    dropCount,
    fatigue: currentSession.fatigue,
    sleepHours: recentAvgSleep,
  };
}

