import React, { useEffect, useState } from 'react';

export interface UndoSnackbarProps {
  message: string;
  onUndo: () => void;
  onDismiss: () => void;
  durationMs?: number;
}

/**
 * Undo snackbar — DESIGN.md spec:
 * surface-raised + 1px border, one line of text, "Undo" ghost button, 5 s visible.
 * Position: above tab bar and rest timer (bottom-20 on mobile).
 */
export const UndoSnackbar: React.FC<UndoSnackbarProps> = ({
  message,
  onUndo,
  onDismiss,
  durationMs = 5000,
}) => {
  const [progress, setProgress] = useState(100);

  useEffect(() => {
    const startTime = Date.now();
    const interval = setInterval(() => {
      const elapsed = Date.now() - startTime;
      const remainingPct = Math.max(0, 100 - (elapsed / durationMs) * 100);
      setProgress(remainingPct);
      if (elapsed >= durationMs) {
        clearInterval(interval);
        onDismiss();
      }
    }, 100);
    return () => clearInterval(interval);
  }, [durationMs, onDismiss]);

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed left-1/2 -translate-x-1/2 z-70 w-[92%] max-w-md flex flex-col gap-2"
      style={{
        bottom:
          'calc(var(--tab-bar-height) + var(--rest-height, 0px) + env(safe-area-inset-bottom, 0px) + 16px)',
        background: 'var(--color-surface-raised)',
        border: '1px solid var(--color-border)',
        borderRadius: 'var(--radius-md)',
        padding: 'var(--space-3) var(--space-4)',
      }}
    >
      <div className="flex items-center justify-between gap-3">
        <span
          className="text-sm font-semibold flex-1 truncate"
          style={{ color: 'var(--color-text)' }}
        >
          {message}
        </span>

        <div className="flex items-center gap-2">
          {/* Undo – ghost button */}
          <button
            type="button"
            onClick={onUndo}
            className="text-sm font-semibold px-3 hover:opacity-70 active:opacity-50 transition-opacity focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
            style={{
              color: 'var(--color-text)',
              minHeight: 'var(--tap-min)',
              minWidth: 'var(--tap-min)',
              transitionDuration: 'var(--duration-fast)',
            }}
          >
            Undo
          </button>
          {/* Dismiss */}
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss"
            className="flex items-center justify-center text-base hover:opacity-70 active:opacity-50 transition-opacity focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
            style={{
              color: 'var(--color-muted)',
              minHeight: 'var(--tap-min)',
              minWidth: 'var(--tap-min)',
              transitionDuration: 'var(--duration-fast)',
            }}
          >
            ✕
          </button>
        </div>
      </div>

      {/* Progress countdown bar */}
      <div
        className="w-full h-[2px] overflow-hidden"
        style={{ background: 'var(--color-border)', borderRadius: 'var(--radius-full)' }}
      >
        <div
          className="h-full transition-all duration-100 ease-linear"
          style={{
            width: `${progress}%`,
            background: 'var(--color-primary)',
          }}
        />
      </div>
    </div>
  );
};
