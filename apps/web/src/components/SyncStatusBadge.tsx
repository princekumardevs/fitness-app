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
      <div className="flex items-center gap-1.5 text-xs">
        <span className="inline-block h-2 w-2 rounded-full bg-yellow-400" aria-hidden="true" />
        <span className="text-yellow-300 font-medium">Offline</span>
        {state.pendingCount > 0 && (
          <span className="rounded-full bg-yellow-400/20 px-1.5 py-0.5 text-yellow-300 font-semibold">
            {state.pendingCount}
          </span>
        )}
      </div>
    );
  }

  if (state.isSyncing) {
    return (
      <div className="flex items-center gap-1.5 text-xs">
        <span
          className="inline-block h-2 w-2 rounded-full bg-blue-400 animate-pulse"
          aria-hidden="true"
        />
        <span className="text-blue-300 font-medium">Syncing…</span>
      </div>
    );
  }

  if (state.pendingCount > 0) {
    return (
      <div className="flex items-center gap-1.5 text-xs">
        <span className="inline-block h-2 w-2 rounded-full bg-orange-400" aria-hidden="true" />
        <button
          onClick={() => void handleSyncNow()}
          className="text-orange-300 font-medium underline-offset-2 hover:underline focus:outline-none"
          aria-label={`Sync ${state.pendingCount} pending changes`}
        >
          {state.pendingCount} pending
        </button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1.5 text-xs">
      <span className="inline-block h-2 w-2 rounded-full bg-emerald-400" aria-hidden="true" />
      <span className="text-emerald-400 font-medium">Online</span>
    </div>
  );
};

