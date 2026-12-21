import type { ISession, IDailyLog, ISetLog } from '@fitness-app/shared';
import { changeReplacement, mappingKey } from '@fitness-app/shared';
import { apiClient, type SessionDetailResponse } from '../api/client.js';
import { db, type SyncQueueItem } from './index.js';

// A GET can start before an edit and finish after its acknowledgement.
// Keep applied patches only for the lifetime of reads that could miss them.
const activeReads = new Set<SyncQueueItem[]>();

export function localChoice(
  session: ISession & { sets?: ISetLog[] },
  edit: Pick<SyncQueueItem, 'opId' | 'payload'>,
  pending: string[] = [],
) {
  const { index, original, target, mapping } = edit.payload;
  if (
    !session.replacementAccess?.enabled ||
    !session.sets ||
    typeof index !== 'number' ||
    typeof original !== 'string' ||
    typeof target !== 'string' ||
    (mapping !== undefined && typeof mapping !== 'string')
  )
    return;
  const locked = [
    ...session.replacementAccess.locked,
    ...session.sets.map((s) => s.exercise),
    ...pending,
  ];
  return changeReplacement(session, locked, edit.opId, { index, original, target, mapping });
}

function mergeChoice(session: ISession, cached: ISession | undefined, edit: SyncQueueItem) {
  if (session.replacements?.changes.some((c) => c.id === edit.opId)) return;
  // The queue and cached snapshot commit together. An in-flight GET may
  // predate an entire sequence of offline replacements and reversals.
  if (cached?.replacements?.changes.some((c) => c.id === edit.opId))
    session.replacements = cached.replacements;
}

export function recordAppliedEdit(item: SyncQueueItem) {
  for (const edits of activeReads) edits.push(item);
}

export async function readWithEdits<T, R>(
  read: () => Promise<T>,
  reconcile: (data: T, edits: SyncQueueItem[]) => Promise<R>,
) {
  const applied: SyncQueueItem[] = [];
  activeReads.add(applied);
  try {
    const data = await read();
    return await db.transaction(
      'rw',
      db.syncQueue,
      db.cachedSessions,
      db.cachedDailyLogs,
      async () => {
        const rows = await db.syncQueue.toArray();
        const blocked = new Set(
          rows
            .filter((row) => row.entity === 'replacement' && row.status === 'failed')
            .map((row) => row.clientId),
        );
        const pending = rows.filter(
          (item) =>
            item.status !== 'failed' &&
            !(
              (item.entity === 'replacement' || item.payload.mapping) &&
              blocked.has(String(item.entity === 'set' ? item.payload.sessionId : item.clientId))
            ),
        );
        return reconcile(data, [...applied, ...pending]);
      },
    );
  } finally {
    activeReads.delete(applied);
  }
}

// Use the same calorie binding for optimistic state, offline cache and in-flight GETs.
export function applyDailyEdit(
  log: IDailyLog | undefined,
  payload: SyncQueueItem['payload'],
  date: string,
): IDailyLog {
  if (
    'caloriesComplete' in payload &&
    (log?.calorieRevision !== payload.calorieRevision ||
      log?.calories !== payload.confirmedCalories)
  )
    return log ?? { date };
  const next = { ...log, ...payload, date } as IDailyLog;
  if ('calories' in payload || next.calories !== next.confirmedCalories || next.calories == null) {
    delete next.caloriesComplete;
    delete next.confirmedCalories;
  }
  return next;
}

export function fetchDailyLog(date: string) {
  return readWithEdits(
    () => apiClient.getDailyLogs(date, date),
    async (logs, edits) => {
      let log = logs[0];
      for (const edit of edits) {
        if (
          edit.entity !== 'daily' ||
          (edit.payload.date ?? edit.clientId.replace(/^daily-/, '')) !== date
        )
          continue;
        log = edit.action === 'delete' ? undefined : applyDailyEdit(log, edit.payload, date);
      }
      if (!log) return [];
      await db.cachedDailyLogs.put({ ...log, updatedAt: new Date().toISOString() });
      return [log];
    },
  );
}

