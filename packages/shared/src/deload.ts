import type { SessionStatus, SkipReason } from './types.js';

export interface DeloadSession {
  date: string;
  fatigue?: number;
  exerciseReps: Record<string, number>;
  status?: SessionStatus;
  skipReason?: SkipReason;
}

export interface DeloadInput {
  recentSessions: DeloadSession[];
  recentAvgSleep?: number;
  skippedDaysInWeek?: Array<{ date: string; skipReason?: SkipReason }>;
}

export interface DeloadRecommendation {
  suggestDeload: boolean;
  suggestEasyReturn?: boolean;
  reason: string;
  dropCount: number;
  fatigue?: number;
  sleepHours?: number;
}

/**
 * Evaluates deload criteria according to PRD §6:
 * - Excludes skipped sessions from consecutive session comparisons.
 * - If 2+ skipped days in a week for sick or injury reasons, suggest an easier return week.
 * - If total reps drop on 3 or more exercises across two consecutive completed sessions
 *   AND the user marks fatigue 4 or higher (or sleep under 6 hours), suggest cutting sets by ~40% for a week.
 */
export function evaluateDeload(input: DeloadInput): DeloadRecommendation {
  const { recentSessions, recentAvgSleep, skippedDaysInWeek = [] } = input;

  // 1. Check for 2 or more skipped days in a week for sick or injury reasons
  const sickOrInjurySkips: Array<{ date: string; skipReason?: SkipReason }> = [
    ...skippedDaysInWeek.filter((s) => s.skipReason === 'sick' || s.skipReason === 'injury_pain'),
    ...recentSessions
      .filter(
        (s) =>
          s.status === 'skipped' && (s.skipReason === 'sick' || s.skipReason === 'injury_pain'),
      )
      .map((s) => ({ date: s.date, skipReason: s.skipReason })),
  ];

  // Deduplicate by date
  const uniqueSickOrInjuryDates = new Set(sickOrInjurySkips.map((s) => s.date));
  const hasMultipleSickInjurySkips = uniqueSickOrInjuryDates.size >= 2;

  // 2. Exclude skipped sessions and sort descending by date for consecutive completed performance comparison
  const completedSessions = recentSessions
    .filter((s) => s.status !== 'skipped')
    .sort((a, b) => b.date.localeCompare(a.date));

  if (completedSessions.length < 2) {
    if (hasMultipleSickInjurySkips) {
      return {
        suggestDeload: false,
        suggestEasyReturn: true,
        reason: `Two or more sessions skipped this week due to sick or injury reasons. Suggest an easier return week: cut working sets by ~30–40% and keep RIR 2–3.`,
        dropCount: 0,
        sleepHours: recentAvgSleep,
      };
    }

    return {
      suggestDeload: false,
      reason: 'At least 2 completed sessions required to evaluate fatigue and performance trends.',
      dropCount: 0,
      sleepHours: recentAvgSleep,
    };
  }

  const [currentSession, previousSession] = completedSessions;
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
      ...(hasMultipleSickInjurySkips ? { suggestEasyReturn: true } : {}),
      reason: `Total reps dropped on ${dropCount} exercises over consecutive sessions with ${fatigueText}${delimiter}${sleepText}. Suggest a 1-week deload: cut working sets by ~40% and keep RIR 2–3.`,
      dropCount,
      fatigue: currentSession.fatigue,
      sleepHours: recentAvgSleep,
    };
  }

  if (hasMultipleSickInjurySkips) {
    return {
      suggestDeload: false,
      suggestEasyReturn: true,
      reason: `Two or more sessions skipped this week due to sick or injury reasons. Suggest an easier return week: cut working sets by ~30–40% and keep RIR 2–3.`,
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
