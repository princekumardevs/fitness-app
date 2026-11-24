import React from 'react';
import { Button } from './Button.tsx';
import { Portal } from './Portal.tsx';

export interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'primary';
  isLoading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Confirm dialog — DESIGN.md spec:
 * surface-raised background, radius-lg, 1px border, focus trap.
 * Destructive actions use danger text on secondary button.
 * Rendered via shared Portal to document.body at z-60.
 */
export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  isOpen,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'danger',
  isLoading = false,
  onConfirm,
  onCancel,
}) => {
  if (!isOpen) return null;

  return (
    <Portal onEscape={onCancel} trapFocus lockScroll>
      <div
        className="fixed inset-0 z-60 flex items-center justify-center p-4"
        style={{ background: 'rgba(0,0,0,0.6)' }}
        onClick={(e) => {
          if (e.target === e.currentTarget) onCancel();
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="dialog-title"
          className="w-full max-w-sm flex flex-col gap-4 max-h-[90dvh] overflow-y-auto"
          style={{
            background: 'var(--color-surface-raised)',
            border: '1px solid var(--color-border)',
            borderRadius: 'var(--radius-lg)',
            padding: 'var(--space-6)',
          }}
        >
          {/* Warning icon + title */}
          <div className="flex items-start gap-3">
            <div
              className="w-10 h-10 flex items-center justify-center shrink-0 text-lg"
              style={{
                background: 'var(--color-surface)',
                border: '1px solid var(--color-border)',
                borderRadius: 'var(--radius-md)',
                color: variant === 'danger' ? 'var(--color-danger)' : 'var(--color-text)',
              }}
              aria-hidden="true"
            >
              {variant === 'danger' ? '⚠' : 'i'}
            </div>
            <div className="flex flex-col gap-1">
              <h2
                id="dialog-title"
                className="font-semibold leading-snug"
                style={{ fontSize: 'var(--text-base)', color: 'var(--color-text)' }}
              >
                {title}
              </h2>
              <p
                className="leading-relaxed"
                style={{ fontSize: 'var(--text-sm)', color: 'var(--color-muted)' }}
              >
                {message}
              </p>
            </div>
          </div>

          {/* Divider */}
          <div style={{ height: '1px', background: 'var(--color-border)' }} />

          {/* Actions */}
          <div className="flex items-center justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={onCancel} disabled={isLoading}>
              {cancelLabel}
            </Button>
            <Button
              type="button"
              variant={variant}
              size="sm"
              isLoading={isLoading}
              onClick={onConfirm}
            >
              {confirmLabel}
            </Button>
          </div>
        </div>
      </div>
    </Portal>
  );
};
