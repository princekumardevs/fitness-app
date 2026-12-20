import type { QueryClient } from '@tanstack/react-query';
import type { IDailyLog, ISetLog } from '@fitness-app/shared';
import type { SessionDetailResponse } from '../api/client.js';
import { applyDailyEdit, applySetEdit } from './syncCache.js';
import { submitOperations, subscribeToSyncResults, type Mutation } from './syncManager.js';

let lastWrite = 0;

// Capture intent once, before any await. In particular, a restore must be
// strictly newer than a delete even when both clicks share a millisecond.
export function operation(
  entity: Mutation['entity'],
  clientId: string,
  payload: Mutation['payload'],
  action: Mutation['action'] = 'upsert',
): Mutation {
  lastWrite = Math.max(Date.now(), lastWrite + 1);
  return {
    entity,
    clientId,
    payload,
    action,
    updatedAt: new Date(lastWrite).toISOString(),
    opId: `${entity}-${clientId}-${lastWrite}`,
  };
}

export function recordId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function newSet(sessionId: string, data: Partial<ISetLog>) {
  const clientId = recordId('client');
  return {
    ...operation('set', clientId, {
      loadUnit: 'perHand',
      isWarmup: false,
      ...data,
      sessionId,
      clientId,
    }),
    isNew: true,
  };
}

// Publish only committed local patches. There is no previous-session
// snapshot to roll back on a late failure, or to clobber unrelated edits.
export function write(
  qc: QueryClient,
  op: Mutation,
  children: Mutation[] = [],
  onQueued?: () => void,
) {
  return submitOperations([op, ...children], () => {
    const { payload, clientId, updatedAt } = op;
    if (op.entity === 'daily') {
      const key = ['daily', payload.date];
      void qc.cancelQueries({ queryKey: key }, { revert: false });
      qc.setQueryData<IDailyLog[]>(key, (old) => [
        {
          ...children.reduce<IDailyLog>(
            (log, child) => applyDailyEdit(log, child.payload, String(payload.date)),
            applyDailyEdit(old?.[0], payload, String(payload.date)),
          ),
          updatedAt,
        },
      ]);
      return onQueued?.();
    }
    if (op.entity === 'session' && op.payload.finishedAt) {
      void qc.cancelQueries({ queryKey: ['sessions'] }, { revert: false });
      qc.setQueriesData<import('@fitness-app/shared').ISession[]>(
        { queryKey: ['sessions'] },
        (rows) => rows?.map((s) => (s._id === clientId ? { ...s, ...op.payload, updatedAt } : s)),
      );
    }
    if (op.isNew && op.entity === 'session') return onQueued?.();
    const key = ['session', op.entity === 'session' ? clientId : payload.sessionId];
    void qc.cancelQueries({ queryKey: key }, { revert: false });
    qc.setQueryData<SessionDetailResponse | null>(key, (old) => {
      if (!old) return old;
      if (op.entity === 'session')
        return op.action === 'delete' ? old : { ...old, ...payload, updatedAt };
      const session = { ...old, sets: [...old.sets] };
      applySetEdit(session, op);
      return session;
    });
    // The logger can now read the committed row, even while replay is pending.
    onQueued?.();
  });
}

// Refresh after committed acknowledgements, including reconnects. In-flight
// GETs and subsequent reads also merge the current durable queue in syncCache.
export function refreshAfterSync(qc: QueryClient) {
  return subscribeToSyncResults((results) => {
    const sessions = new Set<string>();
    const days = new Set<string>();
    let history = false;
    for (const { item } of results) {
      if (item.entity === 'daily') {
        days.add(String(item.payload.date ?? item.clientId.replace(/^daily-/, '')));
      } else {
        history = true;
        const id = item.entity === 'session' ? item.clientId : item.payload.sessionId;
        if (typeof id === 'string') sessions.add(id);
      }
    }
    for (const date of days) void qc.invalidateQueries({ queryKey: ['daily', date] });
    for (const id of sessions) void qc.invalidateQueries({ queryKey: ['session', id] });
    if (history) {
      void qc.invalidateQueries({ queryKey: ['history'] });
      void qc.invalidateQueries({ queryKey: ['recycle-bin'] });
      void qc.invalidateQueries({ queryKey: ['sessions'] });
    }
    void qc.invalidateQueries({ queryKey: ['insights'] });
  });
}
