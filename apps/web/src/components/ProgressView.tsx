/* eslint-disable react/prop-types */
import React from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import type {
  DeloadRecommendation,
  DeloadReasonItem,
  ExercisePRs,
  ExerciseDetailResult,
  PRTimelineEvent,
} from '@fitness-app/shared';
import { bodyweight, timed, loadLabel, totalLoad, isSkill } from '@fitness-app/shared';
import { Card } from './ui/index.ts';
import { ExerciseDetailView } from './ExerciseDetailView.tsx';
import { PRTimelineCard } from './PRTimelineCard.tsx';

interface ProgressViewProps {
  deload:
    | (DeloadRecommendation & {
        structuredReasons?: DeloadReasonItem[];
        actions?: string[];
        overallSeverity?: 'none' | 'recommended' | 'critical';
        formula?: string;
      })
    | null;
  liftProgress: ExercisePRs | null;
  selectedExercise: string;
  onSelectExercise: (slug: string) => void;
  isLoading?: boolean;
  exerciseDetail?: ExerciseDetailResult | null;
  isDetailLoading?: boolean;
  prTimelineEvents?: PRTimelineEvent[];
  availableExercises?: Array<{ slug: string; label: string }>;
  onAskCoach?: (question: string) => void;
}

const DEFAULT_EXERCISES: Array<{ slug: string; label: string }> = [
  { slug: 'incline-db-press', label: 'Incline DB Press' },
  { slug: 'pull-up-bw', label: 'Pull-Up (BW)' },
  { slug: 'weighted-pull-up', label: 'Weighted Pull-Up' },
  { slug: 'bulgarian-split-squat', label: 'Bulgarian Split Squat' },
  { slug: 'lateral-raise', label: 'Lateral Raise' },
  { slug: 'seated-db-shoulder-press', label: 'Seated DB Press' },
  { slug: 'one-arm-db-row', label: 'One-Arm DB Row' },
  { slug: 'two-arm-bent-over-db-row', label: 'Bent-Over DB Row' },
  { slug: 'db-fly', label: 'DB Fly' },
  { slug: 'overhead-db-triceps-extension', label: 'Overhead Triceps Ext' },
  { slug: 'db-skullcrusher', label: 'DB Skullcrusher' },
  { slug: 'incline-style-db-curl', label: 'Incline DB Curl' },
  { slug: 'standing-db-curl', label: 'Standing DB Curl' },
  { slug: 'hammer-curl', label: 'Hammer Curl' },
  { slug: 'staggered-rdl', label: 'Staggered RDL' },
  { slug: 'heel-elevated-goblet-squat', label: 'Goblet Squat' },
  { slug: 'sliding-leg-curl', label: 'Sliding Leg Curl' },
  { slug: 'single-leg-calf-raise', label: 'Single-Leg Calf Raise' },
  { slug: 'rear-delt-fly', label: 'Rear Delt Fly' },
  { slug: 'db-shrug', label: 'DB Shrug' },
  { slug: 'db-hip-thrust', label: 'DB Hip Thrust' },
];