export function applySetEdit(
  session: Pick<
    SessionDetailResponse,
    'sets' | '_id' | 'clientId' | 'replacementAccess' | 'replacements'
  >,
  edit: Omit<SyncQueueItem, 'createdAt'>,
) {
  const index = session.sets.findIndex(
    (set) => set.clientId === edit.clientId || set._id === edit.clientId,
  );
  const set = session.sets[index];
  if (
    edit.payload.mapping &&
    mappingKey(session) !== edit.payload.mapping &&
    !session.replacements?.changes.some((c, i) => `${i + 1}:${c.id}` === edit.payload.mapping)
  )
    return;
  const slug = set?.exercise ?? edit.payload.exercise;
  if (
    session.replacementAccess &&
    typeof slug === 'string' &&
    (set || edit.payload.sessionId === session._id) &&
    !session.replacementAccess.locked.includes(slug)
  )
    session.replacementAccess = {
      ...session.replacementAccess,
      locked: [...session.replacementAccess.locked, slug],
    };
  if (edit.action === 'delete') {
    if (set) session.sets.splice(index, 1);
  } else if (set) {
    session.sets[index] = {
      ...set,
      ...edit.payload,
      sessionId: set.sessionId,
      updatedAt: edit.updatedAt,
    };
  } else if (
    session._id &&
    edit.payload.exercise &&
    (edit.payload.sessionId === session._id ||
      (session.clientId && edit.payload.sessionId === session.clientId))
  ) {
    session.sets.push({
      loadUnit: 'perHand',
      isWarmup: false,
      ...edit.payload,
      sessionId: session._id,
      clientId: edit.clientId,
      updatedAt: edit.updatedAt,
    } as ISetLog);
  }
}

// Today also needs ongoing sessions from older dates. A preview only needs its range.
export function fetchWorkoutList(date: string, through?: string) {
  return readWithEdits(
    async (): Promise<ISession[]> => {
      if (navigator.onLine) {
        try {
          return await apiClient.getSessions(date, through ?? date, !through);
        } catch (error) {
          if (!through || !(error instanceof TypeError)) throw error;
        }
      }
      if (through) {
        return db.cachedSessions.where('date').between(date, through, true, true).toArray();
      }
      return (await db.cachedSessions.toArray()).filter(
        (s) => (s.date === date || (s.status === 'in_progress' && !s.finishedAt)) && s._id,
      );
    },
    async (rows, edits) => {
      const choices = new Map<string, ISession>();
      for (const edit of edits)
        if (edit.entity === 'replacement') {
          const cached = await db.cachedSessions.get(edit.clientId);
          if (cached) choices.set(edit.clientId, cached);
        }
      return rows
        .map((row) => {
          const result = { ...row };
          for (const edit of edits)
            if (edit.entity === 'replacement' && edit.clientId === row._id) {
              mergeChoice(result, choices.get(edit.clientId), edit);
            } else if (
              edit.entity === 'session' &&
              (edit.clientId === row._id || edit.clientId === row.clientId)
            ) {
              if (edit.action === 'delete') result.deletedAt = edit.updatedAt;
              else Object.assign(result, edit.payload);
            }
          return result;
        })
        .filter((row) => !row.deletedAt);
    },
  );
}

export function fetchSession(id: string) {
  return readWithEdits(
    async () => {
      if (navigator.onLine) {
        try {
          return await apiClient.getSession(id);
        } catch (error) {
          // Never substitute stale data for an explicit server rejection.
          if (!(error instanceof TypeError)) throw error;
        }
      }
      const cached = await db.cachedSessions.get(id);
      if (!cached?.sets) throw new Error('No cached session');
      return cached as SessionDetailResponse;
    },
    async (data, edits) => {
      const session = { ...data, sets: [...data.sets] };
      let deleted = Boolean(data.deletedAt);
      for (const edit of edits) {
        if (edit.entity === 'replacement' && edit.clientId === id) {
          mergeChoice(session, await db.cachedSessions.get(id), edit);
        } else if (
          edit.entity === 'session' &&
          (edit.clientId === id || edit.clientId === data.clientId)
        ) {
          deleted = edit.action === 'delete';
          if (!deleted) Object.assign(session, edit.payload, { updatedAt: edit.updatedAt });
        } else if (edit.entity === 'set') {
          applySetEdit(session, edit);
        }
      }
      if (deleted) return null;
      await db.cachedSessions.put({
        ...session,
        id,
        clientId: id,
        updatedAt: new Date().toISOString(),
      });
      return session;
    },
  );
}
