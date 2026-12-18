import { calculate1RM, MAX_REPS_FOR_1RM_ESTIMATE } from './prs.js';
import { isHardSet, isValidWorkingSet, type SetStatus } from './types.js';

// --- Readiness Score ---

export interface ReadinessInput {
  sleepHours?: number | null;
  recentAvgSleep?: number | null;
  lastSessionFatigue?: number | null; // 1-5 scale
  daysSinceLastSession?: number | null;
}

export interface ReadinessComponent {
  name: string;
  score: number; // 0-100
  weight: number; // percentage as fraction
  rawValue: string;
  formula: string;
}

export interface ReadinessScoreResult {
  score: number; // 0-100
  rating: 'optimal' | 'moderate' | 'low';
  components: ReadinessComponent[];
  missingInputs?: string[];
  note?: string;
  summary: string;
  formula: string;
}

export function calculateReadinessScore(input: ReadinessInput): ReadinessScoreResult | null {
  const { sleepHours, recentAvgSleep, lastSessionFatigue, daysSinceLastSession } = input;

  const effectiveSleep =
    typeof sleepHours === 'number' && !Number.isNaN(sleepHours)
      ? sleepHours
      : typeof recentAvgSleep === 'number' && !Number.isNaN(recentAvgSleep)
        ? recentAvgSleep
        : null;

  const hasFatigue =
    typeof lastSessionFatigue === 'number' &&
    !Number.isNaN(lastSessionFatigue) &&
    lastSessionFatigue >= 1 &&
    lastSessionFatigue <= 5;

  // Minimum data requirement: must have sleep or session fatigue
  if (effectiveSleep === null && !hasFatigue) {
    return null;
  }

  const components: ReadinessComponent[] = [];

  // 1. Sleep Component (Base weight: 45%)
  if (effectiveSleep !== null) {
    const rawScore = Math.min(100, Math.round((effectiveSleep / 8.0) * 100));
    components.push({
      name: 'Sleep',
      score: Math.max(0, rawScore),
      weight: 0.45,
      rawValue: `${effectiveSleep} hrs`,
      formula: 'min(100, round((sleep / 8.0h target) * 100))',
    });
  }

  // 2. Fatigue Component (Base weight: 35%)
  if (hasFatigue) {
    const fatigue = lastSessionFatigue!;
    const rawScore = Math.round(((5 - fatigue) / 4) * 100);
    components.push({
      name: 'Fatigue',
      score: Math.max(0, Math.min(100, rawScore)),
      weight: 0.35,
      rawValue: `${fatigue} / 5`,
      formula: 'round(((5 - fatigue) / 4) * 100)',
    });
  }

  // 3. Recovery Spacing Component (Base weight: 20%)
  if (typeof daysSinceLastSession === 'number' && !Number.isNaN(daysSinceLastSession)) {
    let score = 80;
    if (daysSinceLastSession === 0)
      score = 60; // back-to-back
    else if (daysSinceLastSession === 1) score = 85;
    else if (daysSinceLastSession === 2)
      score = 100; // sweet spot
    else if (daysSinceLastSession === 3) score = 90;
    else score = 80; // 4+ days

    components.push({
      name: 'Spacing',
      score,
      weight: 0.2,
      rawValue: `${daysSinceLastSession}d rest`,
      formula: '0d=60%, 1d=85%, 2d=100%, 3d=90%, 4d+=80%',
    });
  }

  if (components.length === 0) return null;

  const totalWeight = components.reduce((acc, c) => acc + c.weight, 0);
  const weightedSum = components.reduce((acc, c) => acc + c.score * c.weight, 0);
  const finalScore = Math.round(weightedSum / totalWeight);

  const presentNames = new Set(components.map((c) => c.name));
  const missingInputs = ['Sleep', 'Fatigue', 'Spacing'].filter((name) => !presentNames.has(name));
  const note =
    missingInputs.length > 0
      ? `Missing inputs (${missingInputs.join(', ')}) excluded; score re-weighted over available data.`
      : undefined;

  let rating: 'optimal' | 'moderate' | 'low' = 'low';
  let summary = 'Body needs recovery. Keep intensity conservative (RIR 2–3).';
  if (finalScore >= 80) {
    rating = 'optimal';
    summary = 'Prime recovery status. Primed to attack progressive overload.';
  } else if (finalScore >= 60) {
    rating = 'moderate';
    summary = 'Moderate recovery. Train as scheduled with steady effort.';
  }

  return {
    score: finalScore,
    rating,
    components,
    missingInputs,
    ...(note ? { note } : {}),
    summary,
    formula:
      'Readiness = Σ(component score × normalized weight). 80+ Optimal, 60–79 Moderate, <60 Low.',
  };
}

