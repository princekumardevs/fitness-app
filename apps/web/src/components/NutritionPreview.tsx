import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { liveQuery } from 'dexie';
import {
  defaultLeanBulk,
  evaluateNutrition,
  getTodayDateIST,
  getWeekRange,
  shiftDateIST,
  type NutritionInput,
} from '@fitness-app/shared';
import { apiClient } from '../api/client.ts';
import { db } from '../db/index.ts';
import { Button, Card } from './ui/index.ts';

type Result = ReturnType<typeof evaluateNutrition>;
type Settings = Pick<
  NutritionInput,
  'acceptedKcal' | 'bounds' | 'strategy' | 'macros' | 'lastAdjustmentAt'
>;

const reasons: Record<Result['reason'], string> = {
  insufficient_weights: 'Insufficient data. Log at least four valid weights per week.',
  insufficient_calories: 'Insufficient data. Confirm at least five full calorie days per week.',
  off_target: 'Weekly intake differs from your target by more than 10%. Check your logs first.',
  conflicting_trends: 'Conflicting trends. Weekly averages and medians must agree on direction.',
  outlier:
    'Review flagged weights. They differ from the reference by more than 3% and remain included.',
  cooldown: 'Cooldown. Wait for 14 full IST days after the adjustment day.',
  stale: 'The evidence changed. Start a fresh preview.',
  sync_unresolved: 'Resolve pending or failed daily sync before previewing.',
  duplicate_date: 'Duplicate daily records need review.',
  invalid_date: 'A daily record has an invalid date.',
  invalid_bounds: 'Enter positive whole calorie limits with the minimum below the maximum.',
  outside_bounds: 'Your current or proposed target falls outside your calorie limits.',
  infeasible_macros: 'Protein and fat exceed the available calories. Review your settings.',
  below_range: 'Gain is below your range across the weekly comparisons.',
  above_range: 'Gain is above your range across the weekly comparisons.',
  within_range: 'Gain is within your range. Maintain the current target.',
};

const fields = [
  ['current', 'Current kcal/day', ''],
  ['min', 'Minimum kcal', ''],
  ['max', 'Maximum kcal', ''],
  ['aim', 'Gain %/week', defaultLeanBulk.targetPct],
  ['low', 'Minimum %', defaultLeanBulk.minPct],
  ['high', 'Maximum %', defaultLeanBulk.maxPct],
  ['protein', 'Protein g/kg', 2],
  ['fat', 'Fat g/kg', 0.8],
] as const;
const inputClass =
  'mt-1 block w-full min-w-0 rounded-md border border-border bg-surface-raised p-2 text-base font-mono';

function Configuration({
  today,
  onPreview,
}: {
  today: string;
  onPreview: (settings: Settings) => void;
}) {
  const [error, setError] = useState('');
  return (
    <form
      className="flex flex-col gap-3"
      autoComplete="off"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const number = (name: string) => Number(data.get(name));
        const acceptedKcal = number('current'),
          minKcal = number('min'),
          maxKcal = number('max');
        const targetPct = number('aim'),
          minPct = number('low'),
          maxPct = number('high');
        const proteinPerKg = number('protein'),
          fatPerKg = number('fat');
        const last = String(data.get('last') ?? '');
        if (
          ![acceptedKcal, minKcal, maxKcal].every((n) => Number.isSafeInteger(n) && n > 0) ||
          minKcal >= maxKcal ||
          acceptedKcal < minKcal ||
          acceptedKcal > maxKcal
        )
          return setError('Enter whole calorie limits and a current target within them.');
        if (!(0 <= minPct && minPct <= targetPct && targetPct <= maxPct && maxPct <= 0.75))
          return setError('Keep the gain target inside the range from 0 to 0.75%.');
        if (![proteinPerKg, fatPerKg].every((n) => Number.isFinite(n) && n > 0))
          return setError('Enter positive protein and fat targets.');
        if (last && (last > today || shiftDateIST(last, 0) !== last))
          return setError('Check the last adjustment date.');
        onPreview({
          acceptedKcal,
          bounds: { minKcal, maxKcal },
          strategy: { kind: 'lean_bulk', targetPct, minPct, maxPct },
          macros: { proteinPerKg, fatPerKg },
          lastAdjustmentAt: last ? new Date(last + 'T00:00:00+05:30') : undefined,
        });
      }}
    >
      <div className="grid grid-cols-2 gap-3">
        {fields.map(([name, label, value]) => (
          <label className="min-w-0" key={name}>
            {label}
            <input
              className={inputClass}
              name={name}
              required
              type="number"
              inputMode={value === '' ? 'numeric' : 'decimal'}
              step={value === '' ? 1 : 'any'}
              defaultValue={value}
            />
          </label>
        ))}
      </div>
      <label>
        Last adjustment in IST (optional)
        <input className={inputClass} type="date" name="last" max={today} />
      </label>
      {error && <p role="alert">{error}</p>}
      <Button type="submit">Calculate preview</Button>
    </form>
  );
}

