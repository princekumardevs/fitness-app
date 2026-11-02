import React from 'react';
import type { VolumeSummary } from '@fitness-app/shared';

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
    <div className="flex flex-col gap-5 w-full max-w-md mx-auto pb-24">
      {/* Week Navigator */}
      <div className="flex items-center justify-between bg-slate-800/90 border border-slate-700/80 rounded-2xl p-2.5 shadow-sm">
        <button
          type="button"
          onClick={onPrevWeek}
          aria-label="Previous Week"
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-slate-700 transition"
        >
          ‹
        </button>

        <div className="flex flex-col items-center">
          <span className="text-[11px] font-bold text-indigo-400 uppercase tracking-wider">
            Weekly Volume
          </span>
          <span className="text-xs font-semibold text-slate-200">
            {weekStart} – {weekEnd}
          </span>
        </div>

        <button
          type="button"
          onClick={onNextWeek}
          aria-label="Next Week"
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-slate-700 transition"
        >
          ›
        </button>
      </div>

      {/* Week Reset & Summary Stat */}
      <div className="flex items-center justify-between px-1">
        <button
          type="button"
          onClick={onCurrentWeek}
          aria-label="This Week"
          className="text-xs font-bold text-indigo-400 hover:text-indigo-300 min-h-[44px] flex items-center"
        >
          ↻ This Week
        </button>

        <div className="flex items-center gap-1.5 text-xs text-slate-300 bg-slate-800/80 border border-slate-700 px-3 py-1.5 rounded-xl">
          <span className="font-black text-indigo-400 text-sm">{totalHardSets}</span>
          <span className="text-slate-400">Total Hard Sets</span>
        </div>
      </div>

      {/* Muscle Volume Cards */}
      {isLoading ? (
        <div className="flex items-center justify-center py-12 text-xs text-slate-400">
          Loading volume insights...
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {muscles.map((item) => {
            // Calculate fill percentage relative to targetMax
            const percent = Math.min(100, Math.round((item.hardSets / (item.targetMax || 1)) * 100));

            const isOptimal = item.status === 'optimal';
            const isAbove = item.status === 'above';

            return (
              <div
                key={item.muscle}
                className={`flex flex-col gap-2 p-3.5 rounded-2xl border transition shadow-sm ${
                  isOptimal
                    ? 'bg-slate-800/90 border-emerald-500/40'
                    : isAbove
                    ? 'bg-slate-800/90 border-indigo-500/40'
                    : 'bg-slate-800/70 border-slate-700/60'
                }`}
              >
                {/* Title & Stats */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-100 capitalize">
                      {item.muscle}
                    </span>
                    {isOptimal && (
                      <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-emerald-950/80 border border-emerald-500/50 text-emerald-300">
                        Optimal 🎯
                      </span>
                    )}
                    {isAbove && (
                      <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-indigo-950/80 border border-indigo-500/50 text-indigo-300">
                        Above
                      </span>
                    )}
                    {!isOptimal && !isAbove && (
                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-700 text-slate-300">
                        Below
                      </span>
                    )}
                  </div>

                  <span className="text-xs font-mono font-semibold text-slate-300">
                    {item.hardSets} / {item.targetMin}–{item.targetMax} sets
                  </span>
                </div>

                {/* Visual Progress Bar Track */}
                <div className="w-full bg-slate-900 rounded-full h-2.5 overflow-hidden border border-slate-700/60 flex">
                  <div
                    style={{ width: `${percent}%` }}
                    className={`h-full rounded-full transition-all duration-300 ${
                      isOptimal
                        ? 'bg-emerald-500'
                        : isAbove
                        ? 'bg-indigo-500'
                        : 'bg-amber-500/80'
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

