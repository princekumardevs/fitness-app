import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { SyncStatusBadge } from '../components/SyncStatusBadge.js';

// We mock the syncManager module to control counts and state
vi.mock('../db/syncManager.js', () => ({
  getPendingSyncCount: vi.fn(),
  isSyncFlushing: vi.fn(),
  subscribeToSyncStatus: vi.fn(() => () => {}),
  flushSyncQueue: vi.fn(),
}));

import * as syncManager from '../db/syncManager.js';

describe('SyncStatusBadge', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows Online when online with no pending ops', async () => {
    vi.mocked(syncManager.getPendingSyncCount).mockResolvedValue(0);
    vi.mocked(syncManager.isSyncFlushing).mockReturnValue(false);
    vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(true);

    await act(async () => {
      render(<SyncStatusBadge />);
    });

    expect(screen.getByText('Online')).toBeTruthy();
  });

  it('shows Offline when navigator.onLine is false', async () => {
    vi.mocked(syncManager.getPendingSyncCount).mockResolvedValue(2);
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
    vi.mocked(syncManager.isSyncFlushing).mockReturnValue(false);
    vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(true);

    await act(async () => {
      render(<SyncStatusBadge />);
    });

    expect(screen.getByText(/3/)).toBeTruthy();
  });
});
