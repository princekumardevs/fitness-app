import React from 'react';
import type { VolumeSummary } from '@fitness-app/shared';
import { CardSkeleton } from './ui/index.ts';

interface VolumeViewProps {
  summary: VolumeSummary | null;
  selectedWeek: string;
  onPrevWeek: () => void;
  onNextWeek: () => void;
  onCurrentWeek: () => void;
  isLoading?: boolean;
}

export const VolumeView: React.FC<VolumeViewProps> = ({
  summary,
  selectedWeek,
  onPrevWeek,
  onNextWeek,
  onCurrentWeek,
  isLoading = false,
}) => {
  const weekStart = summary?.weekStart ?? selectedWeek;
  const weekEnd = summary?.weekEnd ?? selectedWeek;
  const totalHardSets = summary?.totalHardSets ?? 0;
  const muscles = summary?.muscles ?? [];

  return (
    <div className="flex flex-col gap-5 w-full max-w-xl mx-auto pb-24 animate-in fade-in duration-150">
      {/* Page header */}
      <header className="flex flex-col gap-1">
        <span className="text-xs font-black tracking-widest text-amber-400/90 uppercase font-mono">
          Training Load
        </span>
        <h1 className="text-2xl md:text-3xl font-black text-slate-100 tracking-tight">
          Weekly Volume
        </h1>
      </header>

      {/* Week navigator */}
      <div className="flex items-center justify-between bg-slate-900/90 border border-slate-800 rounded-2xl p-2 shadow-inner">
        <button
          type="button"
          onClick={onPrevWeek}
          aria-label="Previous Week"
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-slate-800/70 active:scale-95 transition text-lg font-bold"
        >
          ←
        </button>

        <div className="flex flex-col items-center gap-0.5">
          <span className="text-[10px] font-black text-amber-400/80 uppercase tracking-widest font-mono">
            Weekly Volume
          </span>
          <span className="text-xs font-bold text-slate-300 tabular-nums font-mono">
            {weekStart} – {weekEnd}
          </span>
        </div>

        <button
          type="button"
          onClick={onNextWeek}
          aria-label="Next Week"
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-slate-800/70 active:scale-95 transition text-lg font-bold"
        >
          →
        </button>
      </div>

      {/* Summary row */}
      <div className="flex items-center justify-between px-1">
        <button
          type="button"
          onClick={onCurrentWeek}
          aria-label="Go to this week"
          className="text-xs font-bold text-amber-400 hover:text-amber-300 min-h-[44px] flex items-center gap-1 transition-colors active:scale-95"
        >
          ↻ This Week
        </button>

        <div className="flex items-center gap-1.5 text-xs bg-slate-900/80 border border-slate-800 px-3 py-2 rounded-xl">
          <span className="font-black text-amber-400 text-base tabular-nums font-mono">{totalHardSets}</span>
          <span className="text-slate-400">Total Hard Sets</span>
        </div>
      </div>

      {/* Muscle volume cards */}
      {isLoading ? (
        <div className="flex flex-col gap-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <CardSkeleton key={i} className="h-16" />
          ))}
        </div>
      ) : muscles.length === 0 ? (
        <div className="flex flex-col items-center justify-center p-12 text-center gap-3 bg-slate-900/60 border border-slate-800 rounded-2xl">
          <span className="text-3xl">📊</span>
          <p className="text-sm font-bold text-slate-300">No sessions this week</p>
          <p className="text-xs text-slate-500">Complete a workout to see your volume breakdown.</p>
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          {muscles.map((item) => {
            const percent = Math.min(100, Math.round((item.hardSets / (item.targetMax || 1)) * 100));
            const isOptimal = item.status === 'optimal';
            const isAbove = item.status === 'above';

            return (
              <div
                key={item.muscle}
                className={`flex flex-col gap-2.5 p-4 rounded-2xl border transition-colors ${
                  isOptimal
                    ? 'bg-emerald-950/20 border-emerald-500/25'
                    : isAbove
                    ? 'bg-amber-950/20 border-amber-500/25'
                    : 'bg-slate-900/60 border-slate-800/80'
                }`}
              >
                {/* Label row */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-100 capitalize">{item.muscle}</span>
                    {isOptimal && (
                      <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300">
                        Optimal 🎯
                      </span>
                    )}
                    {isAbove && (
                      <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300">
                        Above
                      </span>
                    )}
                    {!isOptimal && !isAbove && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-800 border border-slate-700/60 text-slate-400">
                        Below
                      </span>
                    )}
                  </div>

                  <span className="text-xs font-black font-mono tabular-nums text-slate-300">
                    {item.hardSets}
                    <span className="text-slate-500 font-normal"> / {item.targetMin}–{item.targetMax}</span>
                  </span>
                </div>

                {/* Progress bar */}
                <div className="w-full bg-slate-950/80 rounded-full h-2 overflow-hidden">
                  <div
                    style={{ width: `${percent}%` }}
                    className={`h-full rounded-full transition-all duration-500 ${
                      isOptimal
                        ? 'bg-emerald-500'
                        : isAbove
                        ? 'bg-amber-500'
                        : 'bg-slate-600'
                    }`}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
