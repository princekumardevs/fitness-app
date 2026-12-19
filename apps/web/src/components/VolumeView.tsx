import { type IPlanDay, getTodayDateIST, extraMuscles, isSkill } from '@fitness-app/shared';
import { CATALOG_EXERCISES } from '../constants/exercises.ts';
import React, { useState } from 'react';
import type { VolumeSummary, EffortAndBalanceSummary } from '@fitness-app/shared';
import { CardSkeleton } from './ui/index.ts';
import { EffortShareCard } from './EffortShareCard.tsx';
import { BalanceRatiosCard } from './BalanceRatiosCard.tsx';

interface VolumeViewProps {
  plan?: IPlanDay[];
  summary: VolumeSummary | null;
  selectedWeek: string;
  onPrevWeek: () => void;
  onNextWeek: () => void;
  onCurrentWeek: () => void;
  isLoading?: boolean;
  effortAndBalance?: EffortAndBalanceSummary | null;
  onNavigateToCoach?: (prefill?: string) => void;
}

export const VolumeView: React.FC<VolumeViewProps> = ({
  plan,
  summary,
  selectedWeek,
  onPrevWeek,
  onNextWeek,
  onCurrentWeek,
  isLoading = false,
  effortAndBalance = null,
  onNavigateToCoach,
}) => {
  const [volumeWindow, setVolumeWindow] = useState<'weekly' | 'rolling4'>('weekly');

  const weekStart = summary?.weekStart ?? selectedWeek;
  const weekEnd = summary?.weekEnd ?? selectedWeek;
  const totalHardSets = summary?.totalHardSets ?? 0;
  const weeklyMuscles = summary?.muscles ?? [];

  const partial = weekEnd >= getTodayDateIST();
  const scheduled = new Map<string, number>();
  for (const day of plan ?? []) {
    if (day.kind === 'rest' || (day.program && day.key === 'D6')) continue;
    for (const item of day.items) {
      if (item.skill || isSkill(item.exercise)) continue;
      const muscle =
        CATALOG_EXERCISES.find((e) => e.slug === item.exercise)?.primaryMuscle ??
        extraMuscles[item.exercise];
      if (muscle) scheduled.set(muscle, (scheduled.get(muscle) ?? 0) + item.sets);
    }
  }
  const fourWeekSummary = effortAndBalance?.fourWeekVolume;
  const fourWeekMuscles = fourWeekSummary?.muscles ?? [];
  const fourWeekTotalSets = fourWeekSummary?.totalHardSets ?? 0;

  return (
    <div className="flex flex-col gap-5 w-full max-w-xl mx-auto pb-24">
      {/* Page header */}
      <header className="flex flex-col gap-1">
        <span className="text-xs font-semibold tracking-wider text-muted uppercase font-mono">
          Training Load &amp; Balance
        </span>
        <h1 className="text-2xl md:text-3xl font-bold text-primary tracking-tight">
          Volume &amp; Effort
        </h1>
      </header>

      {/* AI Coach Banner */}
      {onNavigateToCoach && (
        <div className="p-3.5 rounded-lg border border-border bg-surface-raised flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="text-2xl" aria-hidden="true">
              🤖
            </span>
            <div className="flex flex-col">
              <span className="text-xs font-semibold text-primary">AI Coach Chat</span>
              <span className="text-[11px] text-muted">
                Ask questions about your volume, recovery &amp; progression
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigateToCoach()}
            className="px-3.5 py-1.5 rounded-md text-xs font-semibold bg-primary text-on-primary hover:opacity-90 active:scale-95 transition-all"
          >
            Chat
          </button>
        </div>
      )}

      {/* Week navigator */}
      <div className="flex items-center justify-between bg-surface border border-border rounded-lg p-2">
        <button
          type="button"
          onClick={onPrevWeek}
          aria-label="Previous Week"
          className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-md text-muted hover:text-primary hover:bg-surface-raised active:scale-95 transition text-base font-bold"
        >
          ←
        </button>

        <div className="flex flex-col items-center gap-0.5">
          <span className="text-[10px] font-semibold text-muted uppercase tracking-wider font-mono">
            Weekly Volume
          </span>
          <span className="text-xs font-semibold text-primary tabular-nums font-mono truncate max-w-[180px] text-center">
            {weekStart} – {weekEnd}
          </span>
        </div>

        <button
          type="button"
          disabled={partial}
          onClick={onNextWeek}
          aria-label="Next Week"
          className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-md text-muted hover:text-primary hover:bg-surface-raised active:scale-95 transition text-base font-bold"
        >
          →
        </button>
      </div>

      {volumeWindow === 'weekly' && (
        <>
          <p>
            {partial ? 'Week in progress' : 'Completed week'} · Generic ranges are references only.
          </p>
          {scheduled.size > 0 && (
            <details open>
              <summary>Hard sets logged / scheduled sets</summary>
              <p className="text-sm">
                Plan preview excludes optional practice. Not every scheduled set requires low RIR.
              </p>
              {Array.from(scheduled, ([m, n]) => (
                <div key={m} className="flex justify-between capitalize py-1">
                  <span>{m}</span>
                  <span>
                    {weeklyMuscles.find((x) => x.muscle === m)?.hardSets ?? (summary ? 0 : '–')} /{' '}
                    {n}
                  </span>
                </div>
              ))}
            </details>
          )}
        </>
      )}
      {fourWeekSummary && (
        <h3 className="text-sm font-semibold">
          Effort and balance · {fourWeekSummary.windowStart} – {fourWeekSummary.windowEnd} ·{' '}
          {fourWeekTotalSets} hard sets ({(fourWeekTotalSets / 4).toFixed(1)}/wk)
        </h3>
      )}
      {effortAndBalance && <EffortShareCard effortShare={effortAndBalance.effortShare} />}

      {/* Movement Balance Ratios */}
      {effortAndBalance && <BalanceRatiosCard balanceRatios={effortAndBalance.balanceRatios} />}

      {/* 1-Week vs 4-Week Rolling Volume Selector */}
      <div className="flex items-center justify-between p-1 bg-surface-raised rounded-md border border-border">
        <button
          type="button"
          onClick={() => setVolumeWindow('weekly')}
          aria-label="Show weekly volume"
          className={`flex-1 min-h-[44px] py-2 px-3 text-xs font-semibold rounded-md transition-colors ${
            volumeWindow === 'weekly'
              ? 'bg-primary text-on-primary'
              : 'text-muted hover:text-primary'
          }`}
        >
          Week ({weekStart.slice(5)})
        </button>
        <button
          type="button"
          onClick={() => setVolumeWindow('rolling4')}
          className={`flex-1 min-h-[44px] py-2 px-3 text-xs font-semibold rounded-md transition-colors ${
            volumeWindow === 'rolling4'
              ? 'bg-primary text-on-primary'
              : 'text-muted hover:text-primary'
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
          className="text-xs font-mono font-medium text-muted hover:text-primary min-h-[44px] flex items-center gap-1 transition-colors"
        >
          ↻ This Week
        </button>

        <div className="flex items-center gap-1.5 text-xs bg-surface border border-border px-3 py-2 rounded-md font-mono">
          <span className="font-bold text-primary text-base tabular-nums">
            {volumeWindow === 'weekly'
              ? summary
                ? totalHardSets
                : '—'
              : fourWeekSummary
                ? fourWeekTotalSets
                : '—'}
          </span>
          <span className="text-muted">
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
          <div className="flex flex-col items-center justify-center p-12 text-center gap-3 bg-surface border border-border rounded-lg">
            <span className="text-3xl" aria-hidden="true">
              📊
            </span>
            <p className="text-sm font-semibold text-primary">No sessions this week</p>
            <p className="text-xs text-muted">Complete a workout to see your volume breakdown.</p>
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
                  className="flex flex-col gap-2.5 p-4 rounded-lg border border-border bg-surface"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-primary capitalize">
                        {item.muscle}
                      </span>
                      {isOptimal && (
                        <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full bg-surface-raised border border-border text-primary">
                          Optimal 🎯
                        </span>
                      )}
                      {isAbove && (
                        <span className="text-[10px] font-mono font-medium px-2 py-0.5 rounded-full bg-surface-raised border border-border text-muted">
                          Above
                        </span>
                      )}
                      {!partial && !plan?.some((d) => d.program) && item.status === 'below' && (
                        <span className="text-[10px] font-mono font-medium px-2 py-0.5 rounded-full bg-surface-raised border border-border text-muted">
                          Below
                        </span>
                      )}
                    </div>

                    <span className="text-xs font-semibold font-mono tabular-nums text-primary">
                      {item.hardSets}
                      {item.status === 'unrated' ? (
                        <span className="text-muted font-normal"> No target</span>
                      ) : (
                        <span className="text-muted font-normal">
                          {' '}
                          / {item.targetMin}–{item.targetMax}
                        </span>
                      )}
                    </span>
                  </div>

                  {item.status !== 'unrated' && (
                    <div className="w-full bg-surface-raised rounded-full h-1.5 overflow-hidden">
                      <div
                        style={{ width: `${percent}%` }}
                        className="h-full rounded-full transition-all duration-300 bg-primary"
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )
      ) : (
        /* 4-Week Rolling Volume */
        <div className="flex flex-col gap-2.5">
          <div className="px-1 text-xs text-muted font-mono">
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
                className="flex flex-col gap-2.5 p-4 rounded-lg border border-border bg-surface"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-primary capitalize">
                      {item.muscle}
                    </span>
                    {isOptimal && (
                      <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full bg-surface-raised border border-border text-primary">
                        Optimal 🎯
                      </span>
                    )}
                    {isAbove && (
                      <span className="text-[10px] font-mono font-medium px-2 py-0.5 rounded-full bg-surface-raised border border-border text-muted">
                        Above
                      </span>
                    )}
                    {!partial && !plan?.some((d) => d.program) && item.status === 'below' && (
                      <span className="text-[10px] font-mono font-medium px-2 py-0.5 rounded-full bg-surface-raised border border-border text-muted">
                        Below
                      </span>
                    )}
                  </div>

                  <span className="text-xs font-semibold font-mono tabular-nums text-primary">
                    {item.fourWeekTotal} sets{' '}
                    <span className="text-primary font-medium font-mono">
                      ({item.weeklyAverage}/wk)
                    </span>
                    {item.status === 'unrated' ? (
                      <span className="text-muted font-normal"> No target</span>
                    ) : (
                      <span className="text-muted font-normal">
                        {' '}
                        / {item.targetWeeklyMin}–{item.targetWeeklyMax}
                      </span>
                    )}
                  </span>
                </div>

                {item.status !== 'unrated' && (
                  <div className="w-full bg-surface-raised rounded-full h-1.5 overflow-hidden">
                    <div
                      style={{ width: `${percent}%` }}
                      className="h-full rounded-full transition-all duration-300 bg-primary"
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
