import React, { useEffect, useState, useCallback } from 'react';
import {
  getPendingSyncCount,
  isSyncFlushing,
  subscribeToSyncStatus,
  flushSyncQueue,
} from '../db/syncManager.js';

interface SyncState {
  isOnline: boolean;
  pendingCount: number;
  isSyncing: boolean;
}

export const SyncStatusBadge: React.FC = () => {
  const [state, setState] = useState<SyncState>({
    isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
    pendingCount: 0,
    isSyncing: false,
  });

  const refresh = useCallback(async () => {
    const pending = await getPendingSyncCount();
    setState({
      isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
      pendingCount: pending,
      isSyncing: isSyncFlushing(),
    });
  }, []);

  useEffect(() => {
    // Initial load
    void refresh();

    // Subscribe to syncManager state changes
    const unsubscribe = subscribeToSyncStatus(() => {
      void refresh();
    });

    // Also listen to browser online/offline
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
          onClick={() => void handleSyncNow()}
          className="text-muted hover:text-primary font-medium underline-offset-2 hover:underline focus:outline-none"
          aria-label={`Sync ${state.pendingCount} pending changes`}
        >
          {state.pendingCount} pending
        </button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1.5 text-xs font-mono" aria-live="polite">
      <span className="inline-block h-2 w-2 rounded-full bg-muted" aria-hidden="true" />
      <span className="text-muted font-medium">Online</span>
    </div>
  );
};
