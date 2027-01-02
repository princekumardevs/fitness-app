import {
  trainingPeriod,
  trainingSchedule,
  scheduledDays,
  calculateAdherence,
  getDayKeyFromDate,
  getTodayDateIST,
  getWeekRange,
  shiftDateIST,
  type AdherenceSessionInput,
} from '@fitness-app/shared';
import { analyticsStatus } from './workoutHistory.js';
import { Settings } from '../models/Settings.js';
import { PlanDay } from '../models/PlanDay.js';
import { Session } from '../models/Session.js';

export async function loadAdherence(weeks: number, today = getTodayDateIST()) {
  const from = shiftDateIST(today, 1 - 7 * weeks);
  const [plan, sessions, settings] = await Promise.all([
    PlanDay.find().select('key kind'),
    Session.find({ date: { $gte: from, $lte: today }, deletedAt: { $exists: false } })
      .sort({
        date: 1,
        startedAt: 1,
      })
      .lean(),
    Settings.findOne().select('block.start block.bars block.pike training').lean(),
  ]);
  const schedule = trainingSchedule(settings);
  const required = (date: string, key: string) => {
    const { program, week } = trainingPeriod(schedule, date);
    if (program === 'original') return training.has(key);
    if (week < 1 || week > 12) return false;
    // No local Saturday options here: Hybrid practice is always optional.
    return scheduledDays(schedule, date)?.some((d) => d.key === key && d.kind === 'training');
  };
  const training = new Set<string>(
    plan.filter((day) => day.kind === 'training').map((day) => day.key),
  );

  // A plan day occurs once per calendar week. A shifted workout replaces
  // its original date, including when it moves onto the usual rest day.
  const slots = new Map<string, AdherenceSessionInput>();
  const slotKey = (date: string, key: string) => getWeekRange(date).weekStart + '-' + key;
  for (let date = from; date <= today; date = shiftDateIST(date, 1)) {
    const key = getDayKeyFromDate(date);
    if (required(date, key)) slots.set(slotKey(date, key), { date, status: 'planned' });
  }
  const logged: AdherenceSessionInput[] = [];
  for (const session of sessions) {
    const { date, planDayKey, skipReason } = session;
    const status = analyticsStatus(session);
    if (!status) continue;
    const { program } = trainingPeriod(schedule, date);
    if (!plan.length && program === 'original') {
      // Without a schedule only recorded outcomes are known.
      if (status === 'completed' || status === 'skipped') logged.push({ date, status, skipReason });
      continue;
    }
    if (!required(date, planDayKey)) continue;
    if (program !== 'original' && session.prescription?.program !== program) continue;
    const key = slotKey(date, planDayKey);
    if (slots.get(key)?.status !== 'completed') slots.set(key, { date, status, skipReason });
  }
  const inputs = [...slots.values(), ...logged];
  function summarize(start: string, end: string) {
    const within = (date: string) => date >= start && date <= end;
    return calculateAdherence(inputs.filter((s) => within(s.date)));
  }
  const weeklyBreakdown = Array.from({ length: weeks }, (_, i) => {
    const weekStart = shiftDateIST(from, i * 7);
    const result = summarize(weekStart, shiftDateIST(weekStart, 6));
    return {
      weekStart,
      completed: result.completedSessions,
      planned: result.plannedSessions,
      excused: result.excusedSkips,
      unexcused: result.unexcusedSkips,
    };
  });
  return {
    hasPlan:
      plan.length > 0 ||
      !!settings?.block ||
      trainingPeriod(schedule, today).program !== 'original',
    sessions,
    adherence: summarize(from, today),
    weeklyBreakdown,
  };
}
