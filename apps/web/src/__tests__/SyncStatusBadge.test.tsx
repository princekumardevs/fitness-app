import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, act, fireEvent } from '@testing-library/react';
import { SyncStatusBadge } from '../components/SyncStatusBadge.js';

// We mock the syncManager module to control counts and state
vi.mock('../db/syncManager.js', () => ({
  getPendingSyncCount: vi.fn(),
  getFailedSyncOperations: vi.fn(),
  retryFailedOperation: vi.fn(),
  dismissFailedOperation: vi.fn(),
  isSyncFlushing: vi.fn(),
  subscribeToSyncStatus: vi.fn(() => () => {}),
  flushSyncQueue: vi.fn(),
  getLastSuccessfulSyncAt: vi.fn(() => null),
}));

import * as syncManager from '../db/syncManager.js';

describe('SyncStatusBadge', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([null, '2026-12-20T08:15:00.000Z'])(
    'shows a standalone Synced label with last sync %s',
    async (lastSync) => {
      vi.mocked(syncManager.getLastSuccessfulSyncAt).mockReturnValue(lastSync);
      vi.mocked(syncManager.getPendingSyncCount).mockResolvedValue(0);
      vi.mocked(syncManager.getFailedSyncOperations).mockResolvedValue([]);
      vi.mocked(syncManager.isSyncFlushing).mockReturnValue(false);
      vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(true);

      const { container } = render(<SyncStatusBadge />);
      await screen.findByText('Synced');

      const time = container.querySelector('time');
      if (lastSync) {
        expect(time?.dateTime).toBe(lastSync);
        expect(time?.textContent).toBe(
          new Date(lastSync).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
        );
      } else {
        expect(time).toBeNull();
      }
    },
  );

  it('shows Offline when navigator.onLine is false', async () => {
    vi.mocked(syncManager.getPendingSyncCount).mockResolvedValue(2);
    vi.mocked(syncManager.getFailedSyncOperations).mockResolvedValue([]);
    vi.mocked(syncManager.isSyncFlushing).mockReturnValue(false);
    vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);

    await act(async () => {
      render(<SyncStatusBadge />);
    });

    expect(screen.getByText(/Offline/)).toBeTruthy();
    expect(screen.getByText(/2/)).toBeTruthy();
  });

  it('shows pending count badge when ops are queued and online', async () => {
    vi.mocked(syncManager.getPendingSyncCount).mockResolvedValue(3);
    vi.mocked(syncManager.getFailedSyncOperations).mockResolvedValue([]);
    vi.mocked(syncManager.isSyncFlushing).mockReturnValue(false);
    vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(true);

    await act(async () => {
      render(<SyncStatusBadge />);
    });

    expect(screen.getByText(/3/)).toBeTruthy();
  });

  it('shows permanently failed sync operations with retry and dismiss actions', async () => {
    vi.mocked(syncManager.getPendingSyncCount).mockResolvedValue(0);
    vi.mocked(syncManager.getFailedSyncOperations).mockResolvedValue([
      {
        id: 42,
        opId: 'op-fail-42',
        entity: 'set',
        action: 'upsert',
        clientId: 'c-42',
        updatedAt: '2026-11-02T10:00:00.000Z',
        payload: {},
        createdAt: 1000,
        status: 'failed',
        lastError: 'Invalid reps',
      },
    ]);
    vi.mocked(syncManager.isSyncFlushing).mockReturnValue(false);
    vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(true);

    await act(async () => {
      render(<SyncStatusBadge />);
    });

    const failedBtn = screen.getByRole('button', { name: /1 failed sync operations/i });
    fireEvent.click(failedBtn);

    expect(screen.getByText('Invalid reps')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(syncManager.retryFailedOperation).toHaveBeenCalledWith(42);
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(syncManager.dismissFailedOperation).toHaveBeenCalledWith(42);
  });
});
