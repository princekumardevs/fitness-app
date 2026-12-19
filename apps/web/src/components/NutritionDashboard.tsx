import { exerciseName } from '@fitness-app/shared';
import { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { liveQuery } from 'dexie';
import {
  computeMacroTargets,
  computeWeightTrend,
  getTodayDateIST,
  getWeekRange,
  shiftDateIST,
  type IDailyLog,
  type NutritionGoal,
  type NutritionDecision,
  type WeeklyContext,
} from '@fitness-app/shared';
import { db } from '../db/index.ts';
import { apiClient } from '../api/client.ts';
import { WeightChart } from './WeightChart.tsx';

const dateOf = (decision: NutritionDecision) => getTodayDateIST(new Date(decision.decidedAt));
const signed = (n: number) => (n > 0 ? '+' : '') + n.toFixed(2);
export function dashboardData(
  goal: NutritionGoal,
  today: string,
  logs: IDailyLog[],
  history: NutritionDecision[] | undefined,
) {
  const config = goal.config!;
  const start = shiftDateIST(getWeekRange(today).weekStart, -42);
  const byDate = new Map(logs.map((d) => [d.date, d]));
  const days = Array.from({ length: 49 }, (_, i) => shiftDateIST(start, i))
    .filter((date) => date <= today)
    .map((date) => byDate.get(date) ?? { date });
  const points = computeWeightTrend(days);
  const anchor = points.findIndex((p) => p.movingAverage !== null);
  const base = points[anchor]?.movingAverage;
  const band = points.map((p, i) => {
    const edge = (pct: number) =>
      base == null || i < anchor
        ? null
        : Number((base * (1 + pct / 100) ** ((i - anchor) / 7)).toFixed(2));
    return { ...p, bandLow: edge(config.strategy.minPct), bandHigh: edge(config.strategy.maxPct) };
  });
  const accepted = (history ?? [])
    .filter((d) => d.outcome === 'accepted')
    .sort((a, b) => a.decidedAt.localeCompare(b.decidedAt));
  const changes = (history ?? [])
    .filter((d) => d.outcome !== 'dismissed')
    .sort((a, b) => a.decidedAt.localeCompare(b.decidedAt));
  function reference(date: string) {
    if (!history || changes.some((d) => dateOf(d) === date)) return null;
    const next = changes.find((d) => dateOf(d) > date);
    if (next)
      return next.previousSince && date > next.previousSince
        ? { kcal: next.previousKcal, protein: next.previousProteinPerKg }
        : null;
    return goal.effectiveDate && date > goal.effectiveDate
      ? { kcal: config.acceptedKcal, protein: config.macros.proteinPerKg }
      : null;
  }
  const adjustments = changes
    .map((d) => ({ date: dateOf(d), kcal: d.proposedKcal }))
    .filter((a) => a.date >= start && a.date <= today);
  const trend = points.at(-1)?.movingAverage;
  const prior = points.at(-8)?.movingAverage;
  const weeklyGain =
    trend != null && prior != null ? signed((100 * (trend - prior)) / prior) + '%' : null;
  const macros =
    trend == null ? null : computeMacroTargets(config.acceptedKcal, trend, config.macros);
  const weeks = Array.from({ length: 7 }, (_, i) => {
    const offset = i * 7;
    const rows = days.slice(offset, offset + 7);
    const first = rows[0]!.date,
      end = rows.at(-1)!.date;
    const kg = rows.length === 7 ? points[offset + 6]?.movingAverage : null;
    const prev = points[offset - 1]?.movingAverage;
    const weights = points.slice(offset, offset + 7).filter((p) => p.weightKg !== null).length;
    const complete = rows.filter(
      (d) =>
        d.caloriesComplete === true &&
        d.calories != null &&
        d.calories >= 0 &&
        d.calories <= 20000 &&
        d.confirmedCalories === d.calories,
    );
    const protein = rows.flatMap((d) =>
      d.proteinG != null && d.proteinG >= 0 ? [d.proteinG] : [],
    );
    const eligible = complete.filter((d) => !changes.some((a) => dateOf(a) === d.date));
    const comparable = eligible.flatMap((d) => {
      const target = reference(d.date);
      return target ? [d.calories! / target.kcal] : [];
    });
    const events = history?.filter((d) => dateOf(d) >= first && dateOf(d) <= end);
    const last = accepted.filter((d) => dateOf(d) <= end).at(-1);
    const cooling = Boolean(
      last &&
      (!goal.resetDate || goal.resetDate > end || dateOf(last) > goal.resetDate) &&
      shiftDateIST(dateOf(last), 15) > end,
    );
    const proteinRows = rows.filter(
      (d) => d.proteinG != null && d.proteinG >= 0 && !changes.some((a) => dateOf(a) === d.date),
    );
    const rates = proteinRows.map((d) => reference(d.date)?.protein);
    const rate = rates[0];
    const proteinTarget =
      kg != null && rate && rates.every((r) => r === rate) ? Math.round(kg * rate) : null;
    return {
      first,
      end,
      weights,
      complete: complete.length,
      logged: rows.filter((d) => d.calories != null).map((d) => d.calories!),
      protein: protein.length,
      events,
      cooling,
      state:
        rows.length < 7
          ? 'In progress'
          : weights < 4 || complete.length < 5
            ? 'Insufficient data'
            : complete.length < 7 || protein.length < 7 || weights < 7
              ? 'Incomplete'
              : 'Complete',
      change:
        kg != null && prev != null
          ? signed(kg - prev) + ' kg · ' + signed((100 * (kg - prev)) / prev) + '%'
          : null,
      calorieRatio:
        comparable.length && comparable.length === eligible.length
          ? Math.round((100 * comparable.reduce((a, b) => a + b, 0)) / comparable.length)
          : null,
      compared: comparable.length,
      proteinRatio:
        proteinTarget && protein.length
          ? Math.round(
              (100 * proteinRows.reduce((a, b) => a + b.proteinG!, 0)) /
                proteinRows.length /
                proteinTarget,
            )
          : null,
    };
  }).reverse();
  return { points, band, adjustments, macros, weeks, trend, weeklyGain };
}

function Timeline({ goal, today, stale }: { goal: NutritionGoal; today: string; stale: boolean }) {
  const from = shiftDateIST(getWeekRange(today).weekStart, -42);
  const [sync, setSync] = useState('Checking sync');
  useEffect(() => {
    const sub = liveQuery(() => db.syncQueue.where('entity').equals('daily').toArray()).subscribe({
      next: (rows) => {
        const relevant = rows.filter((row) => {
          const d = String(row.payload.date ?? row.clientId.replace(/^daily-/, ''));
          return d >= from && d <= today;
        });
        setSync(
          relevant.some((r) => r.status === 'failed')
            ? 'Sync failed'
            : relevant.length
              ? 'Pending sync'
              : '',
        );
      },
      error: () => setSync('Sync unavailable'),
    });
    return () => sub.unsubscribe();
  }, [from, today]);
  const logs = useQuery({
    queryKey: ['insights', 'nutrition-timeline', from, today],
    networkMode: 'always',
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      if (!stale && navigator.onLine) {
        try {
          return { rows: await apiClient.getDailyLogs(from, today), cached: false };
        } catch {
          /* Show only an explicitly labelled local snapshot. */
        }
      }
      return {
        rows: await db.cachedDailyLogs.where('date').between(from, today, true, true).toArray(),
        cached: true,
      };
    },
  });
  const history = useQuery({
    queryKey: ['nutrition-decisions'],
    queryFn: () => apiClient.getNutritionDecisions(),
    enabled: !stale,
    retry: false,
    staleTime: 0,
  });
  const context = useQuery({
    queryKey: ['insights', 'nutrition-context', today],
    queryFn: () => apiClient.getNutritionContext(),
    enabled: !stale,
    retry: false,
    staleTime: 0,
  });
  if (logs.isError) return <p>Daily data unavailable.</p>;
  if (!logs.data) return <p>Loading weekly reviews…</p>;
  const data = dashboardData(
    goal,
    today,
    logs.data.rows,
    history.isError || history.isFetching ? undefined : history.data,
  );
  const { macros, trend } = data;
  return (
    <div className="min-w-0 space-y-3">
      {sync && <p role="status">{sync} · Figures may be stale.</p>}
      {(stale || logs.data.cached) && <p>Stale snapshot · Cached days may be missing.</p>}
      {logs.isFetching && <p>Refreshing daily data…</p>}
      {(history.isError || !history.data) && (
        <p>Decision history {history.isFetching ? 'loading' : 'unavailable'}.</p>
      )}
      <dl className="stats">
        <div>
          <dt>7-day weight</dt>
          <dd>{trend == null ? 'Need more weigh-ins' : trend.toFixed(2) + ' kg'}</dd>
        </div>
        <div>
          <dt>Weekly change</dt>
          <dd>{data.weeklyGain ?? '—'}</dd>
        </div>
      </dl>
      {trend != null && goal.config && (
        <p>Target gain · {Math.round(trend * goal.config.strategy.targetPct * 10)} g/week</p>
      )}
      {macros && !macros.infeasible ? (
        <dl className="stats">
          <div>
            <dt>Protein</dt>
            <dd>{macros.proteinG} g</dd>
          </div>
          <div>
            <dt>Fat</dt>
            <dd>{macros.fatG} g</dd>
          </div>
          <div>
            <dt>Carbs</dt>
            <dd>{macros.carbsG} g</dd>
          </div>
        </dl>
      ) : (
        <p>Macro targets unavailable. Check weight coverage and calorie budget.</p>
      )}{' '}
      {data.points.some((p) => p.weightKg != null) && (
        <>
          <WeightChart points={data.points} trendBand={data.band} adjustments={data.adjustments} />
          <p className="text-muted">
            Shading shows your target range. Dashed lines mark calorie changes.
          </p>
        </>
      )}
      <h4 className="font-semibold">Weekly reviews · IST</h4>
      <details>
        <summary>How weekly averages work</summary>
        <p className="text-muted">
          Change compares weekly means. Calories use confirmed days against the applicable target,
          excluding change days. Protein uses logged days against the weekly weight-based target.
          Unknown targets leave adherence unavailable. Sleep and steps need four days per week.
        </p>
      </details>
      {data.weeks.map((w) => (
        <details key={w.first} className="border-t border-border py-2">
          <summary className="cursor-pointer min-h-11">
            {w.first} – {w.end}
            <span className="block text-muted">
              {w.state} · {w.change ?? 'Change unavailable'}
            </span>
          </summary>
          <p>
            Logged average ·{' '}
            {w.logged.length
              ? Math.round(w.logged.reduce((a, b) => a + b, 0) / w.logged.length) +
                ' kcal (' +
                w.logged.length +
                ' days)'
              : '—'}
            <br />
            Weights {w.weights}/7 · Confirmed {w.complete}/7 · Protein {w.protein}/7
          </p>
          <p>
            Calories{' '}
            {w.calorieRatio == null
              ? 'unavailable'
              : w.calorieRatio + '% of target (' + w.compared + ' days)'}{' '}
            · Protein {w.proteinRatio == null ? 'unavailable' : w.proteinRatio + '% of target'}
          </p>
          {w.state !== 'In progress' && (
            <Context rows={context.isError ? undefined : context.data} start={w.first} />
          )}
          {w.events?.length ? (
            w.events.map((d) => (
              <p key={d.revision}>
                {dateOf(d)} · {d.outcome} · {d.previousKcal} → {d.proposedKcal} kcal
              </p>
            ))
          ) : (
            <p>{w.events ? 'No recorded decision' : 'Decisions unavailable'}</p>
          )}
          {w.events && (
            <p>
              Cooldown on {w.end} · {w.cooling ? 'Active' : 'None'}
            </p>
          )}
        </details>
      ))}
    </div>
  );
}

