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
  const adjustments = accepted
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
    const comparable = complete.flatMap((d) => {
      if (
        !history ||
        (goal.resetDate && d.date <= goal.resetDate) ||
        adjustments.some((a) => a.date === d.date)
      )
        return [];
      const target = accepted.find((a) => dateOf(a) > d.date)?.previousKcal ?? config.acceptedKcal;
      return [d.calories! / target];
    });
    const events = history?.filter((d) => dateOf(d) >= first && dateOf(d) <= end);
    const last = accepted.filter((d) => dateOf(d) <= end).at(-1);
    const cooling = Boolean(
      last &&
      (!goal.resetDate || goal.resetDate > end || dateOf(last) > goal.resetDate) &&
      shiftDateIST(dateOf(last), 15) > end,
    );
    const proteinTarget =
      kg != null && (!goal.resetDate || first > goal.resetDate)
        ? Math.round(kg * config.macros.proteinPerKg)
        : null;
    return {
      first,
      end,
      weights,
      complete: complete.length,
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
      calorieRatio: comparable.length
        ? Math.round((100 * comparable.reduce((a, b) => a + b, 0)) / comparable.length)
        : null,
      compared: comparable.length,
      proteinRatio:
        proteinTarget && protein.length
          ? Math.round((100 * protein.reduce((a, b) => a + b, 0)) / protein.length / proteinTarget)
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
  if (logs.isError) return <p>Daily data unavailable.</p>;
  if (!logs.data) return <p>Loading weekly reviews…</p>;
  const data = dashboardData(
    goal,
    today,
    logs.data.rows,
    history.isError ? undefined : history.data,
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
      <p>
        7-day trend · {trend == null ? 'Insufficient weigh-ins' : trend.toFixed(2) + ' kg'} · Weekly
        gain {data.weeklyGain ?? '—'}
      </p>
      <p>
        {macros && !macros.infeasible
          ? 'Current targets · Protein ' +
            macros.proteinG +
            ' g · Fat ' +
            macros.fatG +
            ' g · Carbs ' +
            macros.carbsG +
            ' g'
          : 'Macro targets unavailable. Check weight coverage and calorie budget.'}
      </p>
      {data.points.some((p) => p.weightKg != null) && (
        <>
          <WeightChart points={data.points} trendBand={data.band} adjustments={data.adjustments} />
          <p className="text-muted">
            Shading follows the configured weekly range from the first available trend. Dashed lines
            mark accepted kcal changes.
          </p>
        </>
      )}
      <h4 className="font-semibold">Weekly reviews · IST</h4>
      <p className="text-muted">
        Change compares weekly means. Calories use confirmed days against the applicable target,
        excluding change days. Protein uses logged days against the weekly weight-based target.
      </p>
      {data.weeks.map((w) => (
        <details key={w.first} className="border-t border-border py-2">
          <summary className="cursor-pointer min-h-11">
            {w.first} – {w.end}
            <span className="block text-muted">
              {w.state} · {w.change ?? 'Change unavailable'}
            </span>
          </summary>
          <p>
            Weights {w.weights}/7 · Confirmed {w.complete}/7 · Protein {w.protein}/7
          </p>
          <p>
            Calories{' '}
            {w.calorieRatio == null
              ? '—'
              : w.calorieRatio + '% of target (' + w.compared + ' days)'}{' '}
            · Protein {w.proteinRatio == null ? '—' : w.proteinRatio + '% of target'}
          </p>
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
  stale = false,
}: {
  goal: NutritionGoal;
  today: string;
  stale?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const config = goal.config!;
  return (
    <section className="min-w-0">
      <p className="font-mono">
        {config.acceptedKcal} kcal/day · {config.strategy.minPct}–{config.strategy.maxPct}%/week
      </p>
      <button
        type="button"
        aria-expanded={open}
        className="min-h-11 text-left font-semibold"
        onClick={() => setOpen(!open)}
      >
        Trajectory & weekly reviews {open ? '−' : '+'}
      </button>
      {open && <Timeline goal={goal} today={today} stale={stale} />}
    </section>
  );
}