// --- Structured Deload Reasons ---

export interface DeloadReasonItem {
  id: 'performance_drop' | 'high_fatigue' | 'sleep_deficit';
  severity: 'high' | 'medium' | 'low';
  title: string;
  description: string;
  formula: string;
  metric: string;
}

export interface StructuredDeloadSession {
  date: string;
  fatigue?: number;
  exerciseReps: Record<string, number>;
}

export interface StructuredDeloadInput {
  recentSessions: StructuredDeloadSession[];
  recentAvgSleep?: number;
}

export interface StructuredDeloadRecommendation {
  suggestDeload: boolean;
  overallSeverity: 'none' | 'recommended' | 'critical';
  reasons: DeloadReasonItem[];
  actions: string[];
  formula: string;
}

export function evaluateStructuredDeload(
  input: StructuredDeloadInput,
): StructuredDeloadRecommendation {
  const { recentSessions, recentAvgSleep } = input;

  if (recentSessions.length < 2) {
    return {
      suggestDeload: false,
      overallSeverity: 'none',
      reasons: [],
      actions: [],
      formula:
        'Requires ≥2 consecutive completed sessions to compare rep output and systemic fatigue.',
    };
  }

  const [currentSession, previousSession] = recentSessions;
  if (!currentSession || !previousSession) {
    return {
      suggestDeload: false,
      overallSeverity: 'none',
      reasons: [],
      actions: [],
      formula: 'Requires valid consecutive session records.',
    };
  }

  let dropCount = 0;
  const droppedExercises: string[] = [];
  for (const [exercise, currentReps] of Object.entries(currentSession.exerciseReps)) {
    const prevReps = previousSession.exerciseReps[exercise];
    if (prevReps !== undefined && currentReps < prevReps) {
      dropCount += 1;
      droppedExercises.push(exercise);
    }
  }

  const hasPerformanceDrop = dropCount >= 3;
  const hasHighFatigue = currentSession.fatigue !== undefined && currentSession.fatigue >= 4;
  const hasLowSleep = recentAvgSleep !== undefined && recentAvgSleep < 6.0;

  const reasons: DeloadReasonItem[] = [];

  if (hasPerformanceDrop) {
    reasons.push({
      id: 'performance_drop',
      severity: 'high',
      title: 'Performance Regressing Across Exercises',
      description: `Reps dropped on ${dropCount} exercises (${droppedExercises.join(', ')}) compared to previous session.`,
      formula: 'dropCount >= 3 exercises with fewer total reps than last session',
      metric: `${dropCount} exercises dropped`,
    });
  }

  if (hasHighFatigue) {
    reasons.push({
      id: 'high_fatigue',
      severity: currentSession.fatigue === 5 ? 'high' : 'medium',
      title: 'Elevated Systemic Fatigue',
      description: `Session fatigue marked at ${currentSession.fatigue}/5, indicating central nervous system strain.`,
      formula: 'fatigue >= 4 on 1–5 scale',
      metric: `${currentSession.fatigue} / 5`,
    });
  }

  if (hasLowSleep) {
    reasons.push({
      id: 'sleep_deficit',
      severity: recentAvgSleep! < 5.0 ? 'high' : 'medium',
      title: 'Chronic Sleep Deficit',
      description: `7-day rolling sleep average is ${recentAvgSleep}h, below the 6h recovery threshold.`,
      formula: '7-day average sleep < 6.0 hours',
      metric: `${recentAvgSleep} hrs`,
    });
  }

  const suggestDeload = hasPerformanceDrop && (hasHighFatigue || hasLowSleep);
  let overallSeverity: 'none' | 'recommended' | 'critical' = 'none';

  if (suggestDeload) {
    const isCritical =
      (currentSession.fatigue !== undefined && currentSession.fatigue >= 5) ||
      (recentAvgSleep !== undefined && recentAvgSleep < 5.0) ||
      dropCount >= 4;
    overallSeverity = isCritical ? 'critical' : 'recommended';
  }

  const actions = suggestDeload
    ? [
        'Cut working sets by ~40% for the next 7 days.',
        'Keep all sets at RIR 2–3 (do not train to failure).',
        'Maintain load on main lifts to preserve neural adaptation while reducing volume.',
      ]
    : [];

  return {
    suggestDeload,
    overallSeverity,
    reasons,
    actions,
    formula: 'Deload suggested when: dropCount >= 3 AND (fatigue >= 4 OR avg sleep < 6.0h).',
  };
}

