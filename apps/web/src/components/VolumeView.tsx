import React, { useState } from 'react';
import type { VolumeSummary, EffortAndBalanceSummary } from '@fitness-app/shared';
import { CardSkeleton } from './ui/index.ts';
import { EffortShareCard } from './EffortShareCard.tsx';
import { BalanceRatiosCard } from './BalanceRatiosCard.tsx';

interface VolumeViewProps {
  summary: VolumeSummary | null;
  selectedWeek: string;
  onPrevWeek: () => void;
  onNextWeek: () => void;
  onCurrentWeek: () => void;
  isLoading?: boolean;
  effortAndBalance?: EffortAndBalanceSummary | null;
}

export const VolumeView: React.FC<VolumeViewProps> = ({
  summary,
  selectedWeek,
  onPrevWeek,
  onNextWeek,
  onCurrentWeek,
  isLoading = false,
  effortAndBalance = null,
}) => {
  const [volumeWindow, setVolumeWindow] = useState<'weekly' | 'rolling4'>('weekly');

  const weekStart = summary?.weekStart ?? selectedWeek;
  const weekEnd = summary?.weekEnd ?? selectedWeek;
  const totalHardSets = summary?.totalHardSets ?? 0;
  const weeklyMuscles = summary?.muscles ?? [];

  const fourWeekSummary = effortAndBalance?.fourWeekVolume;
  const fourWeekMuscles = fourWeekSummary?.muscles ?? [];
  const fourWeekTotalSets = fourWeekSummary?.totalHardSets ?? 0;

  return (
    <div className="flex flex-col gap-5 w-full max-w-xl mx-auto pb-24 animate-in fade-in duration-150">
      {/* Page header */}
      <header className="flex flex-col gap-1">
        <span className="text-xs font-black tracking-widest text-amber-400/90 uppercase font-mono">
          Training Load &amp; Balance
        </span>
        <h1 className="text-2xl md:text-3xl font-black text-slate-100 tracking-tight">
          Volume &amp; Effort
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

      {/* Batch C: Effort Quality Card (Share of hard sets at RIR 0-2) */}
      {effortAndBalance && <EffortShareCard effortShare={effortAndBalance.effortShare} />}

      {/* Batch C: Movement Balance Ratios (Push/Pull & Quad/Hamstring) */}
      {effortAndBalance && <BalanceRatiosCard balanceRatios={effortAndBalance.balanceRatios} />}

      {/* 1-Week vs 4-Week Rolling Volume Selector */}
      <div className="flex items-center justify-between p-1 bg-slate-950/80 rounded-2xl border border-slate-800">
        <button
          type="button"
          onClick={() => setVolumeWindow('weekly')}
          aria-label="Show weekly volume"
          className={`flex-1 min-h-[40px] py-2 px-3 text-xs font-bold rounded-xl transition-all ${
            volumeWindow === 'weekly'
              ? 'bg-amber-500 text-slate-950 font-black shadow-md shadow-amber-500/20'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          This Week ({weekStart.slice(5)})
        </button>
        <button
          type="button"
          onClick={() => setVolumeWindow('rolling4')}
          className={`flex-1 min-h-[40px] py-2 px-3 text-xs font-bold rounded-xl transition-all ${
            volumeWindow === 'rolling4'
              ? 'bg-amber-500 text-slate-950 font-black shadow-md shadow-amber-500/20'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          4-Week Rolling Total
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
          <span className="font-black text-amber-400 text-base tabular-nums font-mono">
            {volumeWindow === 'weekly' ? totalHardSets : fourWeekTotalSets}
          </span>
          <span className="text-slate-400">
            {volumeWindow === 'weekly' ? 'Total Hard Sets' : '4-Wk Hard Sets'}
          </span>
        </div>
      </div>

      {/* Muscle volume cards */}
      {isLoading ? (
        <div className="flex flex-col gap-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <CardSkeleton key={i} className="h-16" />
          ))}
        </div>
      ) : volumeWindow === 'weekly' ? (
        weeklyMuscles.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-12 text-center gap-3 bg-slate-900/60 border border-slate-800 rounded-2xl">
            <span className="text-3xl">📊</span>
            <p className="text-sm font-bold text-slate-300">No sessions this week</p>
            <p className="text-xs text-slate-500">
              Complete a workout to see your volume breakdown.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            {weeklyMuscles.map((item) => {
              const percent = Math.min(
                100,
                Math.round((item.hardSets / (item.targetMax || 1)) * 100),
              );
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
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-slate-100 capitalize">
                        {item.muscle}
                      </span>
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
                      <span className="text-slate-500 font-normal">
                        {' '}
                        / {item.targetMin}–{item.targetMax}
                      </span>
                    </span>
                  </div>

                  <div className="w-full bg-slate-950/80 rounded-full h-2 overflow-hidden">
                    <div
                      style={{ width: `${percent}%` }}
                      className={`h-full rounded-full transition-all duration-500 ${
                        isOptimal ? 'bg-emerald-500' : isAbove ? 'bg-amber-500' : 'bg-slate-600'
                      }`}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
        /* 4-Week Rolling Volume */
        <div className="flex flex-col gap-2.5">
          <div className="px-1 text-[11px] text-slate-400 font-mono">
            4-Week Window: {fourWeekSummary?.windowStart} – {fourWeekSummary?.windowEnd} (Avg/wk vs
            Target)
          </div>
          {fourWeekMuscles.map((item) => {
            const percent = Math.min(
              100,
              Math.round((item.weeklyAverage / (item.targetWeeklyMax || 1)) * 100),
            );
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
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-100 capitalize">
                      {item.muscle}
                    </span>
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
                    {item.fourWeekTotal} sets{' '}
                    <span className="text-amber-400 font-bold">({item.weeklyAverage}/wk)</span>
                    <span className="text-slate-500 font-normal">
                      {' '}
                      / {item.targetWeeklyMin}–{item.targetWeeklyMax}
                    </span>
                  </span>
                </div>

                <div className="w-full bg-slate-950/80 rounded-full h-2 overflow-hidden">
                  <div
                    style={{ width: `${percent}%` }}
                    className={`h-full rounded-full transition-all duration-500 ${
                      isOptimal ? 'bg-emerald-500' : isAbove ? 'bg-amber-500' : 'bg-slate-600'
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
