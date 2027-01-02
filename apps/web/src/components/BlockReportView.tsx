import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  bodyweight,
  exerciseName,
  formatDisplayDate,
  gymDays,
  gymLoadLabel,
} from '@fitness-app/shared';
import { api } from '../api/client.ts';
import { blockRange, buildBlockReport, measurementChanges, weeklyWeights } from '../blockReport.ts';
import { useActivity } from '../db/activity.ts';
import { fetchBlockWeights } from '../db/blockWeights.ts';
import { Card } from './ui/index.ts';

type Report = ReturnType<typeof buildBlockReport>;
type Range = ReturnType<typeof blockRange>;

function count(n: number, label: string) {
  return `${n} ${label}${n === 1 ? '' : 's'}`;
}

function dates({ from, to }: { from: string; to: string }) {
  return from === to
    ? formatDisplayDate(from)
    : `${formatDisplayDate(from)} – ${formatDisplayDate(to)}`;
}

function Consistency({ report, gym }: { report: Report; gym?: boolean }) {
  const number = (n: number) => (report.complete || n ? n : '—');
  const known = (n: number, label: string) =>
    report.complete || n ? count(n, label) : `— ${label}s`;
  return (
    <Card className="space-y-3">
      <h2 className="text-base font-semibold">Consistency</h2>
      {!report.complete && (
        <p role="status">
          Partial history · Only available workouts and skips are shown. A dash means unknown.
        </p>
      )}
      <dl className="stats">
        <div>
          <dt>Days trained</dt>
          <dd>{number(report.days)}</dd>
        </div>
        <div>
          <dt>Workouts</dt>
          <dd>{number(report.workouts)}</dd>
        </div>
        <div>
          <dt>Skips</dt>
          <dd>{number(report.skips)}</dd>
        </div>
      </dl>
      {gym && (
        <p className="font-semibold">
          {known(
            report.weeks.reduce((n, w) => n + w.workingSets, 0),
            'working set',
          )}{' '}
          ·{' '}
          {known(
            report.weeks.reduce((n, w) => n + w.hardSets, 0),
            'hard set',
          )}
        </p>
      )}
      {gym ? (
        <p className="text-muted">
          Gym workouts with logged work only. Full weeks show the original prescription for
          comparison. Hard sets require actual RIR 0–2.
        </p>
      ) : (
        <p className="text-muted">
          Each finished workout with logged work counts on the day you trained. Adherence needs a
          complete record of the original schedule.
        </p>
      )}
      <details>
        <summary>Weekly breakdown</summary>
        {report.weeks.map((week, i) => (
          <div key={week.from} className="border-t border-border py-2">
            <p>
              Week {i + 1} · {dates(week)}
              {week.partial && ' · Partial'}
            </p>
            <p className="text-muted">
              {known(week.days, 'day')} trained · {known(week.workouts, 'workout')} ·{' '}
              {known(week.skips, 'skip')}
            </p>
            {gym && (
              <p>
                {known(week.workingSets, 'working set')} · {known(week.hardSets, 'hard set')}
                {!week.partial &&
                  ` · Plan: 5 workouts, ${gymDays(i + 1)
                    .flatMap((d) => d.items)
                    .reduce((n, x) => n + x.sets, 0)} sets`}
              </p>
            )}
          </div>
        ))}
      </details>
    </Card>
  );
}

function Strength({ report, gym }: { report: Report; gym?: boolean }) {
  return (
    <details className="panel">
      <summary>Strength</summary>
      <p className="text-muted">
        {report.complete
          ? 'Best reps per workout at each load. First and latest results use matching units and assistance.'
          : 'Partial history · Latest available results only.'}
      </p>
      {!report.strength.length && <p>No working results available.</p>}
      {report.strength.map(({ set, results, perSide }, i) => {
        const first = results[0]!;
        const last = results.at(-1)!;
        const added = bodyweight(set.exercise) || set.exercise === 'weighted-pull-up';
        const unit = set.loadUnit === 'perHand' ? 'per hand' : set.loadUnit || '(unit unknown)';
        const load = gym
          ? set.load == null
            ? 'Load not recorded'
            : `${set.load} ${gymLoadLabel(set.exercise)}`
          : set.load
            ? `${added ? '+' : ''}${set.load} kg ${unit}`
            : 'Bodyweight';
        const reps = perSide ? 'reps per side' : 'reps';
        return (
          <div key={i} className="border-t border-border mt-3 pt-3">
            <h3 className="font-semibold">{exerciseName(set.exercise)}</h3>
            <p className="text-muted">
              {load}
              {set.assistance?.trim() && ` · ${set.assistance.trim()}`} ·{' '}
              {count(results.length, 'workout')}
            </p>
            {report.complete && set.loadUnit && results.length > 1 && (
              <p>
                First: {first.reps} {reps} · {first.date}
              </p>
            )}
            <p>
              Latest: {last.reps} {reps} · {last.date}
            </p>
          </div>
        );
      })}
    </details>
  );
}

