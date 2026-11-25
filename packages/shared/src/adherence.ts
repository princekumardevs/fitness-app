import { getTodayDateIST } from './date.js';
import type { SessionStatus, SkipReason, IExercise } from './types.js';

export interface AdherenceSessionInput {
  date: string; // YYYY-MM-DD
  status: SessionStatus;
  skipReason?: SkipReason;
}

export interface AdherenceResult {
  completedSessions: number;
  plannedSessions: number;
  adherenceRate: number | null; // completed / planned (0 to 1), null if 0 planned
  adherencePercent: number | null; // 0 to 100, null if 0 planned
  adherenceExcludingExcused: number | null; // completed / (planned - excused), null if <= 0
  excusedSkips: number;
  unexcusedSkips: number;
  excusedBreakdown: {
    sick: number;
    injury_pain: number;
    travel: number;
  };
  unexcusedBreakdown: Record<string, number>;
  currentStreak: number;
}

export const EXCUSED_REASONS: ReadonlySet<SkipReason> = new Set(['sick', 'injury_pain', 'travel']);

/**
 * Calculates adherence and streak logic according to rules:
 * - Adherence = completed sessions / planned sessions
 * - Excused reasons (sick, injury, travel) shown separately
 * - Streaks pause on excused skips instead of breaking
 * - Streaks reset on unexcused skips
 */
export function calculateAdherence(
  sessions: AdherenceSessionInput[],
  plannedCount?: number,
): AdherenceResult {
  const sorted = [...sessions].sort((a, b) => a.date.localeCompare(b.date));

  let completedCount = 0;
  let excusedCount = 0;
  let unexcusedCount = 0;

  const excusedBreakdown: { sick: number; injury_pain: number; travel: number } = {
    sick: 0,
    injury_pain: 0,
    travel: 0,
  };
  const unexcusedBreakdown: Record<string, number> = {};

  // Calculate streak from sorted chronological sessions
  let currentStreak = 0;

  for (const session of sorted) {
    if (session.status === 'completed') {
      completedCount += 1;
      currentStreak += 1;
    } else if (session.status === 'skipped') {
      const reason = session.skipReason;
      if (reason && EXCUSED_REASONS.has(reason)) {
        excusedCount += 1;
        if (reason === 'sick' || reason === 'injury_pain' || reason === 'travel') {
          excusedBreakdown[reason] += 1;
        }
        // Streak PAUSES on excused skips: streak is preserved, do not reset
      } else {
        unexcusedCount += 1;
        if (reason) {
          unexcusedBreakdown[reason] = (unexcusedBreakdown[reason] || 0) + 1;
        }
        // Unexcused skip resets the streak
        currentStreak = 0;
      }
    }
  }

  const planned = Math.max(plannedCount ?? sessions.length, completedCount);
  const adherenceRate = planned > 0 ? Math.round((completedCount / planned) * 100) / 100 : null;
  const adherencePercent = adherenceRate !== null ? Math.round(adherenceRate * 100) : null;
  const plannedExcludingExcused = Math.max(0, planned - excusedCount);
  const adherenceExcludingExcused =
    plannedExcludingExcused > 0
      ? Math.round((completedCount / plannedExcludingExcused) * 100) / 100
      : null;

  return {
    completedSessions: completedCount,
    plannedSessions: planned,
    adherenceRate,
    adherencePercent,
    adherenceExcludingExcused,
    excusedSkips: excusedCount,
    unexcusedSkips: unexcusedCount,
    excusedBreakdown,
    unexcusedBreakdown,
    currentStreak,
  };
}

// ─── Pain Warning Tracking ───────────────────────────────────────────────────

export interface PainLogItem {
  date: string;
  skipReason?: SkipReason;
  bodyArea?: string;
  severity?: number;
}

export interface PainWarning {
  bodyArea: string;
  count: number;
  severityAvg: number;
  dates: string[];
  warning: string;
}

function parseDateUTCNoon(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, d ?? 1, 12, 0, 0));
}

/**
 * Checks if pain skips are repeated 3 or more times for the same body area in a 14-day window.
 */
export function checkPainSkipWarnings(logs: PainLogItem[], currentDateStr?: string): PainWarning[] {
  const resolvedRef = currentDateStr ?? getTodayDateIST();
  const refDate = parseDateUTCNoon(resolvedRef);
  const fourteenDaysMs = 14 * 24 * 60 * 60 * 1000;

  // Filter logs within 14 days of refDate with injury_pain or bodyArea
  const recentPainLogs = logs.filter((item) => {
    if (item.skipReason !== 'injury_pain' && !item.bodyArea) return false;
    const itemDate = parseDateUTCNoon(item.date);
    const diff = refDate.getTime() - itemDate.getTime();
    return diff >= 0 && diff <= fourteenDaysMs;
  });

  // Group by normalized body area
  const areaGroups = new Map<string, PainLogItem[]>();
  for (const log of recentPainLogs) {
    const area = (log.bodyArea || 'unspecified').trim().toLowerCase();
    if (!areaGroups.has(area)) {
      areaGroups.set(area, []);
    }
    areaGroups.get(area)!.push(log);
  }

  const warnings: PainWarning[] = [];
  for (const [area, entries] of areaGroups.entries()) {
    if (entries.length >= 3) {
      const severities = entries
        .map((e) => e.severity)
        .filter((s): s is number => typeof s === 'number');
      const severityAvg =
        severities.length > 0
          ? Math.round((severities.reduce((a, b) => a + b, 0) / severities.length) * 10) / 10
          : 0;

      warnings.push({
        bodyArea: area,
        count: entries.length,
        severityAvg,
        dates: entries.map((e) => e.date),
        warning: `Warning: Pain in ${area} has been logged ${entries.length} times in the last 14 days (avg severity ${severityAvg}/5). Consider substituting high-impact exercises or consulting a clinician.`,
      });
    }
  }

  return warnings;
}

// ─── Exercise Alternative Suggestion ─────────────────────────────────────────

export interface ExerciseAlternativeSuggestion {
  originalExercise: string;
  primaryMuscle: string;
  reason: 'injury_pain' | 'equipment';
  suggestedExercises: Array<{
    slug: string;
    name: string;
    type: 'load' | 'bodyweight' | 'timed';
  }>;
  message: string;
}

/**
 * If an exercise is skipped for pain or equipment, suggests alternatives from the same primary muscle.
 */
export function suggestExerciseAlternative(
  skippedSlug: string,
  reason: SkipReason | undefined,
  allExercises: IExercise[],
): ExerciseAlternativeSuggestion | null {
  if (reason !== 'injury_pain' && reason !== 'equipment') {
    return null;
  }

  const current = allExercises.find((e) => e.slug === skippedSlug);
  if (!current) return null;

  const alternatives = allExercises.filter(
    (e) => e.primaryMuscle === current.primaryMuscle && e.slug !== skippedSlug,
  );

  if (alternatives.length === 0) return null;

  const message =
    reason === 'injury_pain'
      ? `Skipped due to pain. Try an alternative for ${current.primaryMuscle} with friendlier joint angles or lighter loading:`
      : `Equipment unavailable. Try these alternatives targeting ${current.primaryMuscle}:`;

  return {
    originalExercise: current.name,
    primaryMuscle: current.primaryMuscle,
    reason,
    suggestedExercises: alternatives.map((e) => ({
      slug: e.slug,
      name: e.name,
      type: e.type,
    })),
    message,
  };
}
