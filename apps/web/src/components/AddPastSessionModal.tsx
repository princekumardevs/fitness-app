import React, { useState, useEffect, useMemo } from 'react';
import type { IPlanDay } from '@fitness-app/shared';
import { getTodayDateIST, shiftDateIST } from '@fitness-app/shared';
import { Button } from './ui/Button.tsx';
import { Portal } from './ui/Portal.tsx';

export interface AddPastSessionModalProps {
  isOpen: boolean;
  onClose: () => void;
  planDays: IPlanDay[];
  plansForDate?: (date: string) => IPlanDay[];
  existingSessionDates?: string[];
  onSubmit: (data: {
    date: string;
    planDayKey: string;
    notes?: string;
    prefillFromPlan?: boolean;
  }) => Promise<void> | void;
  isSubmitting?: boolean;
}

/** Returns yesterday's date in YYYY-MM-DD (IST) */
function getYesterdayDateIST(): string {
  return shiftDateIST(getTodayDateIST(), -1);
}

export const AddPastSessionModal: React.FC<AddPastSessionModalProps> = ({
  isOpen,
  onClose,
  plansForDate,
  planDays,
  existingSessionDates = [],
  onSubmit,
  isSubmitting = false,
}) => {
  const today = useMemo(() => getTodayDateIST(), []);
  const [date, setDate] = useState(() => getYesterdayDateIST());
  const [planDayKey, setPlanDayKey] = useState<string>(() => planDays[0]?.key ?? 'D1');
  const [notes, setNotes] = useState('');
  const [prefillFromPlan, setPrefillFromPlan] = useState(true);
  const [error, setError] = useState('');

  // Reset form when modal opens
  useEffect(() => {
    if (isOpen) {
      setDate(getYesterdayDateIST());
      setPlanDayKey(planDays[0]?.key ?? 'D1');
      setNotes('');
      setPrefillFromPlan(true);
      setError('');
    }
  }, [isOpen, planDays]);

  if (!isOpen) return null;

  const available = (plansForDate?.(date) ?? planDays).filter(
    (d) => !d.program || d.kind === 'training',
  );
  const isDuplicateDate = existingSessionDates.includes(date);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!date) {
      setError('Date is required');
      return;
    }

    if (date > today) {
      setError('Session date cannot be in the future');
      return;
    }

    if (!planDayKey) {
      setError('Please select a plan day');
      return;
    }

    setError('');
    if (!available.some((d) => d.key === planDayKey)) {
      setError('Choose a training day');
      return;
    }
    await onSubmit({
      date,
      planDayKey,
      notes: notes.trim() || undefined,
      prefillFromPlan,
    });
  };

  if (!isOpen) return null;

  return (
    <Portal onEscape={onClose} trapFocus lockScroll>
      <div
        className="fixed inset-0 z-60 flex items-center justify-center p-4"
        style={{ background: 'rgba(0,0,0,0.6)' }}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-title"
          className="w-full max-w-md max-h-[90dvh] flex flex-col overflow-hidden pb-safe"
          style={{
            background: 'var(--color-surface-raised)',
            border: '1px solid var(--color-border)',
            borderRadius: 'var(--radius-lg)',
          }}
        >
          {/* Modal Header */}
          <div
            className="flex items-center justify-between px-5 py-3"
            style={{ borderBottom: '1px solid var(--color-border)' }}
          >
            <h2
              id="modal-title"
              className="font-semibold flex items-center gap-2"
              style={{ fontSize: 'var(--text-h3)', color: 'var(--color-text)' }}
            >
              <span>Log Past Workout</span>
              <span aria-hidden="true">📝</span>
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="flex items-center justify-center hover:opacity-70 active:opacity-50 transition-opacity"
              style={{
                minHeight: 'var(--tap-min)',
                minWidth: 'var(--tap-min)',
                color: 'var(--color-muted)',
                transitionDuration: 'var(--duration-fast)',
              }}
            >
              ✕
            </button>
          </div>

          {/* Modal Form */}
          <form onSubmit={handleSubmit} className="p-5 flex flex-col gap-4">
            {error && (
              <div
                className="p-3 rounded-md font-semibold text-xs leading-relaxed"
                style={{
                  background: 'var(--color-surface)',
                  border: '1px solid var(--color-danger)',
                  color: 'var(--color-danger)',
                }}
              >
                {error}
              </div>
            )}

            {isDuplicateDate && !error && (
              <div
                className="p-3 rounded-md font-semibold text-xs leading-relaxed flex items-center gap-1.5"
                style={{
                  background: 'var(--color-surface)',
                  border: '1px solid var(--color-border)',
                  color: 'var(--color-muted)',
                }}
              >
                <span>⚠️</span>
                <span>A workout is already logged for this date. You can still save.</span>
              </div>
            )}

            {/* Date Picker */}
            <div className="flex flex-col gap-1">
              <label
                htmlFor="past-session-date"
                className="font-semibold"
                style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text)' }}
              >
                Workout Date
              </label>
              <input
                id="past-session-date"
                type="date"
                value={date}
                onChange={(e) => {
                  const val = e.target.value;
                  setDate(val);
                  if (val && val > today) {
                    setError('Session date cannot be in the future');
                  } else {
                    setError('');
                  }
                }}
                className="rounded-md px-3 font-medium focus:outline-none"
                style={{
                  height: 'var(--control-height)',
                  background: 'var(--color-surface)',
                  border: '1px solid var(--color-border)',
                  color: 'var(--color-text)',
                  fontSize: '16px',
                }}
              />
            </div>

            {/* Plan Day selector */}
            <div className="flex flex-col gap-1.5">
              <span
                className="font-semibold"
                style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text)' }}
              >
                Plan Day
              </span>
              <div className="grid grid-cols-2 gap-2">
                {available.map((pd) => {
                  const isSelected = planDayKey === pd.key;
                  return (
                    <button
                      key={pd.key}
                      type="button"
                      onClick={() => setPlanDayKey(pd.key)}
                      className="p-2.5 rounded-md font-semibold flex flex-col text-left transition-[transform,opacity] active:scale-98"
                      style={{
                        minHeight: 'var(--control-height)',
                        background: isSelected ? 'var(--color-primary)' : 'var(--color-surface)',
                        color: isSelected ? 'var(--color-on-primary)' : 'var(--color-text)',
                        border: isSelected
                          ? '1px solid var(--color-primary)'
                          : '1px solid var(--color-border)',
                        transitionDuration: 'var(--duration-fast)',
                      }}
                    >
                      <span style={{ fontSize: 'var(--text-sm)', fontFamily: 'var(--font-mono)' }}>
                        {pd.key}
                      </span>
                      <span
                        style={{
                          fontSize: 'var(--text-overline)',
                          color: isSelected ? 'var(--color-on-primary)' : 'var(--color-muted)',
                        }}
                      >
                        {pd.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Prefill from plan toggle */}
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={prefillFromPlan}
                onChange={(e) => setPrefillFromPlan(e.target.checked)}
                className="w-4 h-4"
                style={{ accentColor: 'var(--color-primary)' }}
              />
              <span style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text)' }}>
                Prefill exercises from plan
              </span>
            </label>

            {/* Optional notes */}
            <div className="flex flex-col gap-1">
              <label
                htmlFor="past-session-notes"
                className="font-semibold"
                style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text)' }}
              >
                Notes (optional)
              </label>
              <textarea
                id="past-session-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Add notes about your workout..."
                className="rounded-md p-3 focus:outline-none resize-none"
                style={{
                  background: 'var(--color-surface)',
                  border: '1px solid var(--color-border)',
                  color: 'var(--color-text)',
                  fontSize: '16px',
                }}
              />
            </div>

            {/* Actions */}
            <div
              className="flex items-center justify-end gap-2 pt-3"
              style={{ borderTop: '1px solid var(--color-border)' }}
            >
              <Button
                type="button"
                variant="secondary"
                size="md"
                onClick={onClose}
                disabled={isSubmitting}
              >
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="md" isLoading={isSubmitting}>
                Save Workout
              </Button>
            </div>
          </form>
        </div>
      </div>
    </Portal>
  );
};
