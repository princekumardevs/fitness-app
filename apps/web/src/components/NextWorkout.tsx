import { useQuery } from '@tanstack/react-query';
import {
  exerciseName,
  formatDisplayDate,
  shiftDateIST,
  timed,
  trainingPeriod,
} from '@fitness-app/shared';
import { fetchWorkoutList } from '../db/syncCache.ts';
import { nextWorkout, type WorkoutSchedule } from '../nextWorkout.ts';

export function NextWorkout({
  today,
  training,
  onPlan,
}: {
  today: string;
  training: WorkoutSchedule;
  onPlan?: () => void;
}) {
  const from = shiftDateIST(today, 1);
  const through = shiftDateIST(today, 7);
  const { data: sessions = [] } = useQuery({
    queryKey: ['sessions', 'preview', from, through],
    queryFn: () => fetchWorkoutList(from, through),
    enabled: trainingPeriod(training.schedule, from).week <= 12,
    retry: false,
    staleTime: 0,
    refetchOnMount: () => navigator.onLine,
    refetchOnReconnect: true,
  });
  const next = nextWorkout(today, sessions, training);
  if (!next) return null;
  if (next.kind === 'review') {
    return onPlan ? (
      <button type="button" className="font-semibold" onClick={onPlan}>
        Review training plan ›
      </button>
    ) : null;
  }
  const { plan, date, saved } = next;
  const names = plan.items.slice(0, 3).map((item) => exerciseName(item.exercise));
  return (
    <section
      aria-label="Next workout"
      className="w-full text-left rounded-lg bg-surface-raised px-3 pt-3"
    >
      <p className="text-xs text-muted">
        {saved ? 'Saved plan' : 'Planned'} · {formatDisplayDate(date)}
      </p>
      <h3 className="font-semibold mt-1">Next: {plan.name}</h3>
      <p className="text-sm text-muted">
        {plan.items.length} {plan.items.length === 1 ? 'exercise' : 'exercises'} ·{' '}
        {names.join(', ')}
        {plan.items.length > names.length && ' and more'}
      </p>
      <details key={date + plan.key}>
        <summary>Preview workout</summary>
        <ol className="pb-2 text-sm">
          {plan.items.map((item, i) => (
            <li className="py-2 border-t border-border" key={i}>
              <p className="font-semibold">{exerciseName(item.exercise)}</p>
              <p>
                {item.sets} × {item.repMin}–{item.repMax}{' '}
                {timed(item.exercise) ? 'seconds' : 'reps'}
                {item.perSide && ' per side'}
                {plan.program === 'gym' && ` · RIR ${item.rir}`}
                {item.restSec > 0 && ` · ${item.restSec}s rest`}
              </p>
              {item.notes && <p className="text-muted">{item.notes}</p>}
            </li>
          ))}
        </ol>
      </details>
    </section>
  );
}
