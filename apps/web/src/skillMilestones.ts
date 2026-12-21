import { isRecordEligible, recordKey, timed } from '@fitness-app/shared';
import { finished } from './activity.ts';
import type { ActivitySession } from './api/client.ts';

const goals: Record<string, number> = {
  'wall-handstand': 30,
  'l-sit': 15,
  'assisted-pistol-squat': 5,
  'explosive-high-pull-up': 3,
};
const drill = 'feet-assisted-muscle-up-transition';

export function skillMilestones(sessions: ActivitySession[], slug: string) {
  const hold = timed(slug);
  const pistol = slug === 'assisted-pistol-squat';
  const variations = new Map<
    string,
    {
      label: string;
      unit: string;
      comparable: boolean;
      goal?: number;
      attempts: { date: string; value: number; session: ActivitySession }[];
    }
  >();
  const sorted = sessions
    .filter(finished)
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        (a.startedAt ?? a.finishedAt ?? '').localeCompare(b.startedAt ?? b.finishedAt ?? ''),
    );
  const practice = new Set<ActivitySession>();
  let total = 0;
  for (const session of sorted) {
    const side = session.prescription?.items?.find((item) => item.exercise === slug)?.perSide;
    const perSide = pistol ? side : !!side;
    const rows = session.sets
      .filter((set) => isRecordEligible(slug, set))
      .sort((a, b) => a.setIndex - b.setIndex);
    for (const set of rows) {
      const assistance = set.assistance?.trim();
      const load = set.load ?? 0;
      const key = JSON.stringify([recordKey(slug, set), load, perSide]);
      const value = (hold ? set.seconds : set.reps)!;
      const comparable =
        (!pistol || (!!assistance && perSide != null)) && (!load || !!set.loadUnit);
      const label = [
        assistance || (pistol ? 'Assistance unknown' : ''),
        load
          ? `+${load} kg ${set.loadUnit === 'perHand' ? 'per hand' : set.loadUnit || '(unit unknown)'}`
          : '',
      ]
        .filter(Boolean)
        .join(' · ');
      if (!variations.has(key))
        variations.set(key, {
          label,
          unit: hold
            ? 's'
            : perSide
              ? 'reps per side'
              : pistol
                ? perSide === false
                  ? 'combined reps'
                  : 'reps (side unknown)'
                : 'reps',
          comparable,
          goal: comparable && (!pistol || perSide) && !load ? goals[slug] : undefined,
          attempts: [],
        });
      variations.get(key)!.attempts.push({ date: session.date, value, session });
      total += value;
      practice.add(session);
    }
  }
  const groups = Array.from(variations.values(), ({ attempts, ...group }) => {
    const bests = new Map<ActivitySession, number>();
    for (const { session, value } of attempts)
      bests.set(session, Math.max(bests.get(session) ?? 0, value));
    const best = group.comparable ? Math.max(...bests.values()) : undefined;
    return {
      ...group,
      first: attempts[0]!,
      latest: attempts.at(-1)!,
      best,
      bestDate: attempts.find((attempt) => attempt.value === best)?.date,
      sessions: bests.size,
      recent: group.comparable ? [...bests.values()].slice(-3) : [],
    };
  });
  return { groups, total, sessions: practice.size, practiceGoal: slug === drill ? 3 : undefined };
}
