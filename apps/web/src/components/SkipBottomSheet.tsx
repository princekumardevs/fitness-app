import React, { useState, useEffect } from 'react';
import type { SkipReason } from '@fitness-app/shared';
import { Button } from './ui/Button.tsx';

export interface SkipConfirmData {
  skipReason: SkipReason;
  skipNote?: string;
  bodyArea?: string;
  severity?: number;
  shiftRestOfWeek?: boolean;
  multiDayEnd?: string;
}

export interface SkipBottomSheetProps {
  isOpen: boolean;
  onClose: () => void;
  level: 'day' | 'session' | 'exercise' | 'set';
  title?: string;
  onConfirm: (data: SkipConfirmData) => void;
}

export const REASON_CONFIG: Record<
  SkipReason,
  { label: string; icon: string; description: string }
> = {
  sick: {
    label: 'Sick / Illness',
    icon: '🤒',
    description: 'Fever, cold, bug, or medical need',
  },
  injury_pain: {
    label: 'Injury / Pain',
    icon: '🩹',
    description: 'Joint pain, muscle strain, or flare-up',
  },
  fatigue_sleep: {
    label: 'Fatigue / Poor Sleep',
    icon: '😴',
    description: 'Exhausted, under-recovered, or sleep deficit',
  },
  no_time: {
    label: 'No Time / Busy',
    icon: '⏱️',
    description: 'Work, family, or schedule crunch',
  },
  travel: {
    label: 'Travel',
    icon: '✈️',
    description: 'On the road or away from routine',
  },
  equipment: {
    label: 'Equipment Issue',
    icon: '🏋️',
    description: 'Gym closed or machine unavailable',
  },
  motivation: {
    label: 'Low Motivation',
    icon: '🧠',
    description: 'Mental break or needing a reset',
  },
  other: {
    label: 'Other Reason',
    icon: '📝',
    description: 'Personal or unspecified reason',
  },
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

export const SkipBottomSheet: React.FC<SkipBottomSheetProps> = ({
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

  // Close on Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Reset form when reopened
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

  const handleConfirm = () => {
    const data: SkipConfirmData = {
      skipReason: selectedReason,
      skipNote: skipNote.trim() ? skipNote.trim() : undefined,
    };

    if (selectedReason === 'injury_pain') {
      data.bodyArea = bodyArea.trim() || 'General';
      data.severity = severity;
    }

    if (level === 'day') {
      data.shiftRestOfWeek = shiftRestOfWeek;
      if (isMultiDay && multiDayEnd) {
        data.multiDayEnd = multiDayEnd;
      }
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
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="skip-sheet-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-150 p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-lg max-h-[90vh] bg-slate-900 border border-slate-700/80 rounded-t-3xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden animate-in slide-in-from-bottom duration-200">
        {/* Handle bar for mobile bottom sheet */}
        <div className="w-12 h-1.5 bg-slate-700/70 rounded-full mx-auto mt-3 mb-1 sm:hidden shrink-0" />

        {/* Sheet Header */}
        <header className="flex items-center justify-between px-5 pt-3 pb-3 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="text-xl">⏸️</span>
            <div>
              <h2 id="skip-sheet-title" className="text-base font-black text-slate-100">
                {getHeaderTitle()}
              </h2>
              <p className="text-[11px] text-slate-400">
                Select a reason so your streaks &amp; volume stay accurate
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close skip sheet"
            className="w-11 h-11 rounded-xl text-slate-400 hover:text-slate-100 hover:bg-slate-800 flex items-center justify-center text-lg font-bold transition-colors"
          >
            ✕
          </button>
        </header>

        {/* Scrollable Content */}
        <div className="flex flex-col gap-4 p-5 overflow-y-auto">
          {/* Reason Selection Grid */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-bold text-slate-300">Choose Reason</label>
            <div className="grid grid-cols-2 gap-2">
              {(Object.keys(REASON_CONFIG) as SkipReason[]).map((reasonKey) => {
                const config = REASON_CONFIG[reasonKey];
                const isSelected = selectedReason === reasonKey;
                return (
                  <button
                    key={reasonKey}
                    type="button"
                    onClick={() => setSelectedReason(reasonKey)}
                    className={`min-h-[48px] p-2.5 rounded-xl border flex items-center gap-2 text-left transition-all active:scale-[0.98] ${
                      isSelected
                        ? 'bg-amber-500/20 border-amber-500 text-amber-200 shadow-sm'
                        : 'bg-slate-800/70 border-slate-700/70 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <span className="text-xl shrink-0">{config.icon}</span>
                    <div className="flex flex-col leading-tight min-w-0">
                      <span className="text-xs font-bold truncate">{config.label}</span>
                      <span className="text-[10px] text-slate-400 truncate">
                        {config.description}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Pain / Injury specific fields */}
          {selectedReason === 'injury_pain' && (
            <div className="flex flex-col gap-3 p-3.5 rounded-2xl bg-rose-950/20 border border-rose-500/30 animate-in fade-in duration-150">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold text-rose-200 flex items-center justify-between">
                  <span>Body Area / Joint</span>
                  <span className="text-[10px] text-rose-300/80 font-normal">
                    Tracked for 14-day safety
                  </span>
                </label>
                <input
                  type="text"
                  placeholder="e.g. Left shoulder, Right knee..."
                  value={bodyArea}
                  onChange={(e) => setBodyArea(e.target.value)}
                  className="min-h-[44px] px-3 bg-slate-900 border border-slate-700 rounded-xl text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-rose-400"
                />
                {/* Quick chip suggestions */}
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {COMMON_BODY_AREAS.map((area) => (
                    <button
                      key={area}
                      type="button"
                      onClick={() => setBodyArea(area)}
                      className={`text-[10px] px-2 py-1 rounded-lg border font-semibold transition-colors min-h-[32px] ${
                        bodyArea.toLowerCase() === area.toLowerCase()
                          ? 'bg-rose-500/30 border-rose-400 text-rose-200'
                          : 'bg-slate-800/80 border-slate-700 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      {area}
                    </button>
                  ))}
                </div>
              </div>

              {/* Severity scale 1-5 */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-xs">
                  <label className="font-bold text-rose-200">Pain Severity (1–5)</label>
                  <span className="text-[11px] font-bold text-rose-300">
                    {severity === 1
                      ? '1 - Mild discomfort'
                      : severity === 2
                        ? '2 - Annoying ache'
                        : severity === 3
                          ? '3 - Moderate pain'
                          : severity === 4
                            ? '4 - Sharp / intense'
                            : '5 - Severe / can’t lift'}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setSeverity(lvl)}
                      className={`flex-1 min-h-[44px] rounded-xl font-black text-sm transition-all active:scale-95 ${
                        severity === lvl
                          ? 'bg-rose-500 text-slate-950 shadow-md shadow-rose-500/30'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-750 border border-slate-700'
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Whole Day Options */}
          {level === 'day' && (
            <div className="flex flex-col gap-3 p-3.5 rounded-2xl bg-slate-800/60 border border-slate-700/70">
              <label className="text-xs font-bold text-slate-200">Schedule Adjustments</label>

              {/* Radio: Skip only vs Shift week */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setShiftRestOfWeek(false)}
                  className={`min-h-[44px] p-2.5 rounded-xl border text-xs font-bold flex flex-col items-center justify-center text-center transition-all ${
                    !shiftRestOfWeek
                      ? 'bg-amber-500/20 border-amber-500 text-amber-200'
                      : 'bg-slate-900 border-slate-700/80 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <span>Skip Only</span>
                  <span className="text-[10px] font-normal opacity-80">Keep rest of week</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShiftRestOfWeek(true)}
                  className={`min-h-[44px] p-2.5 rounded-xl border text-xs font-bold flex flex-col items-center justify-center text-center transition-all ${
                    shiftRestOfWeek
                      ? 'bg-amber-500/20 border-amber-500 text-amber-200'
                      : 'bg-slate-900 border-slate-700/80 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <span>Shift Week</span>
                  <span className="text-[10px] font-normal opacity-80">Push rest by 1 day</span>
                </button>
              </div>

              {/* Optional multi-day range */}
              <div className="pt-2 border-t border-slate-700/60 flex flex-col gap-2">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={isMultiDay}
                    onChange={(e) => setIsMultiDay(e.target.checked)}
                    className="w-4 h-4 rounded text-amber-500 focus:ring-0 bg-slate-900 border-slate-700 cursor-pointer"
                  />
                  <span className="text-xs font-medium text-slate-300">
                    Skip multiple days (e.g., travel or sick leave)
                  </span>
                </label>
                {isMultiDay && (
                  <div className="flex items-center gap-2 pl-6 animate-in fade-in">
                    <span className="text-xs text-slate-400">Through:</span>
                    <input
                      type="date"
                      value={multiDayEnd}
                      onChange={(e) => setMultiDayEnd(e.target.value)}
                      className="min-h-[44px] px-3 bg-slate-900 border border-slate-700 rounded-xl text-xs text-slate-100 focus:outline-none focus:border-amber-400"
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Optional Note */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-bold text-slate-300">Optional Note</label>
            <input
              type="text"
              placeholder="Add details, symptoms, or why you're skipping..."
              value={skipNote}
              onChange={(e) => setSkipNote(e.target.value)}
              className="min-h-[44px] px-3 bg-slate-800/80 border border-slate-700 rounded-xl text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-400"
            />
          </div>
        </div>

        {/* Footer Actions */}
        <footer className="flex items-center gap-3 p-4 border-t border-slate-800 bg-slate-900/90 shrink-0">
          <Button
            variant="ghost"
            size="md"
            onClick={onClose}
            className="flex-1 min-h-[44px] text-xs font-bold"
          >
            Cancel
          </Button>
          <Button
            variant="primary"
            size="md"
            onClick={handleConfirm}
            className="flex-1 min-h-[44px] text-xs font-black shadow-lg shadow-amber-500/20"
          >
            Confirm Skip
          </Button>
        </footer>
      </div>
    </div>
  );
};
