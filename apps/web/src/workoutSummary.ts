import type { IPlanItem, ISetLog } from '@fitness-app/shared';

export function workoutSummary(
  items: Pick<IPlanItem, 'exercise' | 'sets' | 'skill'>[],
  sets: ISetLog[],
) {
  let logged = 0;
  const rated = new Map<string, number>();
  const recorded = new Map<string, number>();
  for (const row of sets) {
    if (row.deletedAt || row.isWarmup || row.status === 'skipped' || row.status === 'planned')
      continue;
    if (!((row.reps ?? 0) > 0 || (row.seconds ?? 0) > 0)) continue;
    logged++;
    recorded.set(row.exercise, (recorded.get(row.exercise) ?? 0) + 1);
    if (row.rir != null) rated.set(row.exercise, (rated.get(row.exercise) ?? 0) + 1);
  }
  let total = 0;
  let done = 0;
  for (const item of items) {
    total += item.sets;
    const eligible = item.skill ? recorded : rated;
    done += Math.min(item.sets, eligible.get(item.exercise) ?? 0);
  }
  return { logged, done, total };
}

export function summaryLabel({ logged, done, total }: ReturnType<typeof workoutSummary>) {
  return `${logged} ${logged === 1 ? 'set' : 'sets'} logged · ${done} of ${total} planned sets complete`;
}
