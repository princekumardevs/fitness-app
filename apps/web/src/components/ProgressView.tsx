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
import {
  bodyweight,
  timed,
  loadLabel,
  shiftDateIST,
  getTodayDateIST,
  skills,
  exerciseName,
  isSkill,
} from '@fitness-app/shared';

const RECENT_KEY = 'fittrack:recent-strength';
const LOWER =
  /(?:^|-)(?:squat|lunge|rdl|deadlift|calf|leg|ham(?:string)?|glute|hip|pistol)s?(?:-|$)/;
const SKILL = (slug: string) => isSkill(slug) || /handstand|l-sit|dip|muscle-up/.test(slug);
function groupOf(slug: string) {
  if (SKILL(slug)) return 'Skills';
  if (LOWER.test(slug)) return 'Lower';
  return 'Upper';
}
function readRecent() {
  try {
    const value = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}
function rememberRecent(slug: string) {
  try {
    const next = [slug, ...readRecent().filter((s) => s !== slug)].slice(0, 6);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    /* ignore local storage failures */
  }
}
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client.ts';
function Skill({ slug, select }: { slug: string; select: () => void }) {
  const { data, isLoading } = useQuery({
    queryKey: ['insights', 'lifts', slug],
    queryFn: () => api.getLiftInsights(slug),
  });
  const rows = data?.history ?? [];
  const last = rows.at(-1);
  const unit = timed(slug) ? 's' : slug.includes('pistol') ? ' reps per side' : ' reps';
  return (
    <button className="bg-surface p-4 rounded-lg text-left" onClick={select}>
      <strong>{exerciseName(slug)}</strong>
      <span className="text-sm text-muted block">
        {isLoading
          ? 'Loading…'
          : !data
            ? 'Unavailable'
            : last
              ? 'Latest ' +
                (last.seconds ?? last.topReps) +
                unit +
                ' · Best ' +
                Math.max(...rows.map((r) => r.seconds ?? r.topReps)) +
                unit
              : 'Not recorded yet'}
      </span>
    </button>
  );
}
import { Card } from './ui/index.ts';
import { ExerciseDetailView } from './ExerciseDetailView.tsx';
import { PRTimelineCard } from './PRTimelineCard.tsx';

interface ProgressViewProps {
  section?: string;
  onShowStrength?: () => void;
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
  section = 'Strength',
  onShowStrength,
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
  const [metric, setMetric] = React.useState('Reps');
  const [range, setRange] = React.useState(0);
  const [searchFilter, setSearchFilter] = React.useState('');
  const [group, setGroup] = React.useState<'Recent' | 'All' | 'Upper' | 'Lower' | 'Skills'>('All');
  const [recent, setRecent] = React.useState<string[]>(() => readRecent());

  const exercises =
    availableExercises && availableExercises.length > 0 ? availableExercises : DEFAULT_EXERCISES;
  React.useEffect(() => {
    setRecent((current) => (current.includes(selectedExercise) ? current : readRecent()));
  }, [selectedExercise]);

  const filteredExercises = React.useMemo(() => {
    const normalize = (s: string) =>
      s
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '')
        .replaceAll('dumbbell', 'db')
        .replaceAll('bodyweight', 'bw')
        .replaceAll('romaniandeadlift', 'rdl')
        .replaceAll('pullups', 'pullup');
    const term = normalize(searchFilter);
    const bySearch = !term
      ? exercises
      : exercises.filter((e) =>
          [
            e.label,
            e.slug,
            e.slug.split('-').reverse().join(' '),
            e.slug === 'pull-up-bw' ? 'bw pull up' : '',
          ].some((s) => normalize(s).includes(term)),
        );
    if (group === 'All') return bySearch;
    if (group === 'Recent') {
      const order = new Map(recent.map((slug, i) => [slug, i]));
      return bySearch
        .filter((e) => order.has(e.slug))
        .sort((a, b) => (order.get(a.slug) ?? 99) - (order.get(b.slug) ?? 99));
    }
    return bySearch.filter((e) => groupOf(e.slug) === group);
  }, [exercises, searchFilter, group, recent]);

  const history = liftProgress?.history ?? [];
  const bw = bodyweight(selectedExercise);
  const hold = timed(selectedExercise);
  const weighted = selectedExercise === 'weighted-pull-up';
  const label = hold
    ? 'seconds'
    : bw
      ? 'reps'
      : loadLabel(selectedExercise, history.at(-1)?.loadUnit ?? '');
  const best = Math.max(0, ...history.map((h) => h.seconds ?? h.topReps));
  const total = history.reduce((n, h) => n + (h.totalSeconds ?? h.totalReps ?? 0), 0);
  const matching = exercises.find((e) => e.slug === selectedExercise);
  const maxLoad = liftProgress?.maxLoad ?? 0;
  const best1RM = liftProgress?.best1RM ?? 0;

  const atLoad = history.at(-1)?.topLoad;
  const repsMode = !bw && metric === 'Reps';
  const axis =
    repsMode && atLoad != null
      ? 'reps at ' + (weighted ? '+' : '') + atLoad + ' ' + (weighted ? 'kg' : label)
      : label;
  const chartData = history
    .filter((p) => !range || p.date >= shiftDateIST(getTodayDateIST(), 1 - range))
    .map((point) => ({
      date: point.date.slice(5),
      fullDate: point.date,
      load: bw
        ? (point.seconds ?? point.topReps)
        : repsMode
          ? point.topLoad === atLoad
            ? point.topReps
            : Math.max(
                0,
                ...(point.sets ?? []).filter((s) => s.load === atLoad).map((s) => s.reps ?? 0),
              ) || null
          : point.topLoad,
      est1RM: point.estimated1RM,
      reps: point.topReps,
      isPR: point.isPR || point.repPR,
    }));

  return (
    <div className="flex flex-col gap-4 w-full max-w-xl mx-auto animate-in fade-in duration-150">
      {section === 'PRs' ? (
        <PRTimelineCard events={prTimelineEvents} />
      ) : section === 'Skills' ? (
        <div className="skill-list">
          {[...skills, 'straight-bar-dip'].map((slug) => (
            <Skill
              key={slug}
              slug={slug}
              select={() => {
                onShowStrength?.();
                setGroup('Skills');
                setSearchFilter('');
                onSelectExercise(slug);
              }}
            />
          ))}
        </div>
      ) : (
        <>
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
            <div className="flex flex-wrap gap-2 items-center">
              <div className="switcher" aria-label="Exercise groups">
                {(['Recent', 'All', 'Upper', 'Lower', 'Skills'] as const).map((name) => (
                  <button key={name} aria-pressed={group === name} onClick={() => setGroup(name)}>
                    {name}
                  </button>
                ))}
              </div>
              {exercises.length > 6 && (
                <input
                  type="search"
                  aria-label="Search exercises"
                  placeholder={'Search ' + exercises.length + ' exercises'}
                  value={searchFilter}
                  onChange={(e) => setSearchFilter(e.target.value)}
                  className="rounded-md px-2 py-1 text-base focus:outline-none min-w-0 flex-1"
                  style={{
                    background: 'var(--color-surface-raised)',
                    border: '1px solid var(--color-border)',
                    color: 'var(--color-text)',
                    minHeight: 'var(--tap-min)',
                  }}
                />
              )}
            </div>
            <div className="exercise-picker">
              {filteredExercises.map((ex) => (
                <button
                  key={ex.slug}
                  type="button"
                  aria-pressed={selectedExercise === ex.slug}
                  onClick={() => {
                    rememberRecent(ex.slug);
                    setRecent(readRecent());
                    onSelectExercise(ex.slug);
                    setSearchFilter('');
                  }}
                  className="px-3.5 py-2 rounded-md text-sm font-semibold shrink-0 transition-opacity border flex items-center justify-center active:scale-98"
                  style={{
                    minHeight: 'var(--tap-min)',
                    background:
                      selectedExercise === ex.slug
                        ? 'var(--color-primary)'
                        : 'var(--color-surface)',
                    color:
                      selectedExercise === ex.slug
                        ? 'var(--color-on-primary)'
                        : 'var(--color-muted)',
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
                  {group === 'Recent' && !searchFilter.trim()
                    ? 'No recent exercises yet.'
                    : 'No matching exercise'}
                </span>
              )}
            </div>
          </div>

          {matching && (
            <>
              <h3 className="font-semibold">
                {matching.label.split(' ').map((word, i) => (
                  <span key={i}>{word} </span>
                ))}{' '}
                {history.length > 0 && <small className="text-muted"> · {label}</small>}
              </h3>
              {_isLoading ? (
                <p>Loading exercise history…</p>
              ) : !liftProgress ? (
                <p>Exercise history unavailable</p>
              ) : (
                <>
                  {history.length > 0 && (
                    <>
                      <div className="metric-controls">
                        {!bw && (
                          <div className="switcher">
                            {['Reps', 'Load'].map((t) => (
                              <button
                                key={t}
                                aria-pressed={metric === t}
                                onClick={() => setMetric(t)}
                              >
                                {t}
                              </button>
                            ))}
                          </div>
                        )}
                        <div className="switcher">
                          {[30, 90, 0].map((n) => (
                            <button key={n} aria-pressed={range === n} onClick={() => setRange(n)}>
                              {n ? n + 'd' : 'All'}
                            </button>
                          ))}
                        </div>
                      </div>
                      {atLoad === 15 && history.at(-1)?.loadUnit === 'perHand' && (
                        <p>Equipment cap · 15 kg per hand</p>
                      )}
                      {chartData.length > 0 && (
                        <p className="text-lg font-semibold">
                          Best {Math.max(...chartData.map((p) => p.load ?? 0))} · Latest{' '}
                          {chartData.at(-1)?.load} {axis}
                        </p>
                      )}
                    </>
                  )}
                  {history.length < 3 && (
                    <p className="text-sm text-muted">
                      Collecting data · {history.length}/3 completed sessions
                    </p>
                  )}
                  {/* PR Milestone tiles */}
                  <div className="grid grid-cols-2 gap-3">
                    <Card className="p-4 flex flex-col gap-1">
                      <span
                        className="font-semibold uppercase tracking-[0.08em]"
                        style={{ fontSize: 'var(--text-overline)', color: 'var(--color-muted)' }}
                      >
                        {bw ? 'Best set' : 'Max Load'}
                      </span>
                      <div className="flex flex-col gap-1">
                        <span
                          className="font-bold tabular-nums"
                          style={{ fontSize: 'var(--text-h2)', color: 'var(--color-text)' }}
                        >
                          {(bw ? best : maxLoad) || '—'}
                        </span>
                        <span style={{ fontSize: 'var(--text-sm)', color: 'var(--color-muted)' }}>
                          {history.length ? label : 'No sets yet'}
                        </span>
                      </div>
                    </Card>

                    <Card className="p-4 flex flex-col gap-1">
                      <span
                        className="font-semibold uppercase tracking-[0.08em]"
                        style={{ fontSize: 'var(--text-overline)', color: 'var(--color-muted)' }}
                      >
                        {bw
                          ? 'Total ' + label
                          : weighted
                            ? 'Best Est. 1RM · total'
                            : 'Best Est. 1RM'}
                      </span>
                      <div className="flex flex-col gap-1">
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

                    <p>{axis}</p>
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
                                          {data?.load} {axis}
                                        </strong>
                                      </span>
                                      <span className="font-semibold">
                                        {!bw && (
                                          <strong className="tabular-nums">
                                            {data?.reps} reps
                                          </strong>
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
                                          PR Set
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
                            {!bw && !repsMode && (
                              <Line
                                type="monotone"
                                dataKey="est1RM"
                                name="Est. 1RM"
                                stroke="var(--color-accent)"
                                strokeWidth={1.5}
                                strokeDasharray="4 4"
                                dot={false}
                              />
                            )}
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

                  <details>
                    <summary>Set history</summary>
                    {[...history].reverse().map((h) => (
                      <p className="py-2" key={h.sessionId}>
                        {h.date} ·{' '}
                        {h.sets
                          ?.map(
                            (s) =>
                              (s.seconds != null
                                ? s.seconds + 's'
                                : (s.load
                                    ? (weighted
                                        ? '+' + s.load + ' kg'
                                        : s.load +
                                          ' ' +
                                          loadLabel(selectedExercise, h.loadUnit ?? '')) + ' × '
                                    : '') + s.reps) + (s.rir != null ? ' RIR ' + s.rir : ''),
                          )
                          .join(', ') ?? h.topReps}
                      </p>
                    ))}
                  </details>
                  <button
                    onClick={() => onAskCoach?.('Review my ' + matching.label + ' progression')}
                  >
                    Ask Coach about this exercise
                  </button>
                  {!isSkill(selectedExercise) && exerciseDetail && (
                    <details className="analytics">
                      <summary>Advanced analytics</summary>
                      <ExerciseDetailView
                        detail={exerciseDetail}
                        isLoading={isDetailLoading}
                        onAskCoach={onAskCoach}
                      />
                    </details>
                  )}
                </>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
};
