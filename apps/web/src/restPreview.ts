import {
  bodyweight,
  gymLoadLabel,
  loadLabel,
  timed,
  totalLoad,
  type EquipmentAdvice,
  type IPlanItem,
  type ISession,
  type ISetLog,
} from '@fitness-app/shared';
import { completedWork } from './workoutSummary.ts';

// The card and timer must agree when Hybrid switches to the capped rep range.
export function exerciseTarget(item: IPlanItem, current: ISetLog[], prior: ISetLog[], gym = false) {
  if (gym) return item;
  const atCap =
    item.rir &&
    item.exercise === 'incline-db-press' &&
    [...current, ...prior].some(
      (s) =>
        !s.deletedAt &&
        !s.isWarmup &&
        s.status !== 'skipped' &&
        s.status !== 'planned' &&
        s.loadUnit === 'perHand' &&
        (s.load ?? 0) >= 15,
    );
  return atCap ? { ...item, repMin: 12, repMax: 20 } : item;
}

export function nextSet(
  trigger: string,
  session: ISession,
  items: IPlanItem[],
  groups: Map<string, ISetLog[]>,
) {
  const start = items.findIndex((item) => item.exercise === trigger);
  if (
    start < 0 ||
    session.deletedAt ||
    session.finishedAt ||
    session.status === 'completed' ||
    session.status === 'skipped'
  )
    return null;
  for (let offset = 0; offset < items.length; offset++) {
    const index = (start + offset) % items.length;
    const item = items[index]!;
    if (session.exercises?.some((e) => e.exercise === item.exercise && e.status === 'skipped'))
      continue;
    const rows = (groups.get(item.exercise) ?? [])
      .filter((s) => !s.deletedAt && !s.isWarmup)
      .sort((a, b) => a.setIndex - b.setIndex);
    // A skip takes a place in the sequence without earning completion credit.
    const settled = (row: ISetLog) => row.status === 'skipped' || completedWork(item, row);
    if (rows.filter(settled).length >= item.sets) continue;
    if (index < start) return { kind: 'remaining', index } as const;
    const pending = rows.findIndex((row) => !settled(row));
    const number = (pending < 0 ? rows.length : pending) + 1;
    return { kind: 'set', item, number, rows } as const;
  }
  return { kind: 'review' } as const;
}

function suggestedLoad(slug: string, set?: ISetLog, gym = false) {
  if (!set || set.load == null || !Number.isFinite(set.load) || timed(slug)) return;
  if (set.load === 0 && bodyweight(slug)) return 'Bodyweight';
  if (set.load <= 0 || !set.loadUnit || (!gym && set.loadUnit === 'perHand' && set.load > 15))
    return;
  if (gym) return `${set.load} ${gymLoadLabel(slug)}`;
  return `${set.load} ${loadLabel(slug, set.loadUnit)}`;
}

export function targetDetails(
  item: IPlanItem,
  number: number,
  rows: ISetLog[],
  prior: ISetLog[],
  advice?: EquipmentAdvice,
  gym = false,
) {
  const target = exerciseTarget(item, rows, prior, gym);
  const slug = item.exercise;
  const hold = timed(slug);
  const range = `${advice?.repMin ?? target.repMin}–${advice?.repMax ?? target.repMax} ${hold ? 'seconds' : 'reps'}${item.perSide ? ' per side' : ''}`;
  const previous = prior.filter((s) => s.exercise === slug && !s.isWarmup && !s.deletedAt)[
    number - 1
  ];
  const last = previous && completedWork(item, previous) ? previous : undefined;
  const current = rows[number - 1] ?? rows.filter((s) => completedWork(item, s)).at(-1);
  // Don't fill a cleared load from history. Before the first row only reuse
  // a previous load in the unit the new exercise expects.
  const unit = totalLoad(slug) ? 'total' : 'perHand';
  const source = current ?? (last?.loadUnit === unit ? last : undefined);
  const suggestion = advice?.message ?? suggestedLoad(slug, source, gym);
  const amount = hold ? last?.seconds : last?.reps;
  const comparable =
    last &&
    (!advice ||
      (advice.load != null && last.load === advice.load && last.loadUnit === advice.unit)) &&
    amount &&
    amount > 0 &&
    last.assistance === current?.assistance &&
    (slug !== 'assisted-pistol-squat' || !!last.assistance) &&
    (hold
      ? !last.load && !current?.load
      : suggestion && last.loadUnit === source?.loadUnit && last.load === source.load);
  const result = comparable
    ? `${amount} ${hold ? 'seconds' : 'reps'}${item.perSide ? ' per side' : ''}${last.rir != null ? ` at RIR ${last.rir}` : ''}`
    : undefined;
  return { range, suggestion, result };
}

// Keep this local so the timer can respond to unsynced sets during a workout.
export function restCue(
  item: IPlanItem,
  number: number,
  rows: ISetLog[],
  advice?: EquipmentAdvice,
  prior: ISetLog[] = [],
  gym = false,
) {
  if (item.skill || timed(item.exercise) || number < 2) return;
  const previous = rows[number - 2];
  if (!previous || !completedWork(item, previous) || previous.rir == null || previous.reps == null)
    return;
  if (previous.rir === 0)
    return 'No reps left last set. Take the full rest and avoid increasing the load.';
  if (
    advice &&
    (advice.load == null || advice.load !== previous.load || advice.unit !== previous.loadUnit)
  )
    return;
  if (
    rows[number - 1] &&
    (rows[number - 1]?.load !== previous.load || rows[number - 1]?.loadUnit !== previous.loadUnit)
  )
    return;
  if (!suggestedLoad(item.exercise, previous, gym)) return;
  const target = exerciseTarget(item, rows, prior, gym);
  const min = advice?.repMin ?? target.repMin;
  if (previous.reps < min)
    return 'Below the target range last set. Prioritize clean reps and the planned effort.';
  const reps = Math.min(previous.reps, advice?.repMax ?? target.repMax);
  return `Aim for ${reps} reps${item.perSide ? ' per side' : ''} at this load.`;
}