export const ProgressView: React.FC<ProgressViewProps> = ({
  deload,
  liftProgress,
  selectedExercise,
  onSelectExercise,
  isLoading: _isLoading = false,
  exerciseDetail = null,
  isDetailLoading = false,
  prTimelineEvents = [],
  availableExercises,
  onAskCoach,
}) => {
  const [searchFilter, setSearchFilter] = React.useState('');

  const exercises =
    availableExercises && availableExercises.length > 0 ? availableExercises : DEFAULT_EXERCISES;

  const filteredExercises = React.useMemo(() => {
    if (!searchFilter.trim()) return exercises;
    const normalize = (s: string) =>
      s
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '')
        .replaceAll('dumbbell', 'db')
        .replaceAll('bodyweight', 'bw')
        .replaceAll('romaniandeadlift', 'rdl')
        .replaceAll('pullups', 'pullup');
    const term = normalize(searchFilter);
    return exercises.filter((e) =>
      [
        e.label,
        e.slug,
        e.slug.split('-').reverse().join(' '),
        e.slug === 'pull-up-bw' ? 'bw pull up' : '',
      ].some((s) => normalize(s).includes(term)),
    );
  }, [exercises, searchFilter]);

  const history = liftProgress?.history ?? [];
  const bw = bodyweight(selectedExercise);
  const hold = timed(selectedExercise);
  const weighted = selectedExercise === 'weighted-pull-up';
  const label = hold
    ? 'seconds'
    : bw
      ? 'reps'
      : loadLabel(
          selectedExercise,
          history.at(-1)?.loadUnit ?? (totalLoad(selectedExercise) ? 'total' : 'perHand'),
        );
  const best = Math.max(0, ...history.map((h) => h.seconds ?? h.topReps));
  const total = history.reduce((n, h) => n + (h.totalSeconds ?? h.totalReps ?? 0), 0);
  const matching = filteredExercises.find((e) => e.slug === selectedExercise);
  const maxLoad = liftProgress?.maxLoad ?? 0;
  const best1RM = liftProgress?.best1RM ?? 0;

  const chartData = history.map((point) => ({
    date: point.date.slice(5),
    fullDate: point.date,
    load: bw ? (point.seconds ?? point.topReps) : point.topLoad,
    est1RM: point.estimated1RM,
    reps: point.topReps,
    isPR: point.isPR,
  }));

  return (
    <div className="flex flex-col gap-6 w-full max-w-xl mx-auto pb-24 animate-in fade-in duration-150">
      {/* Page header */}
      <header className="flex flex-col gap-1">
        <span
          className="font-semibold uppercase tracking-[0.08em]"
          style={{
            fontSize: 'var(--text-overline)',
            color: 'var(--color-muted)',
            fontFamily: 'var(--font-mono)',
          }}
        >
          Strength &amp; PRs
        </span>
        <h1
          className="font-bold tracking-tight"
          style={{ fontSize: 'var(--text-h1)', color: 'var(--color-text)' }}
        >
          Progress
        </h1>
      </header>

      {/* Deload Warning */}
      {deload?.suggestDeload && (
        <aside
          role="alert"
          className="flex flex-col gap-3 p-4 rounded-lg"
          style={{
            background: 'var(--color-surface)',
            border: '1px solid var(--color-danger)',
            color: 'var(--color-danger)',
          }}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-base" aria-hidden="true">
                ⚠️
              </span>
              <h3
                className="font-semibold uppercase tracking-[0.08em]"
                style={{ fontSize: 'var(--text-sm)', color: 'var(--color-danger)' }}
              >
                Deload Suggested
              </h3>
            </div>
            {deload.overallSeverity && deload.overallSeverity !== 'none' && (
              <span
                className="font-semibold uppercase tracking-[0.08em] px-2 py-0.5 rounded-sm"
                style={{
                  fontSize: 'var(--text-overline)',
                  background: 'var(--color-surface-raised)',
                  border: '1px solid var(--color-border)',
                  color: 'var(--color-danger)',
                }}
              >
                {deload.overallSeverity}
              </span>
            )}
          </div>
          <p
            className="leading-relaxed"
            style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text)' }}
          >
            {deload.reason}
          </p>

          {/* Structured Triggers */}
          {deload.structuredReasons && deload.structuredReasons.length > 0 && (
            <div
              className="flex flex-col gap-1.5 pt-2"
              style={{ borderTop: '1px solid var(--color-border)' }}
            >
              <span
                className="font-semibold uppercase tracking-[0.08em]"
                style={{
                  fontSize: 'var(--text-overline)',
                  color: 'var(--color-muted)',
                  fontFamily: 'var(--font-mono)',
                }}
              >
                Triggered Deload Factors:
              </span>
              <div className="flex flex-col gap-1">
                {deload.structuredReasons.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between p-2 rounded-md"
                    style={{
                      background: 'var(--color-surface-raised)',
                      border: '1px solid var(--color-border)',
                      fontSize: 'var(--text-sm)',
                    }}
                  >
                    <span className="font-semibold" style={{ color: 'var(--color-text)' }}>
                      {r.title}
                    </span>
                    <span
                      className="tabular-nums font-semibold"
                      style={{
                        fontFamily: 'var(--font-mono)',
                        color: 'var(--color-muted)',
                      }}
                    >
                      {r.metric}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Prescribed Actions */}
          {deload.actions && deload.actions.length > 0 && (
            <div
              className="flex flex-col gap-1 pt-2"
              style={{ borderTop: '1px solid var(--color-border)' }}
            >
              <span
                className="font-semibold uppercase tracking-[0.08em]"
                style={{
                  fontSize: 'var(--text-overline)',
                  color: 'var(--color-muted)',
                  fontFamily: 'var(--font-mono)',
                }}
              >
                Deload Protocol:
              </span>
              <ul
                className="list-disc list-inside space-y-0.5"
                style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text)' }}
              >
                {deload.actions.map((act, i) => (
                  <li key={i}>{act}</li>
                ))}
              </ul>
            </div>
          )}
        </aside>
      )}

      {/* Exercise picker */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between px-1">
          <span
            className="font-semibold uppercase tracking-[0.08em]"
            style={{
              fontSize: 'var(--text-overline)',
              color: 'var(--color-muted)',
              fontFamily: 'var(--font-mono)',
            }}
          >
            Select Exercise ({exercises.length})
          </span>
          {exercises.length > 6 && (
            <input
              type="text"
              placeholder="Search..."
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              className="rounded-md px-2 py-1 text-xs focus:outline-none w-32"
              style={{
                background: 'var(--color-surface-raised)',
                border: '1px solid var(--color-border)',
                color: 'var(--color-text)',
              }}
            />
          )}
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
          {filteredExercises.map((ex) => (
            <button
              key={ex.slug}
              type="button"
              aria-pressed={selectedExercise === ex.slug}
              onClick={() => onSelectExercise(ex.slug)}
              className="px-3.5 py-2 rounded-full text-xs font-semibold shrink-0 transition-opacity border flex items-center justify-center active:scale-98"
              style={{
                minHeight: 'var(--tap-min)',
                background:
                  selectedExercise === ex.slug ? 'var(--color-primary)' : 'var(--color-surface)',
                color:
                  selectedExercise === ex.slug ? 'var(--color-on-primary)' : 'var(--color-muted)',
                borderColor:
                  selectedExercise === ex.slug ? 'var(--color-primary)' : 'var(--color-border)',
                transitionDuration: 'var(--duration-fast)',
              }}
            >
              {ex.label}
            </button>
          ))}
          {filteredExercises.length === 0 && (
            <span
              className="py-2 px-1"
              style={{ fontSize: 'var(--text-sm)', color: 'var(--color-muted)' }}
            >
              No matching exercise
            </span>
          )}
        </div>
      </div>

      <details>
        <summary className="min-h-11">Optional skill milestones</summary>Chest-height pulls,
        assisted symmetrical transitions and controlled dips for a clean muscle-up. Wall hold 30–45
        seconds with safe exit before unsupported balance. L-sit 3 × 30 seconds. Five controlled
        pistols per leg.
      </details>
      {matching && (
        <>
          <h3 className="font-semibold">
            Selected ·{' '}
            {matching.label.split(' ').map((word, i) => (
              <span key={i}>{word} </span>
            ))}{' '}
            · {label}
          </h3>
          {_isLoading ? (
            <p>Loading exercise history…</p>
          ) : !liftProgress ? (
            <p>Exercise history unavailable</p>
          ) : (
            <>
              {history.length < 3 && <p>Collecting data · {history.length}/3 completed sessions</p>}
              {/* PR Milestone tiles */}
              <div className="grid grid-cols-2 gap-3">
                <Card className="p-4 flex flex-col gap-1">
                  <span
                    className="font-semibold uppercase tracking-[0.08em]"
                    style={{ fontSize: 'var(--text-overline)', color: 'var(--color-muted)' }}
                  >
                    {bw ? 'Best set' : 'Max Load'}
                  </span>
                  <div className="flex items-baseline gap-1 font-mono">
                    <span
                      className="font-bold tabular-nums"
                      style={{ fontSize: 'var(--text-h2)', color: 'var(--color-text)' }}
                    >
                      {(bw ? best : maxLoad) || '—'}
                    </span>
                    <span style={{ fontSize: 'var(--text-sm)', color: 'var(--color-muted)' }}>
                      {label}
                    </span>
                  </div>
                </Card>

                <Card className="p-4 flex flex-col gap-1">
                  <span
                    className="font-semibold uppercase tracking-[0.08em]"
                    style={{ fontSize: 'var(--text-overline)', color: 'var(--color-muted)' }}
                  >
                    {bw ? 'Total ' + label : weighted ? 'Best Est. 1RM · total' : 'Best Est. 1RM'}
                  </span>
                  <div className="flex items-baseline gap-1 font-mono">
                    <span
                      className="font-bold tabular-nums"
                      style={{ fontSize: 'var(--text-h2)', color: 'var(--color-text)' }}
                    >
                      {(bw ? total : best1RM) || '—'}
                    </span>
                    <span style={{ fontSize: 'var(--text-sm)', color: 'var(--color-muted)' }}>
                      {bw
                        ? label
                        : best1RM
                          ? 'kg Epley'
                          : weighted
                            ? 'Need bodyweight and ≤10 reps'
                            : 'Need load and ≤10 reps'}
                    </span>
                  </div>
                </Card>
              </div>

              {/* Lift progression chart */}
              <Card className="p-5 flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <h4
                    className="font-semibold uppercase tracking-[0.08em]"
                    style={{
                      fontSize: 'var(--text-overline)',
                      color: 'var(--color-muted)',
                      fontFamily: 'var(--font-mono)',
                    }}
                  >
                    {isSkill(selectedExercise)
                      ? 'Skill practice'
                      : history.length < 3
                        ? 'Session history'
                        : 'Strength Progression'}
                  </h4>
                  <span
                    className="font-semibold tabular-nums"
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: 'var(--text-overline)',
                      color: 'var(--color-muted)',
                    }}
                  >
                    {history.length} {history.length === 1 ? 'session' : 'sessions'}
                  </span>
                </div>

                {/* Legend */}
                <div
                  className="flex items-center gap-4"
                  style={{ fontSize: 'var(--text-sm)', color: 'var(--color-muted)' }}
                >
                  <span className="flex items-center gap-1.5">
                    <span
                      className="w-3 h-0.5 inline-block"
                      style={{ background: 'var(--color-primary)' }}
                    />
                    {label}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span
                      className="w-3 inline-block"
                      style={{ height: 0, borderTop: '2px dashed var(--color-accent)' }}
                    />
                    {bw ? '' : weighted ? 'Total Est. 1RM' : 'Est. 1RM'}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span
                      className="w-2 h-2 rounded-full inline-block"
                      style={{ background: 'var(--color-primary)' }}
                    />
                    PR set
                  </span>
                </div>

                {chartData.length > 0 ? (
                  <div className="w-full h-52">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart
                        data={chartData}
                        margin={{ top: 8, right: 8, left: -24, bottom: 0 }}
                      >
                        <CartesianGrid
                          strokeDasharray="3 3"
                          stroke="var(--color-border)"
                          vertical={false}
                        />
                        <XAxis
                          dataKey="date"
                          stroke="var(--color-border)"
                          fontSize={10}
                          tickLine={false}
                          axisLine={false}
                          tick={{ fill: 'var(--color-muted)', fontFamily: 'var(--font-mono)' }}
                        />
                        <YAxis
                          stroke="var(--color-border)"
                          fontSize={10}
                          tickLine={false}
                          axisLine={false}
                          tick={{ fill: 'var(--color-muted)', fontFamily: 'var(--font-mono)' }}
                        />
                        <Tooltip
                          content={({ active, payload }) => {
                            if (active && payload && payload.length) {
                              const data = payload[0]?.payload as (typeof chartData)[number];
                              return (
                                <div
                                  className="p-3 rounded-md flex flex-col gap-1 text-xs"
                                  style={{
                                    background: 'var(--color-surface-raised)',
                                    border: '1px solid var(--color-border)',
                                    color: 'var(--color-text)',
                                    fontFamily: 'var(--font-mono)',
                                  }}
                                >
                                  <span
                                    className="font-semibold"
                                    style={{ color: 'var(--color-muted)' }}
                                  >
                                    {data?.fullDate}
                                  </span>
                                  <span className="font-semibold">
                                    <strong className="tabular-nums">
                                      {data?.load} {label}
                                    </strong>
                                  </span>
                                  <span className="font-semibold">
                                    {!bw && (
                                      <strong className="tabular-nums">{data?.reps} reps</strong>
                                    )}
                                  </span>
                                  {data?.est1RM && (
                                    <span style={{ color: 'var(--color-muted)' }}>
                                      Est. 1RM:{' '}
                                      <strong className="tabular-nums">{data.est1RM} kg</strong>
                                    </span>
                                  )}
                                  {data?.isPR && (
                                    <span
                                      className="font-semibold uppercase tracking-[0.08em] px-1.5 py-0.5 rounded-sm self-start mt-0.5"
                                      style={{
                                        fontSize: 'var(--text-overline)',
                                        background: 'var(--color-primary)',
                                        color: 'var(--color-on-primary)',
                                      }}
                                    >
                                      🏆 PR Set
                                    </span>
                                  )}
                                </div>
                              );
                            }
                            return null;
                          }}
                        />
                        {/* Primary: Top Load at 2px */}
                        <Line
                          type="monotone"
                          dataKey="load"
                          name="Load (kg)"
                          stroke="var(--color-primary)"
                          strokeWidth={2}
                          dot={(props) => {
                            const { cx, cy, payload } = props as {
                              cx: number;
                              cy: number;
                              payload: (typeof chartData)[number];
                            };
                            if (payload?.isPR) {
                              return (
                                <circle
                                  key={`pr-${payload.date}`}
                                  cx={cx}
                                  cy={cy}
                                  r={5}
                                  fill="var(--color-primary)"
                                  stroke="var(--color-background)"
                                  strokeWidth={2}
                                />
                              );
                            }
                            return (
                              <circle
                                key={`dot-${payload.date}`}
                                cx={cx}
                                cy={cy}
                                r={3}
                                fill="var(--color-muted)"
                              />
                            );
                          }}
                          activeDot={{ r: 5, fill: 'var(--color-primary)' }}
                        />
                        {/* Secondary: Est. 1RM in dashed accent */}
                        <Line
                          type="monotone"
                          dataKey="est1RM"
                          name="Est. 1RM"
                          stroke="var(--color-accent)"
                          strokeWidth={1.5}
                          strokeDasharray="4 4"
                          dot={false}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <div
                    className="flex items-center justify-center h-32 rounded-md"
                    style={{
                      background: 'var(--color-surface-raised)',
                      border: '1px dashed var(--color-border)',
                      fontSize: 'var(--text-sm)',
                      color: 'var(--color-muted)',
                    }}
                  >
                    No logged sessions for this exercise yet.
                  </div>
                )}
              </Card>

              {/* Exercise Detail View */}
              {!isSkill(selectedExercise) && exerciseDetail && (
                <ExerciseDetailView
                  detail={exerciseDetail}
                  isLoading={isDetailLoading}
                  onAskCoach={onAskCoach}
                />
              )}
            </>
          )}
        </>
      )}
      {/* PR Timeline */}
      {matching && prTimelineEvents && prTimelineEvents.length > 0 && (
        <PRTimelineCard events={prTimelineEvents} />
      )}
    </div>
  );
};
