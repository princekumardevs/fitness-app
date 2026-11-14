import React, { useState, useEffect, useMemo } from 'react';
import type { IPlanDay } from '@fitness-app/shared';
import { getTodayDateIST } from '@fitness-app/shared';
import { Button } from './ui/Button.tsx';

export interface AddPastSessionModalProps {
  isOpen: boolean;
  onClose: () => void;
  planDays: IPlanDay[];
  existingSessionDates?: string[];
  onSubmit: (data: {
    date: string;
    planDayKey: string;
    notes?: string;
    prefillFromPlan?: boolean;
  }) => Promise<void> | void;
  isSubmitting?: boolean;
}

/** Returns yesterday's date in YYYY-MM-DD */
function getYesterdayDateIST(): string {
  const today = getTodayDateIST();
  const d = new Date(today);
  d.setDate(d.getDate() - 1);
  return d.toISOString().split('T')[0] ?? today;
}

export const AddPastSessionModal: React.FC<AddPastSessionModalProps> = ({
  isOpen,
  onClose,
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
    await onSubmit({
      date,
      planDayKey,
      notes: notes.trim() || undefined,
      prefillFromPlan,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-150">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        className="w-full max-w-md bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden flex flex-col"
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <h2
            id="modal-title"
            className="text-base font-bold text-slate-100 flex items-center gap-2"
          >
            <span>Log Past Workout</span>
            <span className="text-amber-400">📝</span>
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 min-h-[44px] min-w-[44px] flex items-center justify-center transition-colors text-base"
          >
            ✕
          </button>
        </div>

        {/* Modal Form */}
        <form onSubmit={handleSubmit} className="p-5 flex flex-col gap-4 text-xs">
          {error && (
            <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 font-semibold">
              {error}
            </div>
          )}

          {isDuplicateDate && !error && (
            <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 font-semibold flex items-center gap-1.5">
              <span>⚠️</span>
              <span>A workout is already logged for this date. You can still save.</span>
            </div>
          )}

          {/* Date Picker */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="past-session-date" className="font-semibold text-slate-300">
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
              className="bg-slate-950 border border-slate-700/80 rounded-xl px-3 py-2 text-slate-100 font-semibold min-h-[44px] focus:outline-none focus:border-amber-500"
              required
            />
          </div>

          {/* Plan Day Selector Chips */}
          <div className="flex flex-col gap-1.5">
            <label className="font-semibold text-slate-300">Plan Day</label>
            <div className="grid grid-cols-2 gap-2">
              {planDays.map((pd) => {
                const isSelected = planDayKey === pd.key;
                return (
                  <button
                    key={pd.key}
                    type="button"
                    onClick={() => setPlanDayKey(pd.key)}
                    className={`p-2.5 rounded-xl text-left font-bold transition-all duration-150 min-h-[44px] flex flex-col justify-center border ${
                      isSelected
                        ? 'bg-amber-500/15 border-amber-500 text-amber-300 shadow-sm'
                        : 'bg-slate-800/80 border-slate-700/60 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-900 font-mono">
                        {pd.key}
                      </span>
                      <span className="text-xs truncate">{pd.name}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Prefill from plan checkbox */}
          <div className="flex items-center gap-2.5 pt-1">
            <input
              id="prefill-checkbox"
              type="checkbox"
              checked={prefillFromPlan}
              onChange={(e) => setPrefillFromPlan(e.target.checked)}
              className="w-4 h-4 rounded text-amber-500 bg-slate-950 border-slate-700 focus:ring-amber-500 min-h-[24px] min-w-[24px]"
            />
            <label
              htmlFor="prefill-checkbox"
              className="font-medium text-slate-300 select-none cursor-pointer"
            >
              Prefill exercises from plan
            </label>
          </div>

          {/* Notes */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="past-session-notes" className="font-semibold text-slate-300">
              Notes (optional)
            </label>
            <textarea
              id="past-session-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="How did the workout feel? Any notes..."
              className="bg-slate-950 border border-slate-700/80 rounded-xl p-3 text-slate-100 font-medium placeholder-slate-500 focus:outline-none focus:border-amber-500 resize-none text-xs"
            />
          </div>

          {/* Modal Actions */}
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-800">
            <Button
              type="button"
              variant="ghost"
              onClick={onClose}
              disabled={isSubmitting}
              className="min-h-[44px]"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              isLoading={isSubmitting}
              className="min-h-[44px]"
            >
              Save Workout
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