// --- PR Timeline Across All Exercises ---

export interface PRTimelineSet {
  loadUnit?: 'total' | 'perHand';
  exercise: string;
  load?: number;
  reps?: number;
  isWarmup?: boolean;
  status?: SetStatus;
  deletedAt?: string | Date | null;
}

export interface PRTimelineSession {
  bodyweightKg?: number;
  sessionId: string;
  date: string;
  sets: PRTimelineSet[];
}

export interface PRTimelineEvent {
  loadUnit?: 'total' | 'perHand';
  id: string;
  date: string;
  exerciseSlug: string;
  exerciseName: string;
  type: 'weight_pr' | '1rm_pr' | 'first_recorded';
  load: number;
  reps: number;
  estimated1RM?: number;
  previousRecord: number;
  improvement: number;
  improvementPercent: number;
  formula: string;
}

export function calculatePRTimeline(
  sessions: PRTimelineSession[],
  exerciseMap: Record<string, string>,
): PRTimelineEvent[] {
  // Chronological ascending sort
  const sortedSessions = [...sessions].sort((a, b) => a.date.localeCompare(b.date));

  const runningMaxLoad: Record<string, number> = {};
  const runningBest1RM: Record<string, number> = {};
  const events: PRTimelineEvent[] = [];

  for (const session of sortedSessions) {
    for (const set of session.sets) {
      if (!isValidWorkingSet(set)) continue;
      const load = set.load ?? 0;
      const reps = set.reps ?? 0;
      if (load <= 0 || reps <= 0) continue;

      const slug = set.exercise;
      const key = slug + '-' + (set.loadUnit ?? '');
      const name = exerciseMap[slug] || slug;
      const est1RM =
        reps <= MAX_REPS_FOR_1RM_ESTIMATE
          ? slug === 'weighted-pull-up'
            ? session.bodyweightKg
              ? calculate1RM(load + session.bodyweightKg, reps)
              : undefined
            : calculate1RM(load, reps)
          : undefined;

      const hasHistory = runningMaxLoad[key] !== undefined;
      const prevLoad = runningMaxLoad[key] || 0;
      const prev1RM = runningBest1RM[key] || 0;

      if (!hasHistory) {
        runningMaxLoad[key] = load;
        if (est1RM !== undefined) runningBest1RM[key] = est1RM;
        events.push({
          id: `${session.sessionId}-${key}-${session.date}-first`,
          date: session.date,
          exerciseSlug: slug,
          exerciseName: name,
          loadUnit: set.loadUnit,
          type: 'first_recorded',
          load,
          reps,
          estimated1RM: est1RM,
          previousRecord: load,
          improvement: 0,
          improvementPercent: 0,
          formula:
            est1RM === undefined ? 'First recorded load' : 'Epley: load \u00d7 (1 + reps/30)',
        });
      } else if (load > prevLoad) {
        const improvement = Math.round((load - prevLoad) * 10) / 10;
        const improvementPercent = Math.round((improvement / (prevLoad || 1)) * 100);
        runningMaxLoad[key] = load;
        if (est1RM !== undefined && est1RM > prev1RM) runningBest1RM[key] = est1RM;

        events.push({
          id: `${session.sessionId}-${key}-${session.date}-weight`,
          date: session.date,
          exerciseSlug: slug,
          exerciseName: name,
          loadUnit: set.loadUnit,
          type: 'weight_pr',
          load,
          reps,
          estimated1RM: est1RM,
          previousRecord: prevLoad,
          improvement,
          improvementPercent,
          formula: 'Max Load Record: load > previous max load',
        });
      } else if (est1RM !== undefined && est1RM > prev1RM) {
        if (prev1RM === 0) {
          runningBest1RM[key] = est1RM;
          continue;
        }
        const improvement = Math.round((est1RM - prev1RM) * 10) / 10;
        const improvementPercent = Math.round((improvement / prev1RM) * 100);
        runningBest1RM[key] = est1RM;

        events.push({
          id: `${session.sessionId}-${key}-${session.date}-1rm`,
          date: session.date,
          exerciseSlug: slug,
          exerciseName: name,
          loadUnit: set.loadUnit,
          type: '1rm_pr',
          load,
          reps,
          estimated1RM: est1RM,
          previousRecord: prev1RM,
          improvement,
          improvementPercent,
          formula: 'Estimated 1RM Record: Epley 1RM > previous best 1RM',
        });
      }
    }
  }

  // Return newest first (descending order)
  return events.reverse();
}

