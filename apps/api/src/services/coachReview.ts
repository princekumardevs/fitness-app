import { exerciseName, isSkill, loadLabel, shiftDateIST, timed } from '@fitness-app/shared';
import type { IToolCallRecord } from '../models/Message.js';
import {
  get_exercise_history,
  get_plan,
  get_readiness,
  get_recent_sessions,
  get_volume,
} from './coachTools.js';

// These requests have known data requirements. Compute the answer first, then
// ask for a short interpretation without spending a turn on tool selection.
export async function coachReview(question: string, today: string) {
  const sources: IToolCallRecord[] = [];
  const lines: string[] = [];
  let interpret = false;
  const intent = question
    .toLowerCase()
    .replace(/’/g, "'")
    .replace(/[.?!]+$/, '');
  if (
    /^(today's briefing|what should i train today|what's my workout today|today's workout)$/.test(
      intent,
    )
  ) {
    const [plan, recovery] = await Promise.all([get_plan({ todayOnly: true }), get_readiness()]);
    sources.push(
      { name: 'get_plan', args: { todayOnly: true }, result: plan },
      { name: 'get_readiness', result: recovery },
    );
    const day = plan.days[0];
    lines.push(`${today} · ${day?.name ?? 'Plan unavailable'} (${plan.status ?? 'unknown'})`);
    if (day && plan.status !== 'skipped' && day.kind !== 'rest') {
      for (const item of day.items) {
        lines.push(
          `${item.exerciseName}: ${item.targetSets} × ${item.repMin}–${item.repMax} ${item.unit}${item.perSide ? ' per side' : ''}` +
            (item.targetRir
              ? ` · RIR ${item.targetRir} · ${item.restSec}s rest · ${item.loadConvention}`
              : ''),
        );
      }
      interpret = plan.status !== 'completed';
    }
    const score = recovery.readiness;
    lines.push(
      score
        ? `Readiness: ${score.score}/100 · ${score.rating}. ${score.summary}`
        : 'Readiness: more sleep or fatigue data needed.',
    );
  } else if (
    /^(weekly training review|recovery and volume|review my training week|how was my training this week)$/.test(
      intent,
    )
  ) {
    const [week, prior, recovery] = await Promise.all([
      get_volume({ week: today }),
      get_volume({ week: shiftDateIST(today, -7) }),
      get_readiness(),
    ]);
    for (const result of [week, prior])
      sources.push({ name: 'get_volume', args: { week: result.weekStart }, result });
    sources.push({ name: 'get_readiness', result: recovery });
    lines.push(
      `Week of ${week.weekStart}: ${week.totalHardSets} hard sets so far. Previous week: ${prior.totalHardSets}.`,
    );
    if (week.introduction)
      lines.push(`${week.totalWorkingSets} working sets logged this week. ${week.introduction}`);
    if (prior.introduction)
      lines.push(
        `Previous week: ${prior.totalWorkingSets} working sets logged. ${prior.introduction}`,
      );
    const trained = week.muscles.filter((m) => m.hardSets > 0);
    if (trained.length)
      lines.push(
        trained
          .map((m) => `${m.muscle}: ${m.hardSets}${m.status === 'above' ? ' (above target)' : ''}`)
          .join(' · '),
      );
    if (recovery.readiness)
      lines.push(`Readiness: ${recovery.readiness.rating}. ${recovery.readiness.summary}`);
    lines.push('Includes synced work in progress. This week may be incomplete.');
    interpret = trained.length > 0;
  } else if (
    /^(review my last (workout|session)|how was my last workout|check my lifts for plateaus)$/.test(
      intent,
    )
  ) {
    const args = { limit: 1, completedOnly: true };
    const [session] = (await get_recent_sessions(args)).sessions;
    if (!session)
      return { sources, text: 'No finished workout found in synced history.', interpret };
    // Do not send free-text workout notes on a shortcut.
    const exercises = session.exercises
      .map((group) => ({
        ...group,
        sets: group.sets.filter(
          (s) =>
            !s.isWarmup &&
            s.status !== 'skipped' &&
            s.status !== 'planned' &&
            (timed(group.exerciseSlug) ? (s.seconds ?? 0) : (s.reps ?? 0)) > 0,
        ),
      }))
      .filter((group) => group.sets.length);
    const { date, planDayKey, planName, status } = session;
    sources.push({
      name: 'get_recent_sessions',
      args,
      result: { sessions: [{ date, planDayKey, planName, status, exercises }] },
    });
    lines.push(`${date} · ${planName ?? planDayKey} · Last finished workout`);
    if (intent === 'check my lifts for plateaus') {
      const strength = exercises.filter((group) => !isSkill(group.exerciseSlug));
      const lifts = strength.slice(0, 6);
      if (strength.length > lifts.length) lines.push('Showing the first six strength exercises.');
      if (!lifts.length) lines.push('No strength sets to compare.');
      const details = await Promise.all(
        lifts.map(({ exerciseSlug }) => get_exercise_history({ exerciseSlug })),
      );
      for (const [i, detail] of details.entries()) {
        const exerciseSlug = lifts[i]!.exerciseSlug;
        const stall = 'stallInfo' in detail ? detail.stallInfo : undefined;
        const ready = stall && typeof stall === 'object' && stall.sessionsChecked >= 3;
        sources.push({
          name: 'get_exercise_history',
          args: { exerciseSlug },
          result: { stallInfo: stall ?? 'Unavailable' },
        });
        lines.push(
          `${exerciseName(exerciseSlug)}: ${ready ? (stall.isStalled ? 'Possible plateau' : 'Progressing') + '. ' + stall.reason : 'Need three comparable sessions.'}`,
        );
        if (ready && stall.isStalled) interpret = true;
      }
    } else {
      for (const { exerciseSlug, sets } of exercises) {
        const amounts = sets.map((s) => {
          const load =
            s.load && !timed(exerciseSlug)
              ? `${s.load} ${loadLabel(exerciseSlug, s.loadUnit)} × `
              : '';
          const work = timed(exerciseSlug) ? `${s.seconds}s` : `${s.reps} reps`;
          return `${load}${work}${s.rir != null ? ` @ RIR ${s.rir}` : ''}${s.assistance ? ` (${s.assistance})` : ''}`;
        });
        lines.push(`${exerciseName(exerciseSlug)}: ${amounts.join(', ')}`);
      }
      interpret = exercises.length > 0;
      if (!interpret) lines.push('No completed working sets recorded.');
    }
  } else return null;
  return { sources, text: lines.join('\n'), interpret };
}
