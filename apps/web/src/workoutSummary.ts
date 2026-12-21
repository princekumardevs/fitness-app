import type { IPlanItem, ISetLog } from '@fitness-app/shared';

export function recordedWork(row: ISetLog) {
  return (
    !row.deletedAt &&
    !row.isWarmup &&
    row.status !== 'skipped' &&
    row.status !== 'planned' &&
    ((row.reps ?? 0) > 0 || (row.seconds ?? 0) > 0)
  );
}

export function completedWork(item: Pick<IPlanItem, 'skill'>, row: ISetLog) {
  return recordedWork(row) && (item.skill || row.rir != null);
}

export function nextSetIndex(sets: ISetLog[]) {
  return sets.reduce((highest, row) => Math.max(highest, row.setIndex), 0) + 1;
}

export function workoutSummary(
  items: Pick<IPlanItem, 'exercise' | 'sets' | 'skill'>[],
  sets: ISetLog[],
) {
  const byExercise = new Map<string, ISetLog[]>();
  for (const row of sets) {
    const group = byExercise.get(row.exercise);
    if (group) group.push(row);
    else byExercise.set(row.exercise, [row]);
  }
  let total = 0;
  let done = 0;
  for (const item of items) {
    total += item.sets;
    const rows = byExercise.get(item.exercise) ?? [];
    done += Math.min(item.sets, rows.filter((row) => completedWork(item, row)).length);
  }
  return { logged: sets.filter(recordedWork).length, done, total };
}

export function summaryLabel({ logged, done, total }: ReturnType<typeof workoutSummary>) {
  return `${logged} ${logged === 1 ? 'set' : 'sets'} logged · ${done} of ${total} planned sets complete`;
}
