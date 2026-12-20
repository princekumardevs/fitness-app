import {
  getDayKeyFromDate,
  resolveSessionStatus,
  scheduledDays,
  shiftDateIST,
  trainingWeek,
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
  const week = trainingWeek(schedule.start, today);
  for (let offset = 1; offset <= 7; offset++) {
    const date = shiftDateIST(today, offset);
    const nextWeek = trainingWeek(schedule.start, date);
    if (nextWeek > 12) return { kind: 'review' } as const;
    const rows = sessions.filter((s) => s.date === date && !s.deletedAt);
    const dated =
      rows.find((s) => !s.finishedAt && resolveSessionStatus(s) === 'in_progress') ??
      rows.find((s) => !s.finishedAt && resolveSessionStatus(s) === 'planned');
    // A recorded skip or finish replaces the weekday, even on a shifted day.
    if (rows.length && !dated) continue;
    const key = dated?.planDayKey ?? getDayKeyFromDate(date);
    const days = scheduledDays(schedule, date, nextWeek === week ? options : {}) ?? originalDays;
    const plan = dated?.prescription ?? days.find((day) => day.key === key);
    if (!plan) return null;
    if (plan.kind === 'training' && plan.items.length)
      return { kind: 'workout', date, plan, saved: !!dated?.prescription } as const;
  }
  return null;
}
