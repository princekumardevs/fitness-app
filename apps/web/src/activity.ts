import { getWeekRange, shiftDateIST } from '@fitness-app/shared';
import type { ActivitySession } from './api/client.ts';
import { recordedWork } from './workoutSummary.ts';

export function finished(session: ActivitySession) {
  return (
    !session.deletedAt &&
    (session.status === 'completed' ||
      ((!session.status || session.status === 'in_progress') &&
        !!session.finishedAt &&
        Number.isFinite(Date.parse(session.finishedAt))))
  );
}

export function completedWorkout(session: ActivitySession) {
  return finished(session) && session.sets.some(recordedWork);
}

export function calendarDays(
  sessions: ActivitySession[],
  year: number,
  today: string,
  complete: boolean,
  scheduledRest: (date: string) => boolean,
  recentOnly = false,
) {
  const start = `${year}-01-01`;
  const end = `${year}-12-31`;
  const { weekStart, weekEnd } = getWeekRange(today);
  const recentStart = shiftDateIST(weekStart, -21);
  const byDate = new Map<string, ActivitySession[]>();
  for (const session of sessions) {
    if (session.deletedAt) continue;
    const group = byDate.get(session.date);
    if (group) group.push(session);
    else byDate.set(session.date, [session]);
  }
  const days = [];
  const current = today.startsWith(String(year));
  const first = recentOnly || (current && recentStart < start) ? recentStart : start;
  const last = recentOnly || (current && weekEnd > end) ? weekEnd : end;
  for (let date = first; date <= last; date = shiftDateIST(date, 1)) {
    const rows = byDate.get(date) ?? [];
    const count = date > today ? 0 : rows.filter(completedWorkout).length;
    const skipped = rows.some((s) => s.status === 'skipped');
    let state = 'No workout';
    if (date > today) state = 'Future';
    else if (count) state = 'Trained';
    else if (skipped) state = 'Skipped';
    else if (!complete) state = 'Unknown';
    else if (rows.some((s) => s.status === 'in_progress' && !finished(s))) state = 'In progress';
    else if (rows.length ? rows.every((s) => s.prescription?.kind === 'rest') : scheduledRest(date))
      state = 'Scheduled rest';
    days.push({ date, count, state, skipped });
  }
  return {
    year: days.filter((day) => day.date >= start && day.date <= end),
    recent: days.filter((day) => day.date >= recentStart && day.date <= weekEnd),
  };
}

export type CalendarDay = ReturnType<typeof calendarDays>['year'][number];

export function totals(days: CalendarDay[]) {
  const active = days.filter((day) => day.count > 0);
  return { days: active.length, sessions: active.reduce((sum, day) => sum + day.count, 0) };
}
