import {
  calculateWeeklyVolume,
  extraMuscles,
  gymExercises,
  getWeekRange,
  isHardSet,
  isValidWorkingSet,
  type ISetLog,
} from '@fitness-app/shared';
import { finished } from './activity.ts';
import { CATALOG_EXERCISES } from './constants/exercises.ts';
import type { Activity } from './db/activity.ts';

// Saved PPL exercises outside the selectable catalog. Match the plan's primary muscles.
export const fallbackMuscles: Record<string, string> = {
  ...Object.fromEntries(gymExercises.map((e) => [e.slug, e.primaryMuscle])),
  'deficit-push-up': 'chest',
  'db-skullcrusher': 'triceps',
  'one-arm-db-row': 'lats',
  'db-pullover': 'lats',
  'rear-delt-raise': 'rear delts',
  'incline-style-db-curl': 'biceps',
  'two-arm-bent-over-db-row': 'lats',
  'paused-single-arm-row': 'lats',
  'db-shrug': 'traps',
  'standing-db-curl': 'biceps',
  'reverse-curl': 'forearms',
  'heel-elevated-goblet-squat': 'quads',
  'sissy-squat': 'quads',
  'single-leg-calf-raise': 'calves',
  'lying-leg-raise': 'abs',
  'weighted-crunch': 'abs',
  'staggered-rdl': 'hamstrings',
  'sliding-leg-curl': 'hamstrings',
  'db-hip-thrust': 'glutes',
  ...extraMuscles,
  ...Object.fromEntries(CATALOG_EXERCISES.map((e) => [e.slug, e.primaryMuscle])),
};

export interface MuscleDetail {
  workingSets: number;
  contributors: Map<string, number>;
  last?: { date: string; days: number; hardSets: number };
}

export function muscleActivity(
  data: Activity,
  week: string,
  today: string,
  fallback: Record<string, string>,
) {
  const { weekStart, weekEnd } = getWeekRange(week);
  const through = weekEnd < today ? weekEnd : today;
  const muscles = Object.assign(
    Object.create(null) as Record<string, string>,
    data.muscles ?? fallback,
  );
  const details = new Map<string, MuscleDetail>();
  const weekly: ISetLog[] = [];
  const unknown = new Map<string, number>();
  let workingSets = 0;
  for (const session of data.sessions) {
    if (
      session.deletedAt ||
      session.date > through ||
      (!finished(session) && session.status !== 'in_progress')
    )
      continue;
    for (const row of session.sets) {
      if (!isValidWorkingSet(row)) continue;
      if (session.date >= weekStart) workingSets++;
      const muscle = muscles[row.exercise];
      const hard = isHardSet(row);
      if (!muscle) {
        if (hard && session.date >= weekStart)
          unknown.set(row.exercise, (unknown.get(row.exercise) ?? 0) + 1);
        continue;
      }
      let detail = details.get(muscle);
      if (!detail) {
        detail = { workingSets: 0, contributors: new Map() };
        details.set(muscle, detail);
      }
      if (session.date >= weekStart) detail.workingSets++;
      if (session.date >= weekStart && hard) {
        weekly.push(row);
        detail.contributors.set(row.exercise, (detail.contributors.get(row.exercise) ?? 0) + 1);
      }
      if (!detail.last || session.date > detail.last.date)
        detail.last = {
          date: session.date,
          days: (Date.parse(through) - Date.parse(session.date)) / 86400000,
          hardSets: 0,
        };
      if (hard && session.date === detail.last.date) detail.last.hardSets++;
    }
  }
  const summary = calculateWeeklyVolume(weekly, muscles, data.complete ? data.targets : {}, week);
  // Even a region without a band can be inspected. Never infer zero from partial history.
  const regions = data.complete ? new Set(Object.values(muscles)) : details.keys();
  for (const muscle of regions) {
    if (muscle && !summary.muscles.some((item) => item.muscle === muscle))
      summary.muscles.push({
        muscle,
        hardSets: 0,
        status: 'unrated',
        targetMin: null,
        targetMax: null,
      });
  }
  return { summary, details, unknown, through, workingSets, complete: data.complete };
}

export type MuscleActivity = ReturnType<typeof muscleActivity>;
