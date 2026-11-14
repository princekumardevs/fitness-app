import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { UndoSnackbar } from '../components/ui/UndoSnackbar.tsx';

describe('UndoSnackbar', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders message and undo button', () => {
    render(<UndoSnackbar message="Set deleted" onUndo={vi.fn()} onDismiss={vi.fn()} />);

    expect(screen.getByText('Set deleted')).toBeTruthy();
    expect(screen.getByRole('button', { name: /undo/i })).toBeTruthy();
  });

  it('calls onUndo when Undo button is clicked', () => {
    const onUndo = vi.fn();
    render(<UndoSnackbar message="Set deleted" onUndo={onUndo} onDismiss={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: /undo/i }));
    expect(onUndo).toHaveBeenCalledTimes(1);
  });

  it('calls onDismiss when close button is clicked', () => {
    const onDismiss = vi.fn();
    render(<UndoSnackbar message="Set deleted" onUndo={vi.fn()} onDismiss={onDismiss} />);

    const closeBtn = screen.getByRole('button', { name: /dismiss|close/i });
    fireEvent.click(closeBtn);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('auto-dismisses after durationMs (default 5000ms)', () => {
    const onDismiss = vi.fn();
    render(
      <UndoSnackbar
        message="Set deleted"
        onUndo={vi.fn()}
        onDismiss={onDismiss}
        durationMs={5000}
      />,
    );

    expect(onDismiss).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(5000);
    });

    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
