import { bodyweight, isSkill, timed } from './hybrid.js';
import { isValidWorkingSet } from './types.js';
import type { LiftSet } from './prs.js';

export interface LivePRSet extends LiftSet {
  clientId?: string;
  exercise?: string;
  assistance?: string;
}

export interface LivePRSession {
  sessionId: string;
  date: string;
  sets: LivePRSet[];
}

export type LivePRSource = 'complete' | 'last' | 'session';

export interface LivePRResult {
  kind: 'first' | 'weight' | 'reps' | 'duration' | 'last';
  value: number;
  previous?: number;
  source: LivePRSource;
  message: string;
}

function amount(slug: string, set: LivePRSet) {
  return (timed(slug) ? set.seconds : set.reps) ?? 0;
}

export function isRecordEligible(slug: string, set: LivePRSet) {
  const reps = amount(slug, set);
  const load = set.load ?? 0;
  return (
    (!set.exercise || set.exercise === slug) &&
    Number.isFinite(reps) &&
    Number.isFinite(load) &&
    load >= 0 &&
    (bodyweight(slug) || load > 0) &&
    isValidWorkingSet({ ...set, exercise: undefined, reps })
  );
}

// Saved history includes legacy unrated work. A live strength row may still be a prefill.
export function confirmedRecordSet(slug: string, set: LivePRSet) {
  return isRecordEligible(slug, set) && (isSkill(slug) || set.rir != null);
}

export function recordKey(slug: string, set: LivePRSet) {
  return [slug, set.loadUnit ?? '', set.assistance?.trim() ?? ''].join(':');
}

// Server IDs, timestamps and a default 'done' status can change during replay.
export function livePRSignature(set: LivePRSet) {
  return JSON.stringify([
    set.exercise,
    set.load ?? 0,
    set.loadUnit,
    set.assistance?.trim() ?? '',
    set.reps,
    set.seconds,
    set.rir,
  ]);
}

// Progress compares repetitions at each workout's top load. Holds and
// bodyweight movements instead compare the exact variation and added weight.
export function topRecordSets<T extends LivePRSet>(slug: string, rows: T[]) {
  if (bodyweight(slug)) return rows;
  const top = rows.reduce((max, row) => Math.max(max, row.load ?? 0), 0);
  return rows.filter((row) => row.load === top);
}

export function workoutTopSets<T extends LivePRSet & { exercise: string }>(rows: T[]) {
  const groups = new Map<string, T[]>();
  for (const set of rows) {
    const key = recordKey(set.exercise, set);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(set);
  }
  return new Set([...groups.values()].flatMap((group) => topRecordSets(group[0]!.exercise, group)));
}

export function evaluateLivePR({
  set,
  priorSessions = [],
  sessionSets = [],
  source = 'complete',
}: {
  set: LivePRSet;
  priorSessions?: LivePRSession[];
  /** Confirmed order, up to and optionally including the candidate. */
  sessionSets?: LivePRSet[];
  source?: LivePRSource;
}): LivePRResult | null {
  const slug = set.exercise;
  if (!slug || !confirmedRecordSet(slug, set)) return null;
  const key = recordKey(slug, set);
  const matches = (row: LivePRSet) => recordKey(row.exercise ?? slug, row) === key;
  const prior = priorSessions.flatMap(({ sets }) =>
    topRecordSets(
      slug,
      sets.filter((row) => matches(row) && isRecordEligible(slug, row)),
    ),
  );
  const index = sessionSets.findIndex(
    (row) => row === set || (set.clientId != null && row.clientId === set.clientId),
  );
  const earlier = sessionSets
    .slice(0, index < 0 ? sessionSets.length : index)
    .filter((row) => matches(row) && confirmedRecordSet(slug, row));
  const load = set.load ?? 0;
  const loaded = !bodyweight(slug);
  const maxLoad = (rows: LivePRSet[]) => rows.reduce((max, row) => Math.max(max, row.load ?? 0), 0);
  if (loaded && load < maxLoad(earlier)) return null;
  const heaviest = Math.max(maxLoad(prior), maxLoad(earlier));
  const weight = loaded && heaviest > 0 && load > heaviest;
  const sameLoad = (row: LivePRSet) => (row.load ?? 0) === load;
  const comparable = weight ? prior : prior.filter(sameLoad);
  const peers = [...comparable, ...earlier.filter(sameLoad)];
  const previous = weight
    ? heaviest
    : peers.reduce((max, row) => Math.max(max, amount(slug, row)), 0);
  const value = weight ? load : amount(slug, set);
  if (!previous) {
    // A baseline is deliberately silent, including in the finish recap.
    if (
      source !== 'complete' ||
      priorSessions.some((s) =>
        s.sets.some((row) => isRecordEligible(row.exercise ?? slug, row)),
      ) ||
      earlier.length
    )
      return null;
    return { kind: 'first', source, value, message: '' };
  }
  if (value <= previous) return null;
  const scope = comparable.length ? source : 'session';
  const hold = timed(slug);
  const unit =
    slug === 'weighted-pull-up' ? 'added' : set.loadUnit === 'perHand' ? 'per hand' : 'total';
  const context = load ? `${load} kg ${loaded ? unit : 'added'}` : 'bodyweight';
  const metric = weight ? context : hold ? `${value} s` : `${value} reps`;
  const prefix =
    scope === 'last'
      ? 'Better than last session'
      : scope === 'session'
        ? 'Best this session'
        : weight
          ? 'Heavier load'
          : hold
            ? 'Longest hold'
            : 'Best';
  const variation = set.assistance?.trim();
  const label = `${prefix}${weight || hold ? '' : ` at ${context}`}${variation ? ` (${variation})` : ''}`;
  return {
    kind: scope === 'last' ? 'last' : weight ? 'weight' : hold ? 'duration' : 'reps',
    source: scope,
    previous,
    value,
    message: `${label}: ${metric} · previous best ${previous}${weight ? ' kg' : hold ? ' s' : ''}`,
  };
}
