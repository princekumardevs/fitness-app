import {
  computeWeeklyRows,
  isRecordEligible,
  isSkill,
  gymExercise,
  recordKey,
  shiftDateIST,
  skills,
  type IDailyLog,
  type IMeasurement,
  type ISetLog,
} from '@fitness-app/shared';
import { completedWorkout } from './activity.ts';
import type { ActivitySession } from './api/client.ts';
import type { Activity } from './db/activity.ts';
import { fallbackMuscles, muscleActivity } from './muscleActivity.ts';
import { skillMilestones } from './skillMilestones.ts';

export function blockRange(start: string, today: string) {
  const end = shiftDateIST(start, 83);
  return { from: start, to: today < end ? today : end, today };
}

type Range = ReturnType<typeof blockRange>;

function inRange({ from, to }: Range) {
  return ({ date }: { date: string }) => date >= from && date <= to;
}

interface StrengthResult {
  set: ISetLog;
  perSide: boolean;
  results: { date: string; reps: number }[];
}

// One observation per workout at each exact load. A back-off set at a
// lighter weight cannot improve the result at a heavier weight.
function strengthResults(workouts: ActivitySession[]) {
  const groups = new Map<string, StrengthResult>();
  for (const session of workouts) {
    const bests = new Map<string, number>();
    for (const set of session.sets) {
      const slug = set.exercise;
      if (isSkill(slug) || !isRecordEligible(slug, set)) continue;
      const perSide = !!(
        session.prescription?.items?.find((i) => i.exercise === slug)?.perSide ??
        (session.prescription?.program === 'gym' && gymExercise(slug)?.perSide)
      );
      const key = JSON.stringify([recordKey(slug, set), set.load ?? 0, perSide]);
      if (!groups.has(key)) groups.set(key, { set, perSide, results: [] });
      bests.set(key, Math.max(bests.get(key) ?? 0, set.reps!));
    }
    for (const [key, reps] of bests) {
      groups.get(key)!.results.push({ date: session.date, reps });
    }
  }
  return [...groups.values()].sort(
    (a, b) => a.set.exercise.localeCompare(b.set.exercise) || (a.set.load ?? 0) - (b.set.load ?? 0),
  );
}

export function buildBlockReport(range: Range, activity: Activity, gym = false) {
  const sessions = activity.sessions
    .filter(inRange(range))
    .filter((s) => !s.deletedAt && (s.prescription?.program === 'gym') === gym);
  const workouts = sessions
    .filter(completedWorkout)
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        (a.startedAt ?? a.finishedAt ?? '').localeCompare(b.startedAt ?? b.finishedAt ?? ''),
    );
  const skips = sessions.filter((s) => s.status === 'skipped');
  const weeks = [];
  for (let from = range.from; from <= range.to; from = shiftDateIST(from, 7)) {
    const end = shiftDateIST(from, 6);
    const to = end < range.to ? end : range.to;
    const withinWeek = inRange({ ...range, from, to });
    const rows = workouts.filter(withinWeek);
    const partial = !activity.complete || end >= range.today;
    const { summary, unknown, workingSets } = muscleActivity(
      { ...activity, sessions: rows, complete: !partial },
      from,
      to,
      fallbackMuscles,
    );
    const targets = summary.muscles.filter((m) => m.targetMin != null);
    weeks.push({
      from,
      to,
      partial,
      days: new Set(rows.map((row) => row.date)).size,
      workouts: rows.length,
      skips: skips.filter(withinWeek).length,
      muscles: summary.muscles.filter((m) => m.targetMin != null || m.hardSets > 0),
      targets: targets.length,
      withinTarget: targets.filter((m) => m.status === 'optimal').length,
      hardSets: summary.totalHardSets,
      workingSets,
      unmapped: [...unknown.values()].reduce((sum, count) => sum + count, 0),
    });
  }
  return {
    complete: activity.complete,
    days: new Set(workouts.map((row) => row.date)).size,
    workouts: workouts.length,
    skips: skips.length,
    weeks,
    strength: strengthResults(workouts),
    skills: skills
      .map((slug) => ({ slug, ...skillMilestones(workouts, slug) }))
      .filter((skill) => skill.sessions > 0),
  };
}

export function weeklyWeights(range: Range, logs: IDailyLog[]) {
  const samples = logs.filter(inRange(range)).filter((row) => Number.isFinite(row.weightKg));
  return computeWeeklyRows(samples, range.today).map(
    ({ weekStart, weekEnd, weightAvg, daysLogged }) => ({
      from: weekStart,
      to: weekEnd < range.to ? weekEnd : range.to,
      kg: weightAvg!,
      samples: daysLogged,
    }),
  );
}

export function measurementChanges(range: Range, measurements: IMeasurement[]) {
  const rows = measurements.filter(inRange(range)).sort((a, b) => a.date.localeCompare(b.date));
  const changes = [];
  for (const field of ['waist', 'chest', 'arm', 'shoulders'] as const) {
    const readings = rows.filter((row) => Number.isFinite(row[field]));
    const first = readings[0];
    const last = readings.at(-1);
    if (!first || !last) continue;
    changes.push({
      field,
      samples: readings.length,
      first: { date: first.date, cm: first[field]! },
      last: { date: last.date, cm: last[field]! },
    });
  }
  return changes;
}
