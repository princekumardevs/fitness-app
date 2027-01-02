import React, { useState, useEffect } from 'react';
import { getTodayDateIST, shiftDateIST, type SkipReason } from '@fitness-app/shared';
import { Button } from './ui/Button.tsx';
import { Portal } from './ui/Portal.tsx';

export interface SkipConfirmData {
  skipReason: SkipReason;
  skipNote?: string;
  bodyArea?: string;
  severity?: number;
  shiftRestOfWeek?: boolean;
  multiDayEnd?: string;
}

export interface SkipBottomSheetProps {
  fixedSchedule?: boolean;
  isOpen: boolean;
  onClose: () => void;
  level: 'day' | 'session' | 'exercise' | 'set';
  title?: string;
  onConfirm: (data: SkipConfirmData) => void;
}

export const REASON_CONFIG: Record<SkipReason, { label: string; description: string }> = {
  sick: { label: 'Sick / Illness', description: 'Fever, cold, bug, or medical need' },
  injury_pain: {
    label: 'Injury / Pain',
    description: 'Joint pain, muscle strain, or flare-up',
  },
  fatigue_sleep: {
    label: 'Fatigue / Poor Sleep',
    description: 'Exhausted, under-recovered, or sleep deficit',
  },
  no_time: { label: 'No Time / Busy', description: 'Work, family, or schedule crunch' },
  travel: { label: 'Travel', description: 'On the road or away from routine' },
  equipment: {
    label: 'Equipment Issue',
    description: 'Gym closed or machine unavailable',
  },
  motivation: {
    label: 'Low Motivation',
    description: 'Mental break or needing a reset',
  },
  other: { label: 'Other Reason', description: 'Personal or unspecified reason' },
};

const COMMON_BODY_AREAS = [
  'Lower Back',
  'Shoulder',
  'Knee',
  'Elbow',
  'Wrist',
  'Hip',
  'Neck',
  'Ankle',
];

/**
 * Skip bottom sheet — DESIGN.md spec:
 * - surface-raised background, top corners radius-lg, drag handle
 * - Focus trap, Escape or backdrop tap to close
 * - Reason rows: 48px tall, 1px border separated
 */