function Skills({ report }: { report: Report }) {
  return (
    <details className="panel">
      <summary>Skills</summary>
      {!report.complete && <p>Partial history · Latest available attempts only.</p>}
      {!report.skills.length && <p>No practice available.</p>}
      {report.skills.map(({ slug, sessions, practiceGoal, groups }) => (
        <div key={slug} className="border-t border-border mt-2 pt-3">
          <h3 className="font-semibold">{exerciseName(slug)}</h3>
          <p className="text-muted">{count(sessions, 'practice session')}</p>
          {report.complete && practiceGoal && sessions >= practiceGoal && (
            <p>Milestone reached: {practiceGoal} transition practice sessions</p>
          )}
          {groups.map((group, i) => (
            <div className="mt-2" key={i}>
              {groups.length > 1 || group.label ? (
                <p className="font-semibold">
                  {group.label || 'Standard'} · {count(group.sessions, 'session')}
                </p>
              ) : null}
              {report.complete && group.comparable && group.first !== group.latest && (
                <p>
                  First: {group.first.value} {group.unit} · {group.first.date}
                </p>
              )}
              <p>
                Latest: {group.latest.value} {group.unit} · {group.latest.date}
              </p>
              {!group.comparable && (
                <p className="text-muted">Comparison needs matching assistance and units.</p>
              )}
              {report.complete && group.best != null && (
                <>
                  {group.first !== group.latest && (
                    <p>
                      Best: {group.best} {group.unit} · {group.bestDate}
                    </p>
                  )}
                  {group.goal && group.best >= group.goal && (
                    <p className="font-semibold">
                      Milestone reached: {group.goal} {group.unit}
                    </p>
                  )}
                </>
              )}
            </div>
          ))}
        </div>
      ))}
    </details>
  );
}

function Health({ range }: { range: Range }) {
  const { from, to } = range;
  const weights = useQuery({
    queryKey: ['insights', 'block-weights', from, to],
    queryFn: () => fetchBlockWeights(from, to),
    networkMode: 'always',
    refetchOnReconnect: true,
    staleTime: 0,
    retry: false,
  });
  const measurements = useQuery({
    queryKey: ['measurements', 'block', from, to],
    queryFn: async () =>
      navigator.onLine ? measurementChanges(range, await api.getMeasurements(from, to)) : null,
    networkMode: 'always',
    refetchOnReconnect: true,
    staleTime: 0,
    retry: false,
  });
  const weeks = weeklyWeights(range, weights.data?.logs ?? []);
  return (
    <details className="panel">
      <summary>Weight and measurements</summary>
      <h3 className="font-semibold">Weekly weight averages</h3>
      {weights.isError ? (
        <button className="menu-row" onClick={() => void weights.refetch()}>
          Weight unavailable · Retry
        </button>
      ) : !weights.data ? (
        <p>Loading weight…</p>
      ) : (
        <>
          {!weights.data.complete && (
            <p>Partial history · Cached weigh-ins only. Days may be missing.</p>
          )}
          {!weeks.length && <p>No weigh-ins available.</p>}
          {weeks
            .filter((_, i) => i === 0 || i === weeks.length - 1)
            .map((week, index) => (
              <div key={week.from} className="mt-2">
                <p className="text-muted">
                  {weeks.length > 1 && weights.data?.complete && (index ? 'Latest · ' : 'First · ')}
                  {dates(week)}
                </p>
                <p>
                  {week.kg.toFixed(2)} kg · {count(week.samples, 'weigh-in')}
                </p>
              </div>
            ))}
        </>
      )}
      <h3 className="mt-4 font-semibold">Measurements</h3>
      {measurements.isError ? (
        <button className="menu-row" onClick={() => void measurements.refetch()}>
          Measurements unavailable · Retry
        </button>
      ) : measurements.data === null ? (
        <p>Reconnect to view measurements.</p>
      ) : !measurements.data ? (
        <p>Loading measurements…</p>
      ) : !measurements.data.length ? (
        <p>No measurements recorded.</p>
      ) : (
        measurements.data.map(({ field, first, last, samples }) => (
          <div key={field} className="mt-2">
            <p className="text-muted">
              <span className="capitalize">{field}</span> · {count(samples, 'reading')}
            </p>
            <p>
              {first.cm} cm · {first.date}
            </p>
            {samples > 1 && (
              <p>
                {last.cm} cm · {last.date} ({last.cm > first.cm ? '+' : ''}
                {(last.cm - first.cm).toFixed(1)} cm)
              </p>
            )}
          </div>
        ))
      )}
    </details>
  );
}

