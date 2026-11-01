import React from 'react';
import type { ISetLog } from '@fitness-app/shared';

interface SetRowProps {
  set: ISetLog;
  onUpdate: (updated: Partial<ISetLog>) => void;
  onDelete: () => void;
  onLogged?: () => void;
}

const RIR_OPTIONS = [0, 1, 2, 3] as const;

export const SetRow: React.FC<SetRowProps> = ({ set, onUpdate, onDelete, onLogged }) => {
  const currentLoad = set.load ?? 0;
  const currentReps = set.reps ?? 0;

  const handleLoadChange = (newLoad: number) => {
    const rounded = Math.max(0, Math.round(newLoad * 10) / 10);
    onUpdate({ load: rounded });
  };

  const handleRepsChange = (newReps: number) => {
    const val = Math.max(0, Math.floor(newReps));
    onUpdate({ reps: val });
  };

  const handleRirSelect = (rir: number) => {
    onUpdate({ rir });
    if (onLogged) {
      onLogged();
    }
  };

  return (
    <div
      className={`flex flex-col gap-2 p-3 rounded-xl border transition ${
        set.isWarmup
          ? 'bg-amber-950/20 border-amber-800/40'
          : 'bg-slate-900/80 border-slate-800'
      }`}
    >
      {/* Top row: Set index badge, Warmup toggle, Delete button */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span
            className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold ${
              set.isWarmup
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                : 'bg-indigo-600/20 text-indigo-300 border border-indigo-500/30'
            }`}
          >
            {set.setIndex}
          </span>
          <button
            type="button"
            aria-label={set.isWarmup ? 'Set as working' : 'Set as warmup'}
            onClick={() => onUpdate({ isWarmup: !set.isWarmup })}
            className={`text-xs px-2.5 py-1 rounded-full font-medium transition min-h-[36px] flex items-center ${
              set.isWarmup
                ? 'bg-amber-500 text-slate-950 font-bold'
                : 'bg-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            {set.isWarmup ? 'Warmup' : 'Working'}
          </button>
        </div>

        <button
          type="button"
          onClick={onDelete}
          aria-label="Delete set"
          className="text-slate-500 hover:text-rose-400 p-2 min-h-[44px] min-w-[44px] flex items-center justify-center text-sm font-semibold transition"
        >
          ✕
        </button>
      </div>

      {/* Steppers row: Load (kg) & Reps */}
      <div className="grid grid-cols-2 gap-3">
        {/* Load Stepper */}
        <div className="flex flex-col gap-1">
          <label className="text-[11px] font-semibold text-slate-400 tracking-wider uppercase">
            Load (kg)
          </label>
          <div className="flex items-center bg-slate-950/90 rounded-lg border border-slate-700/80 overflow-hidden">
            <button
              type="button"
              aria-label="-2.5"
              onClick={() => handleLoadChange(currentLoad - 2.5)}
              className="px-2.5 py-2 text-xs font-bold text-slate-300 hover:bg-slate-800 active:bg-slate-700 min-h-[44px] min-w-[36px] flex items-center justify-center transition"
            >
              -2.5
            </button>
            <input
              type="number"
              step="0.5"
              value={set.load ?? ''}
              onChange={(e) => handleLoadChange(parseFloat(e.target.value) || 0)}
              className="w-full text-center bg-transparent text-slate-100 font-bold text-sm focus:outline-none min-h-[44px]"
              placeholder="0"
            />
            <button
              type="button"
              aria-label="+2.5"
              onClick={() => handleLoadChange(currentLoad + 2.5)}
              className="px-2.5 py-2 text-xs font-bold text-slate-300 hover:bg-slate-800 active:bg-slate-700 min-h-[44px] min-w-[36px] flex items-center justify-center transition"
            >
              +2.5
            </button>
          </div>
        </div>

        {/* Reps Stepper */}
        <div className="flex flex-col gap-1">
          <label className="text-[11px] font-semibold text-slate-400 tracking-wider uppercase">
            Reps
          </label>
          <div className="flex items-center bg-slate-950/90 rounded-lg border border-slate-700/80 overflow-hidden">
            <button
              type="button"
              aria-label="-1"
              onClick={() => handleRepsChange(currentReps - 1)}
              className="px-2.5 py-2 text-sm font-bold text-slate-300 hover:bg-slate-800 active:bg-slate-700 min-h-[44px] min-w-[36px] flex items-center justify-center transition"
            >
              -1
            </button>
            <input
              type="number"
              value={set.reps ?? ''}
              onChange={(e) => handleRepsChange(parseInt(e.target.value, 10) || 0)}
              className="w-full text-center bg-transparent text-slate-100 font-bold text-sm focus:outline-none min-h-[44px]"
              placeholder="0"
            />
            <button
              type="button"
              aria-label="+1"
              onClick={() => handleRepsChange(currentReps + 1)}
              className="px-2.5 py-2 text-sm font-bold text-slate-300 hover:bg-slate-800 active:bg-slate-700 min-h-[44px] min-w-[36px] flex items-center justify-center transition"
            >
              +1
            </button>
          </div>
        </div>
      </div>

      {/* RIR Chips row */}
      <div className="flex flex-col gap-1 mt-1">
        <label className="text-[11px] font-semibold text-slate-400 tracking-wider uppercase">
          RIR (Reps in Reserve)
        </label>
        <div className="flex items-center gap-1.5">
          {RIR_OPTIONS.map((rir) => {
            const isSelected = set.rir === rir;
            const label = rir === 3 ? '3+' : rir.toString();
            return (
              <button
                key={rir}
                type="button"
                onClick={() => handleRirSelect(rir)}
                className={`flex-1 min-h-[44px] py-1.5 rounded-lg text-xs font-bold transition flex items-center justify-center ${
                  isSelected
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700/70 border border-slate-700/60'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
