import {
  getDayKeyFromDate,
  resolveSessionStatus,
  scheduledDays,
  shiftDateIST,
  trainingPeriod,
  performedPlan,
  type IPlanDay,
  type ISession,
  type Options,
  type TrainingSchedule,
} from '@fitness-app/shared';

export interface WorkoutSchedule {
  schedule: TrainingSchedule;
  options: Options;
  originalDays: IPlanDay[];
}

export function nextWorkout(
  today: string,
  sessions: ISession[],
  { schedule, options, originalDays }: WorkoutSchedule,
) {
  const { week, program } = trainingPeriod(schedule, today);
  for (let offset = 1; offset <= 7; offset++) {
    const date = shiftDateIST(today, offset);
    const next = trainingPeriod(schedule, date);
    const rows = sessions.filter((s) => s.date === date && !s.deletedAt);
    const dated =
      rows.find((s) => !s.finishedAt && resolveSessionStatus(s) === 'in_progress') ??
      rows.find((s) => !s.finishedAt && resolveSessionStatus(s) === 'planned');
    // A recorded skip or finish replaces the weekday, even on a shifted day.
    if (rows.length && !dated) continue;
    if (next.week > 12 && !dated) return { kind: 'review' } as const;
    const key = dated?.planDayKey ?? getDayKeyFromDate(date);
    const days =
      scheduledDays(
        schedule,
        date,
        next.week === week && next.program === program ? options : {},
      ) ?? originalDays;
    const plan =
      performedPlan(dated) ??
      (dated && originalDays.length ? originalDays : days).find((day) => day.key === key);
    if (!plan) return null;
    if (plan.kind === 'training' && plan.items.length)
      return { kind: 'workout', date, plan, saved: !!dated?.prescription } as const;
  }
  return null;
}
