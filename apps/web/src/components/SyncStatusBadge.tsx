import React, { useEffect, useState, useCallback } from 'react';
import {
  getPendingSyncCount,
  getFailedSyncOperations,
  retryFailedOperation,
  dismissFailedOperation,
  reviewReplacement,
  discardReplacement,
  isSyncFlushing,
  subscribeToSyncStatus,
  flushSyncQueue,
  getLastSuccessfulSyncAt,
} from '../db/syncManager.js';
import type { SyncQueueItem } from '../db/index.js';
import { exerciseName } from '@fitness-app/shared';

function ReviewChoice({ op }: { op: SyncQueueItem }) {
  const [rows, setRows] = useState<SyncQueueItem[]>();
  const [error, setError] = useState(false);
  return (
    <div className="grid gap-2">
      <p>
        {exerciseName(String(op.payload.original))} → {exerciseName(String(op.payload.target))}.
        Dependent work is held on this device.
      </p>
      {!rows ? (
        <button
          className="min-h-11 underline"
          onClick={() =>
            void reviewReplacement(op)
              .then(setRows)
              .catch(() => setError(true))
          }
        >
          Review held work
        </button>
      ) : (
        <>
          <p>
            Copy any values you want to keep. Discarding removes these queued changes permanently.
            It leaves server records alone.
          </p>
          {rows.map((row) => (
            <p key={row.id} className="break-words">
              {row.entity === 'replacement'
                ? exerciseName(String(row.payload.target))
                : row.entity === 'session'
                  ? 'Finish workout'
                  : `${row.payload.isWarmup ? 'Warm-up' : 'Set'} ${row.payload.setIndex ?? ''} · ${row.payload.exercise ?? row.action} · ${row.payload.load ?? '—'} kg ${row.payload.loadUnit ?? ''} × ${row.payload.reps ?? '—'} · RIR ${row.payload.rir ?? '—'}`}
            </p>
          ))}
          <button
            className="min-h-11 text-danger underline"
            disabled={!navigator.onLine}
            onClick={async () => {
              if (!(await discardReplacement(rows).catch(() => false))) {
                setRows(undefined);
                setError(true);
              }
            }}
          >
            Discard listed changes and reload from server
          </button>
          <button className="min-h-11" onClick={() => setRows(undefined)}>
            Keep held work
          </button>
        </>
      )}
      {error && <p role="alert">Couldn’t apply that action. Review the latest changes.</p>}
    </div>
  );
}

interface SyncState {
  isOnline: boolean;
  pendingCount: number;
  failedOps: SyncQueueItem[];
  isSyncing: boolean;
}

export const SyncStatusBadge: React.FC = () => {
  const [state, setState] = useState<SyncState>({
    isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
    pendingCount: 0,
    failedOps: [],
    isSyncing: false,
  });
  const [checked, setChecked] = useState(false);
  const [showFailed, setShowFailed] = useState(false);
  const [lastSync, setLastSync] = useState<string | null>(() => getLastSuccessfulSyncAt());

  const refresh = useCallback(async () => {
    const [pending, failedOps] = await Promise.all([
      getPendingSyncCount(),
      getFailedSyncOperations(),
    ]);
    setState({
      isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
      pendingCount: pending,
      failedOps,
      isSyncing: isSyncFlushing(),
    });
    setLastSync(getLastSuccessfulSyncAt());
    setChecked(true);
  }, []);

  useEffect(() => {
    void refresh();

    const unsubscribe = subscribeToSyncStatus(() => {
      void refresh();
    });

    const handleOnline = () => void refresh();
    const handleOffline = () => void refresh();

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      unsubscribe();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [refresh]);

  const handleSyncNow = async () => {
    await flushSyncQueue();
    await refresh();
  };

  const renderStatus = () => {
    if (!state.isOnline) {
      return (
        <div className="flex items-center gap-1.5 text-xs font-mono" aria-live="polite">
          <span
            className="inline-block h-2 w-2 rounded-full border border-muted"
            aria-hidden="true"
          />
          <span className="text-muted font-medium">Offline</span>
          {state.pendingCount > 0 && (
            <span className="rounded-full bg-surface-raised border border-border px-1.5 py-0.5 text-muted font-semibold tabular-nums">
              {state.pendingCount}
            </span>
          )}
        </div>
      );
    }

    if (state.isSyncing) {
      return (
        <div className="flex items-center gap-1.5 text-xs font-mono" aria-live="polite">
          <span
            className="inline-block h-2 w-2 rounded-full bg-primary animate-pulse"
            aria-hidden="true"
          />
          <span className="text-muted font-medium">Syncing…</span>
        </div>
      );
    }

    if (state.pendingCount > 0) {
      return (
        <div className="flex items-center gap-1.5 text-xs font-mono" aria-live="polite">
          <span
            className="inline-block h-2 w-2 rounded-full border border-muted"
            aria-hidden="true"
          />
          <button
            type="button"
            onClick={() => void handleSyncNow()}
            className="text-muted hover:text-primary font-medium underline-offset-2 hover:underline focus:outline-none"
            aria-label={`Sync ${state.pendingCount} pending changes`}
          >
            {state.pendingCount} pending
          </button>
        </div>
      );
    }

    const syncedLabel = lastSync ? (
      <>
        <span>Synced</span>{' '}
        <time dateTime={lastSync}>
          {new Date(lastSync).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
        </time>
      </>
    ) : (
      'Synced'
    );
    return (
      <div className="flex items-center gap-1.5 text-xs font-mono" aria-live="polite">
        <span className="inline-block h-2 w-2 rounded-full bg-muted" aria-hidden="true" />
        <span className="text-muted font-medium">
          {!checked ? 'Checking...' : state.failedOps.length ? 'Needs retry' : syncedLabel}
        </span>
      </div>
    );
  };

  return (
    <div className="relative flex items-center gap-2">
      {renderStatus()}
      {state.failedOps.length > 0 && (
        <button
          type="button"
          onClick={() => setShowFailed((prev) => !prev)}
          className="text-xs font-mono font-semibold text-danger underline underline-offset-2"
          aria-label={`${state.failedOps.length} failed sync operations`}
        >
          {state.failedOps.length} failed
        </button>
      )}
      {showFailed && state.failedOps.length > 0 && (
        <div
          role="region"
          aria-label="Failed sync operations"
          className="fixed inset-x-3 top-16 sm:absolute sm:left-auto sm:right-0 sm:top-full mt-2 sm:w-72 max-h-[70vh] overflow-auto rounded-md border border-border bg-surface p-3 shadow-lg z-50 flex flex-col gap-2"
        >
          <div className="text-xs font-mono font-semibold text-primary">Failed Sync Operations</div>
          {state.failedOps.map((op) => (
            <div
              key={op.id ?? op.opId}
              className="flex flex-col gap-1 border-t border-border pt-2 text-xs font-mono"
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-primary">
                  {op.entity} {op.action}
                </span>
                <div className="flex items-center gap-2">
                  {op.id !== undefined && (
                    <>
                      <button
                        type="button"
                        onClick={() => void retryFailedOperation(op.id!)}
                        className="text-primary underline"
                      >
                        Retry
                      </button>
                      {op.entity !== 'replacement' && (
                        <button
                          type="button"
                          onClick={() => void dismissFailedOperation(op.id!)}
                          className="text-muted underline"
                        >
                          Dismiss
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
              {op.lastError && <span className="text-danger">{op.lastError}</span>}
              {op.entity === 'replacement' && <ReviewChoice op={op} />}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
