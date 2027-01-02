import {
  type IPlanDay,
  getTodayDateIST,
  gymIntro,
  isSkill,
  getWeekRange,
  shiftDateIST,
  exerciseName,
  type MuscleVolume,
} from '@fitness-app/shared';
import React, { useState } from 'react';
import type { VolumeSummary, EffortAndBalanceSummary } from '@fitness-app/shared';
import { CardSkeleton } from './ui/index.ts';
import { EffortShareCard } from './EffortShareCard.tsx';
import { BalanceRatiosCard } from './BalanceRatiosCard.tsx';
import { useActivity } from '../db/activity.ts';
import {
  fallbackMuscles as fallback,
  muscleActivity,
  type MuscleActivity,
} from '../muscleActivity.ts';
import { MuscleMap } from './MuscleMap.tsx';

interface VolumeViewProps {
  activity?: MuscleActivity;
  retry?: () => void;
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

export function ActivityVolume({
  today,
  ...props
}: Omit<VolumeViewProps, 'summary'> & { today: string }) {
  const { weekStart, weekEnd } = getWeekRange(props.selectedWeek);
  const { data, isLoading, isError, refetch } = useActivity({
    scope: 'range',
    from: shiftDateIST(weekStart, -77),
    to: weekEnd < today ? weekEnd : today,
  });
  const activity =
    data && !isError ? muscleActivity(data, props.selectedWeek, today, fallback) : undefined;
  return (
    <VolumeView
      {...props}
      activity={activity}
      isLoading={isLoading}
      summary={activity && (activity.complete || activity.workingSets) ? activity.summary : null}
      retry={() => void refetch()}
    />
  );
}

function MuscleInfo({
  item,
  activity,
  intro,
}: {
  item: MuscleVolume;
  activity: MuscleActivity;
  intro?: string;
}) {
  const detail = activity.details.get(item.muscle);
  const last = activity.complete && detail?.last;
  const difference =
    item.targetMin != null && item.hardSets < item.targetMin
      ? item.targetMin - item.hardSets
      : item.targetMax != null && item.hardSets > item.targetMax
        ? item.targetMax - item.hardSets
        : 0;
  return (
    <section aria-live="polite" className="panel grid gap-1 text-sm">
      <h3 className="font-semibold">
        <span className="capitalize">{item.muscle}</span>: {activity.complete ? '' : 'cached '}
        {item.hardSets} hard {item.hardSets === 1 ? 'set' : 'sets'}
      </h3>
      <p>
        {!activity.complete
          ? 'Target unavailable'
          : intro
            ? `Working sets logged: ${detail?.workingSets ?? 0}`
            : item.status === 'unrated'
              ? 'No target'
              : `Weekly target ${item.targetMin}–${item.targetMax} · ${difference > 0 ? `${difference} below minimum` : difference < 0 ? `${-difference} above maximum` : 'In range'}`}
      </p>
      {!!detail?.contributors.size && (
        <p>
          {Array.from(
            detail.contributors,
            ([slug, count]) => `${exerciseName(slug)} × ${count}`,
          ).join(' · ')}
        </p>
      )}
      <p className="text-muted">
        Last trained:{' '}
        {last
          ? `${last.date} · ${last.hardSets} hard ${last.hardSets === 1 ? 'set' : 'sets'}`
          : 'Unknown'}
      </p>
      <p className="text-muted">Days since last session: {last ? last.days : 'Unknown'}</p>
    </section>
  );
}

export const VolumeView: React.FC<VolumeViewProps> = ({
  activity,
  retry,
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
  const [map, setMap] = useState(false);
  const [selected, setSelected] = useState('');

  const { weekStart, weekEnd } = summary ?? getWeekRange(selectedWeek);
  const totalHardSets = summary?.totalHardSets ?? 0;
  const weeklyMuscles = summary?.muscles ?? [];
  const current =
    weeklyMuscles.find((item) => item.muscle === selected) ??
    weeklyMuscles.find((item) => item.hardSets > 0) ??
    weeklyMuscles[0];

  const partial = weekEnd >= getTodayDateIST();
  const scheduled = new Map<string, number>();
  for (const day of plan ?? []) {
    if (day.kind === 'rest' || (day.program === 'hybrid' && day.key === 'D6')) continue;
    for (const item of day.items) {
      if (item.skill || isSkill(item.exercise)) continue;
      const muscle = fallback[item.exercise] ?? 'Unclassified';
      if (muscle) scheduled.set(muscle, (scheduled.get(muscle) ?? 0) + item.sets);
    }
  }
  const fourWeekSummary = effortAndBalance?.fourWeekVolume;
  const gym = plan?.some((d) => d.program === 'gym' && d.kind === 'training');
  const intro = gym && plan ? gymIntro(weekStart, plan) : undefined;
  const planned = [...scheduled.values()].reduce((n, count) => n + count, 0);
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
                ? activity && !activity.complete
                  ? `${totalHardSets} cached`
                  : totalHardSets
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
            {partial ? 'Week in progress' : 'Completed week'} ·{' '}
            {intro ? 'Gym introduction' : 'Reference ranges are estimates.'}
          </p>
          {gym && (
            <div className="text-sm">
              <p className="font-semibold">
                {activity && (activity.complete || activity.workingSets)
                  ? activity.workingSets
                  : '—'}{' '}
                {activity && !activity.complete ? 'cached ' : ''}working{' '}
                {activity?.workingSets === 1 ? 'set' : 'sets'} logged · {planned} planned
              </p>
              <p className="text-muted">
                {intro ??
                  'Only actual RIR 0–2 counts toward hard sets. Lighter work still counts toward training.'}
              </p>
            </div>
          )}
          {activity && !activity.complete && (
            <p role="status" className="text-sm">
              Partial history · Cached counts may be out of date. Targets and last training dates
              are unknown.
            </p>
          )}
          {activity && current && (
            <>
              <div className="switcher">
                <button aria-pressed={!map} onClick={() => setMap(false)}>
                  List
                </button>
                <button aria-pressed={map} onClick={() => setMap(true)}>
                  Map
                </button>
              </div>
              <p className="text-xs text-muted">
                Primary muscle · RIR 0–2. Last trained includes lighter working sets over 12 weeks
                through {activity.through}.
              </p>
              {map ? (
                <MuscleMap items={weeklyMuscles} selected={current.muscle} select={setSelected}>
                  <MuscleInfo item={current} activity={activity} intro={intro} />
                </MuscleMap>
              ) : !selected || selected !== current.muscle ? (
                <MuscleInfo item={current} activity={activity} intro={intro} />
              ) : null}
            </>
          )}
          {!!activity?.unknown.size && (
            <div className="panel text-sm">
              <h3>Unclassified · excluded from muscle totals</h3>
              {Array.from(activity.unknown, ([slug, n]) => (
                <p key={slug}>
                  {exerciseName(slug)} · {n} hard sets
                </p>
              ))}
            </div>
          )}
          {scheduled.size > 0 && (
            <details className="panel" open={!activity}>
              <summary>{gym ? 'Working sets vs. plan' : 'Hard sets vs. plan'}</summary>
              <p className="text-sm">
                {gym
                  ? 'Working sets logged / planned. Warm-ups are separate.'
                  : 'Hard sets logged / strength sets planned. Excludes skill work and optional practice.'}
              </p>
              {Array.from(scheduled, ([m, n]) => (
                <div
                  key={m}
                  className="flex justify-between capitalize border-t border-border py-2 text-sm"
                >
                  <span>{m}</span>
                  <span>
                    {gym
                      ? (activity?.details.get(m)?.workingSets ?? (activity?.complete ? 0 : '–'))
                      : (weeklyMuscles.find((x) => x.muscle === m)?.hardSets ??
                        (summary && activity?.complete !== false ? 0 : '–'))}{' '}
                    / {n}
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
        !summary ? (
          <button className="menu-row" onClick={retry}>
            Weekly volume unavailable · Retry
          </button>
        ) : map && current ? null : weeklyMuscles.length === 0 ? (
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
              const isOptimal = !intro && item.status === 'optimal';
              const isAbove = !intro && item.status === 'above';

              return (
                <div key={item.muscle} className="flex flex-col gap-2 py-3 border-b border-border">
                  <div className="flex flex-wrap gap-2 items-center justify-between">
                    <div className="flex items-center gap-2">
                      {activity ? (
                        <button
                          className="min-h-11 min-w-11 text-sm font-semibold text-primary capitalize text-left underline"
                          aria-pressed={current === item}
                          onClick={() => setSelected(item.muscle)}
                        >
                          {item.muscle}
                        </button>
                      ) : (
                        <span className="text-sm font-semibold text-primary capitalize">
                          {item.muscle}
                        </span>
                      )}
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
                      {intro ? (
                        ' hard sets'
                      ) : item.status === 'unrated' ? (
                        <span className="text-muted font-normal">
                          {activity?.complete === false ? ' Target unknown' : ' No target'}
                        </span>
                      ) : (
                        <span className="text-muted font-normal">
                          {' '}
                          / {item.targetMin}–{item.targetMax}
                        </span>
                      )}
                    </span>
                  </div>

                  {activity && selected === item.muscle && (
                    <MuscleInfo item={item} activity={activity} intro={intro} />
                  )}
                  {!intro && item.status !== 'unrated' && (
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
            4-Week Window: {fourWeekSummary?.windowStart} – {fourWeekSummary?.windowEnd}{' '}
            {fourWeekSummary?.includesGymIntro
              ? '· Includes reduced Gym volume. Hard-set averages are shown without target comparisons.'
              : '(Avg/wk vs Target)'}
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
                    {fourWeekSummary?.includesGymIntro ? null : item.status === 'unrated' ? (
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