function Balance({ report }: { report: Report }) {
  return (
    <details className="panel">
      <summary>Training balance</summary>
      <p className="text-muted">
        Hard sets from finished workouts by primary muscle. Only full weeks are compared with
        current weekly targets.
      </p>
      {report.weeks.map((week, i) => (
        <details key={week.from}>
          <summary>
            <span>
              Week {i + 1} · {dates(week)}
              <br />
              <span className="text-muted">
                {week.partial && 'Partial · '}
                {report.complete || week.hardSets ? count(week.hardSets, 'hard set') : 'Unknown'}
                {week.targets > 0 && ` · ${week.withinTarget} of ${week.targets} targets met`}
              </span>
            </span>
          </summary>
          {week.unmapped > 0 && (
            <p>Excluded: {count(week.unmapped, 'hard set')} without a muscle assignment</p>
          )}
          {!week.muscles.length && <p>No muscle breakdown available.</p>}
          {week.muscles.map((m) => (
            <p key={m.muscle} className="py-1">
              <span className="capitalize">{m.muscle}</span>: {m.hardSets}
              {m.targetMin != null &&
                ` · ${m.status === 'optimal' ? 'within' : m.status} ${m.targetMin}–${m.targetMax}`}
            </p>
          ))}
        </details>
      ))}
    </details>
  );
}

function ReportContent({ range, gym }: { range: Range; gym?: boolean }) {
  const { from, to } = range;
  const activity = useActivity({ scope: 'range', from, to });
  const report = useMemo(
    () => (activity.data && !activity.isError ? buildBlockReport(range, activity.data, gym) : null),
    [range, activity.data, activity.isError, gym],
  );
  return (
    <>
      {activity.isError ? (
        <button className="menu-row" onClick={() => void activity.refetch()}>
          Workout history unavailable · Retry
        </button>
      ) : !report ? (
        <p role="status">Loading workouts…</p>
      ) : (
        <>
          <Consistency report={report} gym={gym} />
          <Strength report={report} gym={gym} />
          {!gym && <Skills report={report} />}
        </>
      )}
      <Health range={range} />
      {report && <Balance report={report} />}
    </>
  );
}

export function BlockReportView({
  gym,
  start,
  today,
  saved,
}: {
  gym?: boolean;
  start: string;
  today: string;
  saved: boolean;
}) {
  const range = useMemo(() => blockRange(start, today), [start, today]);
  return (
    <div className="grid min-w-0 gap-3 text-sm tabular-nums">
      <header>
        <h1>Block report</h1>
        <p className="text-muted">
          {gym ? 'Absolute Fitness · Phase 11 · Gym' : `${saved ? 'Saved' : 'Default'} Hybrid plan`}{' '}
          · 12 weeks
        </p>
        <p>
          {start > today
            ? `Starts ${start}`
            : `${start} – ${range.to} IST · ${range.to === today ? 'In progress' : 'Complete'}`}
        </p>
      </header>
      {start <= today && <ReportContent range={range} gym={gym} />}
    </div>
  );
}
