import {
  bodyweight,
  confirmedRecordSet,
  evaluateLivePR,
  exerciseName,
  livePRSignature,
  workoutTopSets,
  type ExercisePRs,
  type IPlanDay,
  type ISetLog,
  type LivePRSession,
  type LivePRSource,
} from '@fitness-app/shared';
import { useQueries, useQueryClient } from '@tanstack/react-query';
import { liveQuery } from 'dexie';
import { useEffect, useMemo, useState } from 'react';
import { api, type SessionDetailResponse } from './api/client.ts';
import { db } from './db/index.ts';

type Baseline = { source: LivePRSource; priorSessions: LivePRSession[] };
const sessionOnly: Baseline = { source: 'session', priorSessions: [] };

export function recordBaseline(
  session: SessionDetailResponse,
  slug: string,
  insights: ExercisePRs,
): Baseline {
  if (insights.exerciseSlug !== slug) return sessionOnly;
  const history = insights.history.filter((point) => point.sessionId !== session._id);
  // The projection doesn't include start times. Same-date ordering is ambiguous.
  if (history.some((point) => point.date === session.date)) return sessionOnly;
  const prior = history.filter((point) => point.date < session.date);
  if (prior.some((point) => !point.sets?.length)) return sessionOnly;
  if (bodyweight(slug)) {
    // Lift insights omit assistance. Match the detailed rows to the most
    // recent completed session before comparing a hold or bodyweight variation.
    const last = prior.at(-1);
    const info = session.lastSetsByExercise?.[slug];
    if (
      !last ||
      !info ||
      info.sessionDate !== last.date ||
      !info.sets.every((row) => row.sessionId === last.sessionId)
    )
      return sessionOnly;
    return {
      source: prior.length === 1 ? 'complete' : 'last',
      priorSessions: [{ sessionId: last.sessionId, date: last.date, sets: info.sets }],
    };
  }
  return {
    source: 'complete',
    priorSessions: prior.map(({ sessionId, date, sets }) => ({ sessionId, date, sets: sets! })),
  };
}

async function loadBaseline(
  session: SessionDetailResponse,
  slug: string,
): Promise<ExercisePRs | Baseline> {
  if (navigator.onLine) {
    try {
      return await api.getLiftInsights(slug);
    } catch (error) {
      if (!(error instanceof TypeError)) return sessionOnly;
    }
  }
  // The last-set projection alone can contain unfinished workouts or templates.
  const info = session.lastSetsByExercise?.[slug];
  const id = info?.sets[0]?.sessionId;
  if (!id || session.prescription?.sourceId || id === session._id) return sessionOnly;
  const last = await db.cachedSessions.get(id);
  if (
    !last ||
    last.deletedAt ||
    last.status !== 'completed' ||
    last.date >= session.date ||
    last.date !== info?.sessionDate ||
    !last.sets
  )
    return sessionOnly;
  return { source: 'last', priorSessions: [{ sessionId: id, date: last.date, sets: last.sets }] };
}

export function workoutRecords(
  session: SessionDetailResponse,
  baselines: Map<string, Baseline>,
  confirmations: Map<string, string>,
) {
  const inline = new Map<string, Map<string, string>>();
  const highlights = new Map<string, { message: string; source: LivePRSource }>();
  const skipped = new Set(
    session.exercises?.filter((e) => e.status === 'skipped').map((e) => e.exercise),
  );
  const order = new Map([...confirmations.keys()].map((id, i) => [id, i]));
  const rows = session.sets
    .filter((set) => !skipped.has(set.exercise) && confirmedRecordSet(set.exercise, set))
    .sort(
      (a, b) =>
        (order.get(a.clientId) ?? -1) - (order.get(b.clientId) ?? -1) || a.setIndex - b.setIndex,
    );
  const tops = workoutTopSets(rows);
  const earlier: ISetLog[] = [];
  for (const set of rows) {
    const slug = set.exercise;
    const baseline = baselines.get(slug) ?? sessionOnly;
    const result = evaluateLivePR({ set, ...baseline, sessionSets: earlier });
    earlier.push(set);
    if (!result?.message || !tops.has(set)) continue;
    if (confirmations.get(set.clientId) === livePRSignature(set)) {
      if (!inline.has(slug)) inline.set(slug, new Map());
      inline.get(slug)!.set(set.clientId, result.message);
    }
    const previous = highlights.get(slug);
    if (!previous || previous.source === 'session' || result.source !== 'session')
      highlights.set(slug, {
        message: `${exerciseName(slug)} · ${result.message}`,
        source: result.source,
      });
  }
  return { inline, recap: [...highlights.values()].slice(0, 3).map(({ message }) => message) };
}

export function useWorkoutRecords(session: SessionDetailResponse | null, plan?: IPlanDay) {
  const qc = useQueryClient();
  const id = session?._id;
  const [confirmations, setConfirmations] = useState(new Map<string, string>());
  const [ready, setReady] = useState<string>();
  useEffect(() => {
    setConfirmations(new Map());
    setReady(undefined);
    if (!id) return;
    // A pending correction to a different workout can invalidate server history.
    const subscription = liveQuery(() =>
      db.syncQueue
        .filter(
          (row) =>
            row.entity !== 'daily' &&
            (row.entity === 'set' ? row.payload.sessionId : row.clientId) !== id,
        )
        .count(),
    ).subscribe((count) => setReady(count ? undefined : id));
    return () => subscription.unsubscribe();
  }, [id]);

  const slugs = useMemo(() => [...new Set(plan?.items.map((item) => item.exercise))], [plan]);
  // A separate key keeps ordinary sync invalidations from refetching lifetime history.
  const history = useQueries({
    queries:
      session && id && ready === id
        ? slugs.map((slug) => ({
            queryKey: ['workout-records', id, slug],
            queryFn: () => loadBaseline(session, slug),
            retry: false,
            staleTime: Infinity,
            gcTime: 0,
          }))
        : [],
    combine: (queries) => queries.map((query) => query.data ?? sessionOnly),
  });
  const records = useMemo(
    () =>
      session
        ? workoutRecords(
            session,
            new Map(
              slugs.map((slug, i) => {
                const data = history[i] ?? sessionOnly;
                return [slug, 'history' in data ? recordBaseline(session, slug, data) : data];
              }),
            ),
            confirmations,
          )
        : undefined,
    [session, slugs, history, confirmations],
  );

  function onConfirmed(clientId: string) {
    const current = qc.getQueryData<SessionDetailResponse>(['session', id]);
    const row = current?.sets.find((set) => set.clientId === clientId);
    if (!row) return;
    setConfirmations((old) => {
      const next = new Map(old);
      if (confirmedRecordSet(row.exercise, row)) next.set(clientId, livePRSignature(row));
      else next.delete(clientId);
      return next;
    });
  }
  return { records, onConfirmed, historyReady: !!id && ready === id };
}
