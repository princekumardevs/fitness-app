import {
  calculateRepsAtLoadOverTime,
  computeWeeklyRows,
  getWeekRange,
  shiftDateIST,
  type WeeklyContext,
  type ExerciseSessionInput,
} from '@fitness-app/shared';
import { DailyLog, SetLog } from '../models/index.js';
import { Measurement } from '../models/Measurement.js';
import { loadAdherence } from './adherence.js';
import { analyticsStatus, workingSetFilter } from './workoutHistory.js';

// Seven closed IST weeks provide a baseline for six adjacent comparisons.
export async function nutritionContext(): Promise<WeeklyContext[]> {
  const end = shiftDateIST(getWeekRange().weekStart, -1);
  const date = { $gte: shiftDateIST(end, -48), $lte: end };
  const [training, days, measures] = await Promise.all([
    loadAdherence(7, end),
    DailyLog.find({ date }).select('date sleepHours steps').lean(),
    Measurement.find({ date }).select('date waist arm chest shoulders').sort({ date: 1 }).lean(),
  ]);
  const completed = training.sessions.filter((s) => analyticsStatus(s) === 'completed');
  const sessionDates = new Map(completed.map((s) => [String(s._id), s.date]));
  const sets = await SetLog.find({
    ...workingSetFilter,
    sessionId: { $in: completed.map((s) => s._id) },
    load: { $gt: 0 },
  })
    .select('sessionId exercise load loadUnit reps')
    .lean();
  const groups = new Map<string, Map<string, ExerciseSessionInput>>();
  for (const set of sets) {
    const id = String(set.sessionId),
      when = sessionDates.get(id);
    if (!when || !set.loadUnit) continue;
    const key = JSON.stringify([set.exercise, set.loadUnit]);
    const sessions = groups.get(key) ?? new Map<string, ExerciseSessionInput>();
    const row: ExerciseSessionInput = sessions.get(id) ?? { sessionId: id, date: when, sets: [] };
    row.sets.push({ load: set.load, reps: set.reps });
    sessions.set(id, row);
    groups.set(key, sessions);
  }
  const series = [...groups].flatMap(([key, sessions]) => {
    const [exercise, unit] = JSON.parse(key) as [string, string];
    return calculateRepsAtLoadOverTime([...sessions.values()]).map((group) => ({
      ...group,
      exercise,
      unit,
    }));
  });
  const stats = computeWeeklyRows(days);
  return training.weeklyBreakdown.map(({ weekStart: start, completed, planned, excused }) => {
    const end = shiftDateIST(start, 6),
      prior = shiftDateIST(start, -7);
    const within = (row: { date: string }) => row.date >= start && row.date <= end;
    const week = days.filter(within);
    const row = stats.find((r) => r.weekStart === start);
    const metric = (key: 'steps' | 'sleepHours', mean?: number | null) => {
      const count = week.filter((d) => typeof d[key] === 'number').length;
      return { days: count, mean: count >= 4 ? (mean ?? null) : null };
    };
    const measurements = (['waist', 'arm', 'chest', 'shoulders'] as const).flatMap((site) => {
      const values = measures.filter(
        (d) => within(d) && typeof d[site] === 'number' && d[site]! > 0,
      );
      return values.length ? [{ site, cm: values.at(-1)![site]!, days: values.length }] : [];
    });
    const strength = series
      .flatMap(({ exercise, unit, load, history }) => {
        const a = history.filter((h) => h.date >= prior && h.date < start),
          b = history.filter(within);
        if (!a.length || !b.length) return [];
        return [
          {
            exercise,
            unit,
            load,
            before: Math.max(...a.map((h) => h.maxReps)),
            after: Math.max(...b.map((h) => h.maxReps)),
            priorSessions: a.length,
            sessions: b.length,
          },
        ];
      })
      .sort((a, b) => a.exercise.localeCompare(b.exercise) || b.load - a.load);
    return {
      start,
      end,
      training: training.hasPlan ? { completed, planned, excused } : null,
      sleep: metric('sleepHours', row?.sleepAvg),
      steps: metric('steps', row?.stepsAvg),
      measurements,
      strength,
    };
  });
}
