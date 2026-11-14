import React, { useState, useEffect, useRef } from 'react';
import type { ISetLog } from '@fitness-app/shared';
import { REASON_CONFIG } from './SkipBottomSheet.tsx';

interface SetRowProps {
  set: ISetLog;
  onUpdate: (updated: Partial<ISetLog>) => void;
  onDelete: () => void;
  onLogged?: () => void;
  onSkip?: () => void;
  onUnskip?: () => void;
}

const RIR_OPTIONS = [0, 1, 2, 3] as const;

const SetRowComponent: React.FC<SetRowProps> = ({
  set,
  onUpdate,
  onDelete,
  onLogged,
  onSkip,
  onUnskip,
}) => {
  const isCompleted = set.rir !== undefined;
  const isSkipped = set.status === 'skipped';
  const reasonConfig = set.skipReason ? REASON_CONFIG[set.skipReason] : null;

  // Local state to prevent re-rendering parents on each keystroke
  const [localLoad, setLocalLoad] = useState<string>(() =>
    set.load !== undefined ? String(set.load) : '',
  );
  const [localReps, setLocalReps] = useState<string>(() =>
    set.reps !== undefined ? String(set.reps) : '',
  );

  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setLocalLoad(set.load !== undefined ? String(set.load) : '');
  }, [set.load]);

  useEffect(() => {
    setLocalReps(set.reps !== undefined ? String(set.reps) : '');
  }, [set.reps]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  const triggerDebouncedUpdate = (updated: Partial<ISetLog>) => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => {
      onUpdate(updated);
    }, 350);
  };

  const handleLoadInput = (valStr: string) => {
    setLocalLoad(valStr);
    const parsed = parseFloat(valStr);
    if (!isNaN(parsed)) {
      triggerDebouncedUpdate({ load: Math.max(0, Math.round(parsed * 10) / 10) });
    }
  };

  const handleLoadBlur = () => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    const parsed = parseFloat(localLoad);
    const finalVal = isNaN(parsed) ? 0 : Math.max(0, Math.round(parsed * 10) / 10);
    if (finalVal !== set.load) {
      onUpdate({ load: finalVal });
    }
  };

  const handleStepLoad = (delta: number) => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    const current = set.load ?? 0;
    const next = Math.max(0, Math.round((current + delta) * 10) / 10);
    setLocalLoad(String(next));
    onUpdate({ load: next });
  };

  const handleRepsInput = (valStr: string) => {
    setLocalReps(valStr);
    const parsed = parseInt(valStr, 10);
    if (!isNaN(parsed)) {
      triggerDebouncedUpdate({ reps: Math.max(0, Math.floor(parsed)) });
    }
  };

  const handleRepsBlur = () => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    const parsed = parseInt(localReps, 10);
    const finalVal = isNaN(parsed) ? 0 : Math.max(0, Math.floor(parsed));
    if (finalVal !== set.reps) {
      onUpdate({ reps: finalVal });
    }
  };

  const handleStepReps = (delta: number) => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    const current = set.reps ?? 0;
    const next = Math.max(0, Math.floor(current + delta));
    setLocalReps(String(next));
    onUpdate({ reps: next });
  };

  const handleRirSelect = (rir: number) => {
    onUpdate({ rir });
    if (onLogged) {
      onLogged();
    }
  };

  if (isSkipped) {
    return (
      <div
        data-testid={`set-row-${set.clientId ?? set.setIndex}`}
        className="flex items-center justify-between p-3.5 rounded-2xl border border-slate-800 bg-slate-900/60 opacity-80 transition-all duration-150"
      >
        <div className="flex items-center gap-2.5">
          <span className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-black tabular-nums bg-slate-800 text-slate-500 border border-slate-700/60 line-through">
            {set.setIndex}
          </span>
          <div className="flex flex-col">
            <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-400">
              <span>{reasonConfig?.icon ?? '⏸️'}</span>
              <span>Skipped ({reasonConfig?.label ?? set.skipReason ?? 'Skipped'})</span>
            </span>
            {set.skipNote && (
              <span className="text-[11px] text-slate-500 italic truncate max-w-xs">
                {set.skipNote}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {onUnskip && (
            <button
              type="button"
              onClick={onUnskip}
              aria-label="Undo set skip"
              className="text-xs px-3 py-1.5 rounded-xl font-bold bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 min-h-[44px] flex items-center transition-colors active:scale-95"
            >
              Undo
            </button>
          )}
          <button
            type="button"
            onClick={onDelete}
            aria-label="Delete set"
            className="text-slate-500 hover:text-rose-400 p-2 min-h-[44px] min-w-[44px] flex items-center justify-center text-sm font-bold rounded-xl hover:bg-slate-800/60 transition-colors"
          >
            ✕
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid={`set-row-${set.clientId ?? set.setIndex}`}
      className={`flex flex-col gap-2.5 p-3.5 rounded-2xl border transition-all duration-150 ${
        set.isWarmup
          ? 'bg-amber-950/20 border-amber-500/30'
          : isCompleted
            ? 'bg-slate-850 border-emerald-500/40 shadow-sm'
            : 'bg-slate-900/90 border-slate-700/60'
      }`}
    >
      {/* Top row: Set index badge, Warmup toggle, Skip & Delete buttons */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span
            className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-black tabular-nums transition-colors duration-150 ${
              set.isWarmup
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                : isCompleted
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : 'bg-slate-800 text-slate-300 border border-slate-700'
            }`}
          >
            {set.setIndex}
          </span>
          <button
            type="button"
            aria-label={set.isWarmup ? 'Set as working' : 'Set as warmup'}
            onClick={() => onUpdate({ isWarmup: !set.isWarmup })}
            className={`text-xs px-3 py-1 rounded-full font-bold transition-all duration-150 min-h-[44px] flex items-center active:scale-95 ${
              set.isWarmup
                ? 'bg-amber-500 text-slate-950 shadow-sm'
                : 'bg-slate-800 text-slate-400 hover:text-slate-200 border border-slate-700/60'
            }`}
          >
            {set.isWarmup ? 'Warmup' : 'Working'}
          </button>
        </div>

        <div className="flex items-center gap-1">
          {onSkip && (
            <button
              type="button"
              onClick={onSkip}
              aria-label="Skip set"
              className="text-xs px-2.5 py-1 text-slate-400 hover:text-amber-300 rounded-xl min-h-[44px] flex items-center font-bold hover:bg-slate-800/60 transition-colors active:scale-95"
            >
              Skip
            </button>
          )}

          <button
            type="button"
            onClick={onDelete}
            aria-label="Delete set"
            className="text-slate-500 hover:text-rose-400 active:text-rose-500 p-2 min-h-[44px] min-w-[44px] flex items-center justify-center text-sm font-bold transition-colors duration-150 rounded-xl hover:bg-slate-800/60 active:scale-95"
          >
            ✕
          </button>
        </div>
      </div>

      {/* Steppers row: Load (kg) & Reps */}
      <div className="grid grid-cols-2 gap-3">
        {/* Load Stepper */}
        <div className="flex flex-col gap-1">
          <label className="text-[11px] font-bold text-slate-400 tracking-wider uppercase font-mono">
            Load (kg)
          </label>
          <div className="flex items-center bg-slate-950/90 rounded-xl border border-slate-700/80 overflow-hidden focus-within:border-amber-500/80 transition-colors duration-150 shadow-inner">
            <button
              type="button"
              aria-label="-2.5"
              onClick={() => handleStepLoad(-2.5)}
              className="px-2.5 py-2 text-xs font-black text-slate-300 hover:text-white hover:bg-slate-800 active:bg-slate-700 min-h-[44px] min-w-[44px] flex items-center justify-center transition-colors duration-150 select-none active:scale-95"
            >
              -2.5
            </button>
            <input
              type="number"
              step="0.5"
              inputMode="decimal"
              value={localLoad}
              onChange={(e) => handleLoadInput(e.target.value)}
              onBlur={handleLoadBlur}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleLoadBlur();
              }}
              className="w-full text-center bg-transparent text-slate-100 font-bold text-base tabular-nums focus:outline-none min-h-[44px] py-1 select-all"
              placeholder="0"
              style={{ fontSize: '16px' }}
            />
            <button
              type="button"
              aria-label="+2.5"
              onClick={() => handleStepLoad(2.5)}
              className="px-2.5 py-2 text-xs font-black text-slate-300 hover:text-white hover:bg-slate-800 active:bg-slate-700 min-h-[44px] min-w-[44px] flex items-center justify-center transition-colors duration-150 select-none active:scale-95"
            >
              +2.5
            </button>
          </div>
        </div>

        {/* Reps Stepper */}
        <div className="flex flex-col gap-1">
          <label className="text-[11px] font-bold text-slate-400 tracking-wider uppercase font-mono">
            Reps
          </label>
          <div className="flex items-center bg-slate-950/90 rounded-xl border border-slate-700/80 overflow-hidden focus-within:border-amber-500/80 transition-colors duration-150 shadow-inner">
            <button
              type="button"
              aria-label="-1"
              onClick={() => handleStepReps(-1)}
              className="px-2.5 py-2 text-sm font-black text-slate-300 hover:text-white hover:bg-slate-800 active:bg-slate-700 min-h-[44px] min-w-[44px] flex items-center justify-center transition-colors duration-150 select-none active:scale-95"
            >
              -1
            </button>
            <input
              type="number"
              inputMode="numeric"
              value={localReps}
              onChange={(e) => handleRepsInput(e.target.value)}
              onBlur={handleRepsBlur}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleRepsBlur();
              }}
              className="w-full text-center bg-transparent text-slate-100 font-bold text-base tabular-nums focus:outline-none min-h-[44px] py-1 select-all"
              placeholder="0"
              style={{ fontSize: '16px' }}
            />
            <button
              type="button"
              aria-label="+1"
              onClick={() => handleStepReps(1)}
              className="px-2.5 py-2 text-sm font-black text-slate-300 hover:text-white hover:bg-slate-800 active:bg-slate-700 min-h-[44px] min-w-[44px] flex items-center justify-center transition-colors duration-150 select-none active:scale-95"
            >
              +1
            </button>
          </div>
        </div>
      </div>

      {/* RIR Chips row */}
      <div className="flex flex-col gap-1 mt-0.5">
        <label className="text-[11px] font-bold text-slate-400 tracking-wider uppercase font-mono">
          RIR (Reps in Reserve)
        </label>
        <div className="flex items-center gap-2">
          {RIR_OPTIONS.map((rir) => {
            const isSelected = set.rir === rir;
            return (
              <button
                key={rir}
                type="button"
                aria-pressed={isSelected}
                onClick={() => handleRirSelect(rir)}
                className={`flex-1 py-2 text-xs font-black tabular-nums rounded-xl transition-all duration-150 min-h-[44px] flex items-center justify-center select-none active:scale-95 ${
                  isSelected
                    ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white border border-slate-700/60'
                }`}
              >
                {rir}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

SetRowComponent.displayName = 'SetRow';
export const SetRow = React.memo(SetRowComponent);