export function NutritionDashboard({
  goal,
  today,
  onToggle,
  stale = false,
}: {
  goal: NutritionGoal;
  today: string;
  stale?: boolean;
  onToggle?: (open: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const config = goal.config!;
  return (
    <section className="min-w-0">
      <div className="stats">
        <div>
          Daily target<strong className="block text-h3">{config.acceptedKcal} kcal/day</strong>
        </div>
        <div>
          Weekly gain
          <strong className="block text-h3">
            {config.strategy.minPct}–{config.strategy.maxPct}%
          </strong>
        </div>
      </div>
      <button
        type="button"
        aria-expanded={open}
        className="min-h-11 text-left font-semibold"
        onClick={() => {
          setOpen(!open);
          onToggle?.(!open);
        }}
      >
        Trajectory & weekly reviews {open ? '−' : '+'}
      </button>
      {open && <Timeline goal={goal} today={today} stale={stale} />}
    </section>
  );
}

function Context({ rows, start }: { rows?: WeeklyContext[]; start: string }) {
  const index = rows?.findIndex((r) => r.start === start) ?? -1;
  const week = rows?.[index],
    prior = rows?.[index - 1];
  if (!week || !prior) return <p>Weekly context unavailable.</p>;
  const metric = (m: WeeklyContext['steps']) => (m.mean ?? '—') + ' (' + m.days + '/7)';
  const training = (w: WeeklyContext) =>
    w.training ? w.training.completed + '/' + w.training.planned : '—';
  const measurements = week.measurements.flatMap((m) => {
    const before = prior.measurements.find((p) => p.site === m.site);
    return before
      ? [
          m.site +
            ' ' +
            before.cm +
            ' → ' +
            m.cm +
            ' cm (' +
            before.days +
            '/' +
            m.days +
            ' readings)',
        ]
      : [];
  });
  return (
    <div className="my-2 border-l border-border pl-2">
      <p>
        Weeks starting {prior.start} → {week.start}
      </p>
      <p>
        Training · {training(prior)} → {training(week)} completed (current plan)
      </p>
      <p>
        Sleep (h) · {metric(prior.sleep)} → {metric(week.sleep)}
      </p>
      <p>
        Steps ·{' '}
        {metric({
          ...prior.steps,
          mean: prior.steps.mean == null ? null : Math.round(prior.steps.mean),
        })}{' '}
        →{' '}
        {metric({
          ...week.steps,
          mean: week.steps.mean == null ? null : Math.round(week.steps.mean),
        })}
      </p>
      <p>{measurements.join(' · ') || 'No paired measurements'}</p>
      {week.strength.length ? (
        week.strength.slice(0, 2).map((s) => (
          <p key={s.exercise + s.unit + s.load}>
            {exerciseName(s.exercise)} · {s.load} kg {s.unit === 'perHand' ? 'per hand' : 'total'} ·
            best reps {s.before} → {s.after} ({s.priorSessions}/{s.sessions} sessions)
          </p>
        ))
      ) : (
        <p>No comparable working sets</p>
      )}
    </div>
  );
}