export const SkipBottomSheet: React.FC<SkipBottomSheetProps> = ({
  fixedSchedule,
  isOpen,
  onClose,
  level,
  title,
  onConfirm,
}) => {
  const [selectedReason, setSelectedReason] = useState<SkipReason>('fatigue_sleep');
  const [skipNote, setSkipNote] = useState('');
  const [bodyArea, setBodyArea] = useState('');
  const [severity, setSeverity] = useState<number>(3);
  const [shiftRestOfWeek, setShiftRestOfWeek] = useState(false);
  const [isMultiDay, setIsMultiDay] = useState(false);
  const [multiDayEnd, setMultiDayEnd] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (isOpen) {
      setSelectedReason('fatigue_sleep');
      setSkipNote('');
      setBodyArea('');
      setSeverity(3);
      setShiftRestOfWeek(false);
      setIsMultiDay(false);
      setMultiDayEnd('');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const earliestEnd = shiftDateIST(getTodayDateIST(), 1);
  const invalidRange = isMultiDay && multiDayEnd < earliestEnd;
  const handleConfirm = () => {
    if (invalidRange) return;
    const data: SkipConfirmData = {
      skipReason: selectedReason,
      skipNote: skipNote.trim() || undefined,
    };
    if (selectedReason === 'injury_pain') {
      data.bodyArea = bodyArea.trim() || 'General';
      data.severity = severity;
    }
    if (level === 'day') {
      data.shiftRestOfWeek = !fixedSchedule && shiftRestOfWeek;
      if (isMultiDay && multiDayEnd) data.multiDayEnd = multiDayEnd;
    }
    onConfirm(data);
    onClose();
  };

  const getHeaderTitle = () => {
    if (title) return `Skip: ${title}`;
    switch (level) {
      case 'day':
        return 'Skip Today Workout';
      case 'session':
        return 'Skip Rest of Session';
      case 'exercise':
        return 'Skip Exercise';
      case 'set':
        return 'Skip Set';
    }
  };

  return (
    <Portal onEscape={onClose} trapFocus lockScroll>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="skip-sheet-title"
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
        style={{ background: 'rgba(0,0,0,0.6)' }}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          className="w-full sm:max-w-lg max-h-[90dvh] flex flex-col overflow-hidden pb-safe"
          style={{
            background: 'var(--color-surface-raised)',
            border: '1px solid var(--color-border)',
            borderTopLeftRadius: 'var(--radius-lg)',
            borderTopRightRadius: 'var(--radius-lg)',
            borderBottomLeftRadius: '0',
            borderBottomRightRadius: '0',
          }}
          // sm: all corners rounded
        >
          {/* Drag handle */}
          <div
            className="w-10 h-1 mx-auto mt-3 mb-1 shrink-0 sm:hidden"
            style={{ background: 'var(--color-border)', borderRadius: 'var(--radius-full)' }}
            aria-hidden="true"
          />

          {/* Header */}
          <header
            className="flex items-center justify-between px-5 pt-3 pb-3 shrink-0"
            style={{ borderBottom: '1px solid var(--color-border)' }}
          >
            <div className="flex flex-col gap-0.5">
              <h2
                id="skip-sheet-title"
                style={{ fontSize: 'var(--text-h3)', fontWeight: 600, color: 'var(--color-text)' }}
              >
                {getHeaderTitle()}
              </h2>
              <p style={{ fontSize: 'var(--text-sm)', color: 'var(--color-muted)' }}>
                Select a reason so your streaks &amp; volume stay accurate
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close skip sheet"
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
          </header>

          {/* Scrollable content */}
          <div className="flex flex-col gap-4 p-5 overflow-y-auto">
            {/* Reason rows — 48px each, 1px border separated */}
            <div
              className="flex flex-col"
              style={{ border: '1px solid var(--color-border)', borderRadius: 'var(--radius-md)' }}
            >
              {(Object.keys(REASON_CONFIG) as SkipReason[]).map((reasonKey, idx, arr) => {
                const config = REASON_CONFIG[reasonKey];
                const isSelected = selectedReason === reasonKey;
                return (
                  <button
                    key={reasonKey}
                    type="button"
                    onClick={() => setSelectedReason(reasonKey)}
                    aria-pressed={isSelected}
                    className="flex items-center gap-3 text-left hover:opacity-80 active:opacity-60 transition-opacity"
                    style={{
                      minHeight: '48px',
                      padding: '0 var(--space-4)',
                      background: isSelected ? 'var(--color-primary)' : 'transparent',
                      color: isSelected ? 'var(--color-on-primary)' : 'var(--color-text)',
                      borderBottom: idx < arr.length - 1 ? '1px solid var(--color-border)' : 'none',
                      transitionDuration: 'var(--duration-fast)',
                    }}
                  >
                    <div className="flex flex-col leading-tight min-w-0">
                      <span className="font-semibold text-sm">{config.label}</span>
                      <span
                        className="text-xs"
                        style={{
                          color: isSelected ? 'var(--color-on-primary)' : 'var(--color-muted)',
                          opacity: 0.9,
                        }}
                      >
                        {config.description}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Pain / Injury fields */}
            {selectedReason === 'injury_pain' && (
              <div
                className="flex flex-col gap-3 p-4"
                style={{
                  background: 'var(--color-surface)',
                  border: '1px solid var(--color-border)',
                  borderRadius: 'var(--radius-md)',
                }}
              >
                <div className="flex flex-col gap-1">
                  <label
                    className="font-semibold"
                    style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text)' }}
                  >
                    Body Area / Joint
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Left shoulder, Right knee..."
                    value={bodyArea}
                    onChange={(e) => setBodyArea(e.target.value)}
                    className="focus:outline-2 focus:outline-offset-2"
                    style={{
                      minHeight: 'var(--control-height)',
                      padding: '0 var(--space-4)',
                      background: 'var(--color-surface-raised)',
                      border: '1px solid var(--color-border)',
                      borderRadius: 'var(--radius-md)',
                      color: 'var(--color-text)',
                      fontSize: '16px',
                    }}
                  />
                  <div className="flex flex-wrap gap-2 pt-1">
                    {COMMON_BODY_AREAS.map((area) => (
                      <button
                        key={area}
                        type="button"
                        onClick={() => setBodyArea(area)}
                        className="text-xs font-semibold px-3 hover:opacity-70 active:opacity-50 transition-opacity"
                        style={{
                          minHeight: 'var(--tap-min)',
                          border:
                            bodyArea.toLowerCase() === area.toLowerCase()
                              ? '1px solid var(--color-primary)'
                              : '1px solid var(--color-border)',
                          borderRadius: 'var(--radius-full)',
                          background:
                            bodyArea.toLowerCase() === area.toLowerCase()
                              ? 'var(--color-primary)'
                              : 'var(--color-surface)',
                          color:
                            bodyArea.toLowerCase() === area.toLowerCase()
                              ? 'var(--color-on-primary)'
                              : 'var(--color-muted)',
                          transitionDuration: 'var(--duration-fast)',
                        }}
                      >
                        {area}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col gap-1">
                  <label
                    className="font-semibold"
                    style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text)' }}
                  >
                    Pain Severity (1–5)
                  </label>
                  <div className="flex items-center gap-2">
                    {[1, 2, 3, 4, 5].map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => setSeverity(lvl)}
                        aria-pressed={severity === lvl}
                        className="flex-1 flex items-center justify-center font-semibold active:scale-[0.98] transition-[transform,background,color]"
                        style={{
                          minHeight: 'var(--control-height)',
                          background:
                            severity === lvl ? 'var(--color-danger)' : 'var(--color-surface)',
                          color: severity === lvl ? 'var(--color-on-danger)' : 'var(--color-text)',
                          border: '1px solid var(--color-border)',
                          borderRadius: 'var(--radius-md)',
                          fontFamily: 'var(--font-mono)',
                          transitionDuration: 'var(--duration-fast)',
                        }}
                      >
                        {lvl}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Whole-day scheduling options */}
            {level === 'day' && (
              <div
                className="flex flex-col gap-3 p-4"
                style={{
                  background: 'var(--color-surface)',
                  border: '1px solid var(--color-border)',
                  borderRadius: 'var(--radius-md)',
                }}
              >
                <label
                  className="font-semibold"
                  style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text)' }}
                >
                  Schedule Adjustments
                </label>
                {fixedSchedule ? (
                  <p className="text-sm">
                    Gym days stay fixed. Thursday and Sunday remain rest days.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { val: false, label: 'Skip Only', sub: 'Keep rest of week' },
                      { val: true, label: 'Shift Week', sub: 'Push rest by 1 day' },
                    ].map(({ val, label, sub }) => (
                      <button
                        key={String(val)}
                        type="button"
                        disabled={val && isMultiDay}
                        onClick={() => setShiftRestOfWeek(val)}
                        aria-pressed={shiftRestOfWeek === val}
                        className="flex flex-col items-center justify-center gap-0.5 p-3 disabled:opacity-50 active:scale-[0.98] transition-[transform,background,color]"
                        style={{
                          minHeight: '56px',
                          border: '1px solid var(--color-border)',
                          borderRadius: 'var(--radius-md)',
                          background:
                            shiftRestOfWeek === val
                              ? 'var(--color-primary)'
                              : 'var(--color-surface)',
                          color:
                            shiftRestOfWeek === val
                              ? 'var(--color-on-primary)'
                              : 'var(--color-text)',
                          transitionDuration: 'var(--duration-fast)',
                        }}
                      >
                        <span className="text-sm font-semibold">{label}</span>
                        <span
                          className="text-xs"
                          style={{
                            color:
                              shiftRestOfWeek === val
                                ? 'var(--color-on-primary)'
                                : 'var(--color-muted)',
                            opacity: 0.9,
                          }}
                        >
                          {sub}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                <div
                  className="flex flex-col gap-2"
                  style={{
                    paddingTop: 'var(--space-2)',
                    borderTop: '1px solid var(--color-border)',
                  }}
                >
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={isMultiDay}
                      onChange={(e) => {
                        setIsMultiDay(e.target.checked);
                        if (e.target.checked) setShiftRestOfWeek(false);
                      }}
                      className="w-4 h-4"
                      style={{ accentColor: 'var(--color-primary)' }}
                    />
                    <span style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text)' }}>
                      Skip multiple days (e.g. travel or sick leave)
                    </span>
                  </label>
                  {isMultiDay && (
                    <div className="flex items-center gap-2 pl-6">
                      <span style={{ fontSize: 'var(--text-sm)', color: 'var(--color-muted)' }}>
                        Through:
                      </span>
                      <input
                        type="date"
                        aria-label="Through"
                        min={earliestEnd}
                        value={multiDayEnd}
                        onChange={(e) => setMultiDayEnd(e.target.value)}
                        style={{
                          minHeight: 'var(--control-height)',
                          padding: '0 var(--space-4)',
                          background: 'var(--color-surface-raised)',
                          border: '1px solid var(--color-border)',
                          borderRadius: 'var(--radius-md)',
                          color: 'var(--color-text)',
                          fontSize: '16px',
                        }}
                      />
                    </div>
                  )}
                  {isMultiDay && (
                    <p className="text-sm">Ranges use Skip Only. Choose an end date after today.</p>
                  )}
                  {(isMultiDay || shiftRestOfWeek) && (
                    <p className="text-sm">
                      Undo Skip affects today only. Later dates stay as scheduled.
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* Optional note */}
            <div className="flex flex-col gap-1">
              <label
                className="font-semibold"
                style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text)' }}
              >
                Optional Note
              </label>
              <input
                type="text"
                placeholder="Add details, symptoms, or why you're skipping..."
                value={skipNote}
                onChange={(e) => setSkipNote(e.target.value)}
                style={{
                  minHeight: 'var(--control-height)',
                  padding: '0 var(--space-4)',
                  background: 'var(--color-surface)',
                  border: '1px solid var(--color-border)',
                  borderRadius: 'var(--radius-md)',
                  color: 'var(--color-text)',
                  fontSize: '16px',
                }}
              />
            </div>
          </div>

          {/* Footer actions */}
          <footer
            className="flex items-center gap-3 p-4 shrink-0"
            style={{
              borderTop: '1px solid var(--color-border)',
              background: 'var(--color-surface-raised)',
            }}
          >
            <Button variant="ghost" size="md" onClick={onClose} fullWidth>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="md"
              onClick={handleConfirm}
              disabled={invalidRange}
              fullWidth
            >
              Confirm Skip
            </Button>
          </footer>
        </div>
      </div>
    </Portal>
  );
};
