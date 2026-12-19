import {
  trainingWeek,
  hybridTraining,
  trainingSwitch,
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
    Settings.findOne().select('block.start').lean(),
  ]);
  const start = settings?.block?.start ?? hybridTraining.start;
  const switchDate = start === hybridTraining.start ? trainingSwitch : start;
  const required = (date: string, key: string) => {
    if (date < switchDate) return training.has(key);
    if (date < start) return false;
    return trainingWeek(start, date) <= 12 && ['D1', 'D2', 'D4', 'D5'].includes(key);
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
    if (!plan.length && date < switchDate) {
      // Without a schedule only recorded outcomes are known.
      if (status === 'completed' || status === 'skipped') logged.push({ date, status, skipReason });
      continue;
    }
    if (!required(date, planDayKey)) continue;
    if (date >= switchDate && session.prescription?.program !== 'hybrid') continue;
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
    hasPlan: plan.length > 0 || !!settings?.block || today >= switchDate,
    sessions,
    adherence: summarize(from, today),
    weeklyBreakdown,
  };
}
