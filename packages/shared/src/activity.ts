import { getTodayDateIST } from './date.js';
import type { ISession, ISetLog } from './types.js';

type SessionTiming = Pick<ISession, 'date' | 'status'> & {
  startedAt?: string | Date;
  finishedAt?: string | Date;
  deletedAt?: string | Date;
};

export function activeSession(s: SessionTiming) {
  return (
    !s.deletedAt &&
    !s.finishedAt &&
    (!s.startedAt || s.date === getTodayDateIST(new Date(s.startedAt))) &&
    (s.status === 'in_progress' || (!s.status && !!s.startedAt))
  );
}

// Callers supply today's non-deleted rows in most-recent-start order.
export function scheduledSession<T extends SessionTiming>(rows: T[]) {
  return (
    rows.find(activeSession) ??
    rows.find((s) => s.status === 'planned') ??
    rows.find((s) => s.status === 'skipped')
  );
}

export function recordedWork(
  row: Pick<ISetLog, 'deletedAt' | 'isWarmup' | 'status' | 'reps' | 'seconds'>,
) {
  return (
    !row.deletedAt &&
    !row.isWarmup &&
    row.status !== 'skipped' &&
    row.status !== 'planned' &&
    ((row.reps ?? 0) > 0 || (row.seconds ?? 0) > 0)
  );
}
