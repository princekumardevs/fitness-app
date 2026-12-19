import { type IPlanDay, getTodayDateIST, extraMuscles, isSkill } from '@fitness-app/shared';
import { CATALOG_EXERCISES } from '../constants/exercises.ts';
import React, { useState } from 'react';
import type { VolumeSummary, EffortAndBalanceSummary } from '@fitness-app/shared';
import { CardSkeleton } from './ui/index.ts';
import { EffortShareCard } from './EffortShareCard.tsx';
import { BalanceRatiosCard } from './BalanceRatiosCard.tsx';

// Saved PPL exercises outside the selectable catalog. Match the plan's primary muscles.
const planMuscles: Record<string, string> = {
  'deficit-push-up': 'chest',
  'db-skullcrusher': 'triceps',
  'one-arm-db-row': 'lats',
  'db-pullover': 'lats',
  'rear-delt-raise': 'rear delts',
  'incline-style-db-curl': 'biceps',
  'two-arm-bent-over-db-row': 'lats',
  'paused-single-arm-row': 'lats',
  'db-shrug': 'traps',
  'standing-db-curl': 'biceps',
  'reverse-curl': 'forearms',
  'heel-elevated-goblet-squat': 'quads',
  'sissy-squat': 'quads',
  'single-leg-calf-raise': 'calves',
  'lying-leg-raise': 'abs',
  'weighted-crunch': 'abs',
  'staggered-rdl': 'hamstrings',
  'sliding-leg-curl': 'hamstrings',
  'db-hip-thrust': 'glutes',
};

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
    if (day.kind === 'rest' || (day.program === 'hybrid' && day.key === 'D6')) continue;
    for (const item of day.items) {
      if (item.skill || isSkill(item.exercise)) continue;
      const muscle =
        CATALOG_EXERCISES.find((e) => e.slug === item.exercise)?.primaryMuscle ??
        extraMuscles[item.exercise] ??
        planMuscles[item.exercise] ??
        'Unclassified';
      if (muscle) scheduled.set(muscle, (scheduled.get(muscle) ?? 0) + item.sets);
    }
  }
  const fourWeekSummary = effortAndBalance?.fourWeekVolume;
  const fourWeekMuscles = fourWeekSummary?.muscles ?? [];
  const fourWeekTotalSets = fourWeekSummary?.totalHardSets ?? 0;

  return (
    <div className="flex flex-col gap-3 w-full max-w-xl mx-auto">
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
          <span className="text-sm font-semibold text-center">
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
      <div className="switcher">
        {(['weekly', 'rolling4'] as const).map((w) => (
          <button
            key={w}
            aria-pressed={volumeWindow === w}
            aria-label={w === 'weekly' ? 'Show weekly volume' : 'Last 4 weeks'}
            onClick={() => setVolumeWindow(w)}
          >
            {w === 'weekly' ? 'Week' : 'Last 4 weeks'}
          </button>
        ))}
      </div>{' '}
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
      {volumeWindow === 'weekly' && (
        <>
          <p className="text-sm text-muted">
            {partial ? 'Week in progress' : 'Completed week'} · Reference ranges are estimates.
          </p>
          {scheduled.size > 0 && (
            <details className="panel" open>
              <summary>Hard sets vs. plan</summary>
              <p className="text-sm">
                Hard sets logged / strength sets planned. Excludes skill work and optional practice.
              </p>
              {Array.from(scheduled, ([m, n]) => (
                <div
                  key={m}
                  className="flex justify-between capitalize border-t border-border py-2 text-sm"
                >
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
      {effortAndBalance && (
        <details className="panel">
          <summary>Effort and movement balance</summary>
          {fourWeekSummary && (
            <h3 className="text-sm font-semibold">
              Effort and balance · {fourWeekSummary.windowStart} – {fourWeekSummary.windowEnd} ·{' '}
              {fourWeekTotalSets} hard sets ({(fourWeekTotalSets / 4).toFixed(1)}/wk)
            </h3>
          )}
          <EffortShareCard effortShare={effortAndBalance.effortShare} />

          {/* Movement Balance Ratios */}
          <BalanceRatiosCard balanceRatios={effortAndBalance.balanceRatios} />
        </details>
      )}
      {onNavigateToCoach && (
        <button
          className="menu-row"
          onClick={() => onNavigateToCoach('How balanced is my training volume?')}
        >
          Ask Coach about volume <span aria-hidden="true">›</span>
        </button>
      )}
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
                <div key={item.muscle} className="flex flex-col gap-2 py-3 border-b border-border">
                  <div className="flex flex-wrap gap-2 items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-primary capitalize">
                        {item.muscle}
                      </span>
                      {isOptimal && (
                        <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full bg-surface-raised border border-border text-primary">
                          Optimal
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
              <div key={item.muscle} className="flex flex-col gap-2 py-3 border-b border-border">
                <div className="flex flex-wrap gap-2 items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-primary capitalize">
                      {item.muscle}
                    </span>
                    {isOptimal && (
                      <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full bg-surface-raised border border-border text-primary">
                        Optimal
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
