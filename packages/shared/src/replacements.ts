import { hybridAlternative } from './hybrid.js';
import { gymAlternatives } from './gym.js';
import type { IPlanDay, ISession, ReplacementState } from './types.js';

type Plan = Pick<ISession, 'prescription' | 'replacements'>;
type Workout = Plan &
  Pick<ISession, 'planDayKey' | 'status' | 'exercises' | 'skipReason'> & {
    deletedAt?: unknown;
    finishedAt?: unknown;
  };

export function performedPlan(session?: Plan | null) {
  const day = session?.prescription;
  if (!day || !session?.replacements) return day;
  const items = [...day.items];
  for (const { index, item } of session.replacements.changes) {
    const original = day.items[index];
    if (original) items[index] = item ?? original;
  }
  return { ...day, items };
}

// Include the branch identity: two offline devices can produce revision 1.
export function mappingKey(session?: Plan | null) {
  const state = session?.replacements;
  return state ? `${state.revision}:${state.changes.at(-1)!.id}` : undefined;
}

export function alternativesFor(day: IPlanDay, index: number) {
  if (day.program === 'gym') return gymAlternatives(day, index);
  const other = hybridAlternative(day, index);
  return other ? [other] : [];
}

export function replacementChoice(
  session: Workout,
  index: number,
  locked: string[],
  requested?: string,
) {
  const day = session.prescription;
  if (
    !day ||
    day.key !== session.planDayKey ||
    session.status !== 'in_progress' ||
    session.finishedAt ||
    session.deletedAt ||
    session.skipReason === 'injury_pain'
  )
    return;
  const original = day.items[index];
  const options = alternativesFor(day, index);
  if (!original || !options.length) return;
  const slugs = new Set(day.items.map((i) => i.exercise));
  if (slugs.size !== day.items.length || options.some((i) => slugs.has(i.exercise))) return;
  const pair = [original.exercise, ...options.map((i) => i.exercise)];
  if (
    locked.some((s) => pair.includes(s)) ||
    session.exercises?.some((e) => pair.includes(e.exercise))
  )
    return;
  const current = performedPlan(session)!.items[index]!;
  const undo = current.exercise !== original.exercise;
  const targets = undo ? [original] : options;
  const target =
    requested === undefined ? targets[0] : targets.find((t) => t.exercise === requested);
  if (target) return { original, current, target, targets, undo };
}

export function changeReplacement(
  session: Workout,
  locked: string[],
  id: string,
  request: { index: number; original: string; target: string; mapping?: string },
): ReplacementState | undefined {
  const choice = replacementChoice(session, request.index, locked, request.target);
  if (
    !choice ||
    request.mapping !== mappingKey(session) ||
    request.original !== choice.original.exercise ||
    request.target !== choice.target.exercise
  )
    return;
  const changes = session.replacements?.changes ?? [];
  if (changes.some((change) => change.id === id) || changes.length >= 256) return;
  return {
    revision: changes.length + 1,
    changes: [
      ...changes,
      {
        id,
        index: request.index,
        original: request.original,
        item: choice.undo ? null : choice.target,
      },
    ],
  };
}