// --- Weekly Review ---

export interface WeeklyReviewSessionSet {
  exercise: string;
  load?: number;
  reps?: number;
  rir?: number;
  isWarmup?: boolean;
  status?: SetStatus;
  deletedAt?: string | Date | null;
}

export interface WeeklyReviewSession {
  sessionId: string;
  date: string;
  fatigue?: number;
  sets: WeeklyReviewSessionSet[];
}

export interface WeeklyReviewDailyLog {
  date: string;
  weightKg?: number;
  calories?: number | null;
  proteinG?: number;
  sleepHours?: number;
}

export interface WeeklyReviewInput {
  weekStart: string;
  weekEnd: string;
  dailyLogs: WeeklyReviewDailyLog[];
  sessions: WeeklyReviewSession[];
  prsHit: Array<{ exerciseName: string; load: number; reps: number; estimated1RM?: number }>;
  exerciseMuscleMap: Record<string, string>;
}

export interface WeeklyReviewMetrics {
  weekStart: string;
  weekEnd: string;
  totalWorkouts: number;
  totalHardSets: number;
  avgSleep: number | null;
  avgCalories: number | null;
  avgProteinPerKg: number | null;
  weightChangeKg: number | null;
  weeklyRateKg: number | null;
  prsHit: Array<{ exerciseName: string; load: number; reps: number; estimated1RM?: number }>;
  topMusclesByVolume: Array<{ muscle: string; hardSets: number }>;
  readinessAvg: number | null;
}