function Report({ result }: { result: Result }) {
  const { weeks, rates, acceptedKcal, strategy } = result.evidence;
  const trend = weeks.at(-1);
  const macros = result.macros;
  return (
    <section className="flex flex-col gap-2" aria-live="polite">
      <h4 className="text-base font-semibold">
        {result.action === 'hold'
          ? 'No recommendation'
          : result.deltaKcal === 0
            ? 'Maintain target'
            : (result.deltaKcal > 0 ? '+' : '') + result.deltaKcal + ' kcal/day'}
      </h4>
      <p>{reasons[result.reason]}</p>
      <p className="text-muted">
        Confidence · {result.confidence} · Aim {strategy.targetPct}%/week ({strategy.minPct}–
        {strategy.maxPct}%)
      </p>
      <dl className="grid grid-cols-2 gap-3 rounded-md border border-border p-3">
        {[
          ['Trend weight', trend && trend.weightDays >= 4 ? trend.meanKg?.toFixed(2) + ' kg' : '—'],
          [
            'Est. maintenance',
            result.approximateMaintenanceKcal !== null
              ? '≈ ' + result.approximateMaintenanceKcal + ' kcal'
              : '—',
          ],
          ['Current', acceptedKcal + ' kcal'],
          ['Proposed', result.proposedKcal ? result.proposedKcal + ' kcal' : '—'],
        ].map(([label, value]) => (
          <div key={label}>
            <dt className="text-muted">{label}</dt>
            <dd className="font-mono">{value}</dd>
          </div>
        ))}
      </dl>
      {result.approximateMaintenanceKcal === null && (
        <p className="text-muted">
          Maintenance is estimated only after three qualifying calibration weeks.
        </p>
      )}
      {macros && (
        <p>
          Protein {macros.proteinG} g · Fat {macros.fatG} g · Carbs {macros.carbsG} g
        </p>
      )}
      {macros?.lowCarbs && <p>Low carbohydrate availability (under 3 g/kg).</p>}
      {rates.length > 0 && (
        <p>Weekly gain (mean) · {rates.map((r) => r.meanPct.toFixed(3) + '%').join(' / ')}</p>
      )}
      {weeks.flatMap((w) =>
        w.review.map((r) => (
          <p key={r.date}>
            {r.date} · {r.weightKg} kg vs {r.referenceKg.toFixed(2)} kg reference
          </p>
        )),
      )}
    </section>
  );
}

function Evidence({
  logs,
  settings,
  now,
}: {
  logs: NutritionInput['days'];
  settings: Settings;
  now: Date;
}) {
  const [confirmed, setConfirmed] = useState<string[]>([]);
  const eligible = logs.filter(
    (d) =>
      typeof d.calories === 'number' &&
      d.calories > 0 &&
      d.calories <= 20000 &&
      d.caloriesComplete !== false,
  );
  const days = logs.map((d) => ({ ...d, caloriesComplete: confirmed.includes(d.date) }));
  const result = evaluateNutrition({ ...settings, now, days, sync: 'clear', revision: 'preview' });
  return (
    <>
      <Report result={result} />
      {result.evidence.weeks.length > 0 && (
        <div>
          <h4 className="font-semibold">Weekly coverage · IST</h4>
          <p className="my-2 text-muted">
            Check only full days of eating. Leave partial days unchecked. Confirmations are not
            saved.
          </p>
          {result.evidence.weeks.map((w) => {
            const rows = eligible.filter((d) => d.date >= w.start && d.date <= w.end);
            return (
              <details key={w.start} className="border-t border-border py-2">
                <summary className="cursor-pointer py-1">
                  {w.start} – {w.end}
                  <span className="block text-muted">
                    {w.weightDays}/7 weights · {w.calorieDays}/7 confirmed days
                  </span>
                </summary>
                {rows.length === 0 && <p>No calorie entries available.</p>}
                {rows.map((d) => (
                  <label key={d.date} className="flex min-h-11 items-center gap-2 font-mono">
                    <input
                      className="size-5 accent-current"
                      type="checkbox"
                      checked={confirmed.includes(d.date)}
                      onChange={(e) =>
                        setConfirmed(
                          e.target.checked
                            ? [...confirmed, d.date]
                            : confirmed.filter((date) => date !== d.date),
                        )
                      }
                    />
                    {d.date} · {d.calories} kcal
                  </label>
                ))}
              </details>
            );
          })}
        </div>
      )}
    </>
  );
}

