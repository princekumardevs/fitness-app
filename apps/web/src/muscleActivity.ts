import {
  calculateWeeklyVolume,
  getWeekRange,
  isHardSet,
  isValidWorkingSet,
  type ISetLog,
} from '@fitness-app/shared';
import { finished } from './activity.ts';
import type { Activity } from './db/activity.ts';

export interface MuscleDetail {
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
  for (const session of data.sessions) {
    if (
      session.deletedAt ||
      session.date > through ||
      (!finished(session) && session.status !== 'in_progress')
    )
      continue;
    for (const row of session.sets) {
      if (!isValidWorkingSet(row)) continue;
      const muscle = muscles[row.exercise];
      const hard = isHardSet(row);
      if (!muscle) {
        if (hard && session.date >= weekStart)
          unknown.set(row.exercise, (unknown.get(row.exercise) ?? 0) + 1);
        continue;
      }
      let detail = details.get(muscle);
      if (!detail) {
        detail = { contributors: new Map() };
        details.set(muscle, detail);
      }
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
  return { summary, details, unknown, through, complete: data.complete };
}

export type MuscleActivity = ReturnType<typeof muscleActivity>;