export function computeWeeklyReviewMetrics(input: WeeklyReviewInput): WeeklyReviewMetrics {
  const { weekStart, weekEnd, dailyLogs, sessions, prsHit, exerciseMuscleMap } = input;

  const totalWorkouts = sessions.length;

  let totalHardSets = 0;
  const muscleSetCount: Record<string, number> = {};

  for (const session of sessions) {
    for (const set of session.sets) {
      if (isHardSet(set)) {
        totalHardSets += 1;
        const muscle = exerciseMuscleMap[set.exercise] || 'other';
        muscleSetCount[muscle] = (muscleSetCount[muscle] || 0) + 1;
      }
    }
  }

  const topMusclesByVolume = Object.entries(muscleSetCount)
    .map(([muscle, hardSets]) => ({ muscle, hardSets }))
    .sort((a, b) => b.hardSets - a.hardSets);

  // Daily log metrics
  const sleeps = dailyLogs
    .map((l) => l.sleepHours)
    .filter((s): s is number => typeof s === 'number' && s > 0);
  const avgSleep =
    sleeps.length > 0
      ? Math.round((sleeps.reduce((a, b) => a + b, 0) / sleeps.length) * 10) / 10
      : null;

  const calories = dailyLogs
    .map((l) => l.calories)
    .filter((c): c is number => typeof c === 'number' && c > 0);
  const avgCalories =
    calories.length > 0 ? Math.round(calories.reduce((a, b) => a + b, 0) / calories.length) : null;

  const weights = dailyLogs
    .map((l) => l.weightKg)
    .filter((w): w is number => typeof w === 'number' && w > 0);
  const avgWeight = weights.length > 0 ? weights.reduce((a, b) => a + b, 0) / weights.length : null;

  const proteins = dailyLogs
    .map((l) => l.proteinG)
    .filter((p): p is number => typeof p === 'number' && p > 0);
  const avgProtein =
    proteins.length > 0 ? proteins.reduce((a, b) => a + b, 0) / proteins.length : null;

  const avgProteinPerKg =
    avgProtein !== null && avgWeight !== null && avgWeight > 0
      ? Math.round((avgProtein / avgWeight) * 100) / 100
      : null;

  let weightChangeKg: number | null = null;
  if (weights.length >= 2) {
    const firstWeight = weights[0];
    const lastWeight = weights[weights.length - 1];
    if (typeof firstWeight === 'number' && typeof lastWeight === 'number') {
      weightChangeKg = Math.round((lastWeight - firstWeight) * 100) / 100;
    }
  }

  return {
    weekStart,
    weekEnd,
    totalWorkouts,
    totalHardSets,
    avgSleep,
    avgCalories,
    avgProteinPerKg,
    weightChangeKg,
    weeklyRateKg: weightChangeKg,
    prsHit,
    topMusclesByVolume,
    readinessAvg: null,
  };
}

export function generateWeeklyReviewSummary(metrics: WeeklyReviewMetrics): string {
  const lines: string[] = [
    `### Weekly Review: ${metrics.weekStart} – ${metrics.weekEnd}`,
    `- **Workouts Completed**: ${metrics.totalWorkouts}`,
    `- **Total Hard Sets**: ${metrics.totalHardSets}`,
    `- **Avg Sleep**: ${metrics.avgSleep !== null ? `${metrics.avgSleep} hrs` : 'N/A'}`,
    `- **Avg Calories**: ${metrics.avgCalories !== null ? `${metrics.avgCalories} kcal` : 'N/A'}`,
    `- **Avg Protein/kg**: ${metrics.avgProteinPerKg !== null ? `${metrics.avgProteinPerKg} g/kg` : 'N/A'}`,
    `- **Weight Change**: ${metrics.weightChangeKg !== null ? `${metrics.weightChangeKg > 0 ? '+' : ''}${metrics.weightChangeKg} kg` : 'N/A'}`,
  ];

  if (metrics.prsHit && metrics.prsHit.length > 0) {
    lines.push(
      `- **PRs Celebrated**: ${metrics.prsHit.map((p) => `${p.exerciseName} (${p.load}kg × ${p.reps})`).join(', ')}`,
    );
  }

  if (metrics.topMusclesByVolume && metrics.topMusclesByVolume.length > 0) {
    const top3 = metrics.topMusclesByVolume
      .slice(0, 3)
      .map((m) => `${m.muscle} (${m.hardSets} sets)`)
      .join(', ');
    lines.push(`- **Top Targeted Muscles**: ${top3}`);
  }

  return lines.join('\n');
}