function History({ settings, now }: { settings: Settings; now: Date }) {
  const today = getTodayDateIST(now);
  const end = settings.lastAdjustmentAt ? today : getWeekRange(today).weekStart;
  const from = shiftDateIST(end, settings.lastAdjustmentAt ? -14 : -21);
  const to = shiftDateIST(end, -1);
  const [sync, setSync] = useState<NutritionInput['sync']>();
  useEffect(() => {
    const subscription = liveQuery(() =>
      db.syncQueue.where('entity').equals('daily').toArray(),
    ).subscribe({
      next: (rows) => {
        const relevant = rows.filter((row) => {
          const date = String(row.payload.date ?? row.clientId.replace(/^daily-/, ''));
          return date >= from && date <= to;
        });
        setSync(
          relevant.some((r) => r.status === 'failed')
            ? 'failed'
            : relevant.length
              ? 'pending'
              : 'clear',
        );
      },
      error: () => setSync('failed'),
    });
    return () => subscription.unsubscribe();
  }, [from, to]);
  const history = useQuery({
    queryKey: ['insights', 'nutrition-preview', from, to],
    queryFn: async () => {
      const logs: NutritionInput['days'] = await apiClient.getDailyLogs(from, to);
      // Keep only the evidence needed for this temporary preview.
      return logs.map(({ date, weightKg, calories, caloriesComplete }) => ({
        date,
        weightKg,
        calories,
        caloriesComplete,
      }));
    },
    enabled: sync === 'clear',
    retry: false,
    gcTime: 0,
    staleTime: 0,
  });
  if (!sync) return <p>Checking sync…</p>;
  if (sync !== 'clear') return <p>{reasons.sync_unresolved}</p>;
  if (history.isPaused || history.isError)
    return <p>Daily history unavailable. Reconnect and try again.</p>;
  if (!history.data) return <p>Checking daily history…</p>;
  // Any change to the underlying evidence requires fresh manual confirmation.
  const fingerprint = JSON.stringify(history.data);
  return (
    <>
      {history.isFetching && <p>Checking daily history…</p>}
      <div hidden={history.isFetching} className="space-y-3">
        <Evidence key={fingerprint} logs={history.data} settings={settings} now={now} />
      </div>
    </>
  );
}

function PreviewSession() {
  const [settings, setSettings] = useState<Settings>();
  const [now, setNow] = useState(() => new Date());
  const today = getTodayDateIST(now);
  useEffect(() => {
    const refresh = () => setNow(new Date());
    const midnight = new Date(shiftDateIST(today, 1) + 'T00:00:00+05:30');
    const timer = setTimeout(refresh, Math.max(0, midnight.getTime() - Date.now()));
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [today]);
  const cooling =
    settings?.lastAdjustmentAt &&
    evaluateNutrition({ ...settings, now, days: [], sync: 'clear', revision: 'preview' }).reason ===
      'cooldown';
  return (
    <>
      <p className="text-muted">
        Temporary settings and confirmations are not saved. Closing clears the preview.
      </p>
      <div hidden={!!settings}>
        <Configuration today={today} onPreview={setSettings} />
      </div>
      {settings && (
        <>
          <Button type="button" size="sm" onClick={() => setSettings(undefined)}>
            Edit preview settings
          </Button>
          {cooling ? (
            <p>{reasons.cooldown}</p>
          ) : (
            <History key={today} settings={settings} now={now} />
          )}
        </>
      )}
    </>
  );
}

export function NutritionPreview() {
  const [open, setOpen] = useState(false);
  return (
    <Card className="flex flex-col gap-3 text-sm">
      <button
        type="button"
        className="flex min-h-11 items-center justify-between text-left font-semibold"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        Lean bulk preview <span aria-hidden="true">{open ? '−' : '+'}</span>
      </button>
      {open && <PreviewSession />}
    </Card>
  );
}
