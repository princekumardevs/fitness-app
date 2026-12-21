import { useQuery } from '@tanstack/react-query';
import { api, type ActivityRange, type ActivityPage, type ActivitySession } from '../api/client.ts';
import { db } from './index.ts';
import { applySetEdit, readWithEdits } from './syncCache.ts';

export type Activity = Omit<ActivityPage, 'nextCursor'> & { complete: boolean };

async function pages(range: ActivityRange, signal?: AbortSignal): Promise<Activity> {
  if (navigator.onLine) {
    try {
      const first = await api.getActivity(range, undefined, signal);
      const sessions = [...first.sessions];
      let cursor = first.nextCursor;
      while (cursor) {
        const next = await api.getActivity(range, cursor, signal);
        if (next.nextCursor && next.nextCursor >= cursor) throw Error('Invalid activity cursor');
        sessions.push(...next.sessions);
        cursor = next.nextCursor;
      }
      return { sessions, muscles: first.muscles, targets: first.targets, complete: true };
    } catch (error) {
      // Never substitute cached personal data for a server rejection.
      if (!(error instanceof TypeError) || signal?.aborted) throw error;
    }
  }
  return { sessions: [], complete: false };
}

export function fetchActivity(range: ActivityRange, signal?: AbortSignal) {
  return readWithEdits(
    () => pages(range, signal),
    async (data, edits) => {
      const sessions = new Map<string, ActivitySession>();
      const inRange = (date: string) => (!range.from || date >= range.from) && date <= range.to;
      const add = (s: ActivitySession) => {
        const id = s._id ?? s.clientId;
        if (id) sessions.set(id, { ...s, _id: id, sets: [...s.sets] });
      };
      for (const session of data.sessions) add(session);
      if (!data.complete) {
        const local = await db.cachedSessions
          .where('date')
          .between(range.from ?? '', range.to, true, true)
          .toArray();
        for (const row of local) {
          if (row.sets || row.status === 'skipped') add({ ...row, sets: row.sets ?? [] });
        }
      }
      for (const edit of edits) {
        if (edit.entity === 'daily') continue;
        const id = edit.entity === 'set' ? edit.payload.sessionId : edit.clientId;
        if (typeof id !== 'string') continue;
        const matches = [...sessions.values()].filter((s) => s.clientId === id);
        let session = sessions.get(id) ?? (matches.length === 1 ? matches[0] : undefined);
        if (!session && edit.entity === 'session' && edit.action === 'upsert') {
          // A move into the selected range or a pending restore can be absent from the GET.
          const cached = await db.cachedSessions.get(id);
          if (cached && inRange(cached.date) && !matches.length) {
            add({ ...cached, sets: cached.sets ?? [] });
            session = sessions.get(cached._id ?? id);
            if (!cached.sets && !edit.isNew) data.complete = false;
          } else if (
            matches.length ||
            (typeof edit.payload.date === 'string' && inRange(edit.payload.date)) ||
            edit.payload.deletedAt === null
          ) {
            data.complete = false;
          }
        }
        if (!session) continue;
        if (edit.entity === 'replacement') {
          const cached = await db.cachedSessions.get(id);
          if (cached?.replacements?.changes.some((change) => change.id === edit.opId))
            session.replacements = cached.replacements;
        } else if (edit.entity === 'session') {
          if (edit.action === 'delete') session.deletedAt = edit.updatedAt;
          else Object.assign(session, edit.payload);
        } else applySetEdit(session, edit);
      }
      return {
        ...data,
        sessions: [...sessions.values()].filter((s) => !s.deletedAt && inRange(s.date)),
      };
    },
  );
}

export function useActivity(range: ActivityRange) {
  return useQuery({
    queryKey: ['insights', 'activity', range],
    queryFn: ({ signal }) => fetchActivity(range, signal),
    networkMode: 'always',
    refetchOnReconnect: true,
    staleTime: 0,
    retry: false,
  });
}
