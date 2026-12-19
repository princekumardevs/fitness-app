import { NutritionDashboard } from './NutritionDashboard.tsx';
import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { liveQuery } from 'dexie';
import {
  defaultLeanBulk,
  type NutritionResult,
  type NutritionReview,
  type NutritionChoice,
  getTodayDateIST,
  getWeekRange,
  shiftDateIST,
  type NutritionInput,
  type NutritionGoal,
  type LeanBulkConfig,
} from '@fitness-app/shared';
import { apiClient } from '../api/client.ts';
import { db } from '../db/index.ts';
import { Button, Card } from './ui/index.ts';

type Result = NutritionResult;
type Settings = LeanBulkConfig & Pick<NutritionGoal, 'revision' | 'lastAdjustmentAt'>;

const reasons: Record<Result['reason'], string> = {
  insufficient_weights: 'Insufficient data. Log at least four valid weights per week.',
  insufficient_calories: 'Insufficient data. Confirm at least five full calorie days per week.',
  off_target: 'Weekly intake differs from your target by more than 10%. Check your logs first.',
  conflicting_trends: 'Conflicting trends. Weekly averages and medians must agree on direction.',
  outlier:
    'Review flagged weights. They differ from the reference by more than 3% and remain included.',
  cooldown: 'Cooldown. Wait for 14 full IST days after the adjustment day.',
  stale: 'The evidence changed. Refresh the recommendation.',
  sync_unresolved: 'Resolve pending or failed daily sync before reviewing.',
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
  goal,
  onSave,
  pending,
}: {
  goal: NutritionGoal;
  onSave: (config: LeanBulkConfig) => void;
  pending: boolean;
}) {
  const c = goal.config;
  const values = {
    current: c?.acceptedKcal,
    min: c?.bounds.minKcal,
    max: c?.bounds.maxKcal,
    aim: c?.strategy.targetPct,
    low: c?.strategy.minPct,
    high: c?.strategy.maxPct,
    protein: c?.macros.proteinPerKg,
    fat: c?.macros.fatPerKg,
  };
  const [error, setError] = useState('');
  return (
    <form
      className="flex flex-col gap-3"
      autoComplete="off"
      onSubmit={(event) => {
        event.preventDefault();
        setError('');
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
        if (
          ![acceptedKcal, minKcal, maxKcal].every((n) => Number.isSafeInteger(n) && n > 0) ||
          maxKcal > 20000 ||
          minKcal >= maxKcal ||
          acceptedKcal < minKcal ||
          acceptedKcal > maxKcal
        )
          return setError(
            'Enter whole calorie limits up to 20,000 and a current target within them.',
          );
        if (!(0 <= minPct && minPct <= targetPct && targetPct <= maxPct && maxPct <= 0.75))
          return setError('Keep the gain target inside the range from 0 to 0.75%.');
        if (![proteinPerKg, fatPerKg].every((n) => Number.isFinite(n) && n > 0 && n <= 20000))
          return setError('Enter positive protein and fat targets.');
        onSave({
          acceptedKcal,
          bounds: { minKcal, maxKcal },
          strategy: { kind: 'lean_bulk', targetPct, minPct, maxPct },
          macros: { proteinPerKg, fatPerKg },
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
              defaultValue={values[name] ?? value}
            />
          </label>
        ))}
      </div>
      <p>
        Saving confirms this target and enables adaptive nutrition online.
        {c && ' Changes restart three-week calibration.'}
      </p>
      {error && <p role="alert">{error}</p>}
      <Button type="submit" disabled={pending}>
        {goal.enabled ? 'Save changes' : 'Confirm target and enable'}
      </Button>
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
        {result.confidence === 'insufficient'
          ? 'Not enough reliable evidence to adjust'
          : 'Confidence · ' + result.confidence}{' '}
        · Aim {strategy.targetPct}%/week ({strategy.minPct}–{strategy.maxPct}%)
      </p>
      <dl className="grid grid-cols-2 gap-3 rounded-md border border-border p-3">
        {[
          [
            'Review trend weight',
            trend && trend.weightDays >= 4 ? trend.meanKg?.toFixed(2) + ' kg' : '—',
          ],
          [
            'Est. maintenance',
            result.approximateMaintenanceKcal !== null
              ? '≈ ' + result.approximateMaintenanceKcal + ' kcal'
              : '—',
          ],
          ['Current target', acceptedKcal + ' kcal'],
          ['Weekly mean gain', rates.length ? rates.at(-1)!.meanPct.toFixed(2) + '%' : '—'],
          [
            'Est. target surplus',
            result.approximateMaintenanceKcal !== null
              ? acceptedKcal - result.approximateMaintenanceKcal + ' kcal/day'
              : '—',
          ],
          ['Suggested target', result.proposedKcal ? result.proposedKcal + ' kcal' : '—'],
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
          Proposed targets · Protein {macros.proteinG} g · Fat {macros.fatG} g · Carbs{' '}
          {macros.carbsG} g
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

function Evidence({ review, onSelectDate }: { review: NutritionReview } & CoachProps) {
  const { days: logs, result } = review;
  return (
    <>
      <Report result={result} />
      {result.deltaKcal !== 0 && (
        <DecisionControls key={result.evidence.snapshot.revision} review={review} />
      )}

      {result.evidence.weeks.length > 0 && (
        <div>
          <h4 className="font-semibold">Days logged · IST</h4>
          <p>
            Five complete days per week ·{' '}
            {result.evidence.weeks.filter((w) => w.calorieDays >= 5 && w.weightDays >= 4).length}/
            {result.evidence.weeks.length} weeks with enough logs
          </p>
          <p className="my-2 text-muted">
            Confirm full days in Daily Metrics for the selected date.
          </p>
          {result.evidence.weeks.map((w) => {
            const rows = logs.filter((d) => d.date >= w.start && d.date <= w.end);
            return (
              <details key={w.start} className="border-t border-border py-2">
                <summary className="cursor-pointer py-1">
                  {w.start} – {w.end}
                  <span className="block text-muted">
                    {w.weightDays}/7 weights · {w.calorieDays}/7 confirmed days
                  </span>
                </summary>
                {rows.length === 0 && <p>No calorie entries available.</p>}
                {onSelectDate &&
                  Array.from({ length: 7 }, (_, i) => shiftDateIST(w.start, i)).map((date) =>
                    rows.some((d) => d.date === date && d.caloriesComplete) ? null : (
                      <button
                        className="min-h-11 underline mr-2"
                        key={date}
                        onClick={() => onSelectDate(date)}
                      >
                        Review {date}
                      </button>
                    ),
                  )}
                {rows.map((d) => (
                  <p key={d.date} className="font-mono">
                    {d.date} · {d.calories ?? '—'} kcal ·{' '}
                    {d.caloriesComplete ? 'Confirmed' : 'Unconfirmed'}
                  </p>
                ))}
              </details>
            );
          })}
        </div>
      )}
    </>
  );
}

function relevantDailyRows(from: string, to: string) {
  return db.syncQueue
    .where('entity')
    .equals('daily')
    .filter((row) => {
      const date = String(row.payload.date ?? row.clientId.replace(/^daily-/, ''));
      return date >= from && date <= to;
    })
    .toArray();
}

type CoachProps = {
  onSelectDate?: (date: string) => void;
  onToggle?: (open: boolean) => void;
  onAskCoach?: (question: string) => void;
};
function Recommendation({
  settings,
  now,
  onSelectDate,
  onAskCoach,
}: { settings: Settings; now: Date } & CoachProps) {
  const today = getTodayDateIST(now);
  const end = settings.lastAdjustmentAt ? today : getWeekRange(today).weekStart;
  const from = shiftDateIST(end, settings.lastAdjustmentAt ? -14 : -21);
  const to = shiftDateIST(end, -1);
  const [sync, setSync] = useState<NutritionInput['sync']>();
  useEffect(() => {
    const subscription = liveQuery(() => relevantDailyRows(from, to)).subscribe({
      next: (relevant) => {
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
    queryKey: ['insights', 'nutrition-preview', settings.revision, from, to],
    queryFn: () => apiClient.getNutritionReview(),
    enabled: sync === 'clear',
    retry: false,
    refetchOnWindowFocus: true,
    gcTime: 0,
    staleTime: 0,
  });
  if (!sync) return <p>Checking sync…</p>;
  if (sync !== 'clear')
    return (
      <p>
        {sync === 'failed' ? 'Sync failed.' : 'Pending sync.'} {reasons.sync_unresolved}
      </p>
    );
  if (history.isPaused || history.isError)
    return <p>Recommendation unavailable. Reconnect and reopen Lean bulk.</p>;
  if (!history.data) return <p>Checking daily history…</p>;
  if (history.isFetching) return <p>Checking daily history…</p>;
  const review = history.data;
  if (
    review.goalRevision !== settings.revision ||
    review.from !== from ||
    review.to !== to ||
    review.result.evidence.snapshot.dateIST !== today
  )
    return <p>Stale recommendation. Goal or date changed. Reopen to refresh.</p>;
  if (review.dismissed)
    return <p>Dismissed for this evidence. Current target {settings.acceptedKcal} kcal/day.</p>;
  return (
    <>
      <Evidence review={review} onSelectDate={onSelectDate} />
      {onAskCoach && (
        <Button
          size="sm"
          onClick={() =>
            onAskCoach('Explain my current adaptive nutrition recommendation and weekly context.')
          }
        >
          Explain with coach
        </Button>
      )}
    </>
  );
}

const decisionsKey = ['nutrition-decisions'];
function DecisionHistory() {
  const [open, setOpen] = useState(false);
  const query = useQuery({
    queryKey: decisionsKey,
    queryFn: () => apiClient.getNutritionDecisions(),
    enabled: open,
    retry: false,
    staleTime: 0,
  });
  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer py-2 font-semibold">Decision history</summary>
      {open &&
        (query.isError || query.isPaused ? (
          <p>History unavailable.</p>
        ) : query.isFetching ? (
          <p>Checking history…</p>
        ) : query.data?.length ? (
          <ol className="max-h-60 overflow-y-auto">
            {query.data.map((row) => (
              <li key={row.revision} className="border-t border-border py-2">
                {getTodayDateIST(new Date(row.decidedAt))} ·{' '}
                {row.outcome === 'manual'
                  ? 'Manual change'
                  : row.outcome === 'accepted'
                    ? 'Accepted'
                    : 'Dismissed proposal'}{' '}
                · {row.previousKcal} → {row.proposedKcal} kcal
                <p className="text-muted">
                  {row.reason === 'manual' ? 'User-confirmed target' : reasons[row.reason]}
                </p>
              </li>
            ))}
          </ol>
        ) : (
          <p>No decisions yet.</p>
        ))}
    </details>
  );
}

function DecisionControls({ review }: { review: NutritionReview }) {
  const client = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const { result, from, to } = review;
  const request = useMutation({
    retry: false,
    networkMode: 'always',
    mutationFn: async (choice: NutritionChoice) => {
      if ((await relevantDailyRows(from, to)).length) throw new Error('sync');
      if (!navigator.onLine || getTodayDateIST() !== result.evidence.snapshot.dateIST)
        throw new Error('refresh');
      return apiClient.decideNutrition(choice);
    },
    onSuccess: async () => {
      await Promise.all(
        [goalKey, decisionsKey, ['insights', 'nutrition-preview']].map((queryKey) =>
          client.invalidateQueries({ queryKey }),
        ),
      );
    },
    onError: () => {
      void client.invalidateQueries({ queryKey: decisionsKey });
    },
  });
  const send = (outcome: NutritionChoice['outcome']) =>
    request.mutate({
      outcome,
      revision: result.evidence.snapshot.revision,
      proposedKcal: result.proposedKcal!,
      confirmed: true,
    });
  if (request.isPending || request.isSuccess) return <p role="status">Updating decision…</p>;
  if (request.isError && 'status' in request.error && request.error.status === 409)
    return (
      <div role="alert">
        This recommendation is out of date.
        <Button size="sm" onClick={() => void client.invalidateQueries({ queryKey: goalKey })}>
          Refresh recommendation
        </Button>
      </div>
    );
  if (request.isError)
    return (
      <div role="alert">
        Decision unconfirmed. Check history or reopen for a fresh review.
        <Button size="sm" onClick={() => request.variables && request.mutate(request.variables)}>
          Retry same decision
        </Button>
      </div>
    );
  return confirm ? (
    <div className="space-y-2">
      <p>
        Change {result.evidence.acceptedKcal} to {result.proposedKcal} kcal/day and start a 14-day
        cooldown?
      </p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => send('accepted')}>
          Confirm target change
        </Button>
        <Button size="sm" onClick={() => setConfirm(false)}>
          Cancel
        </Button>
      </div>
    </div>
  ) : (
    <div className="flex flex-wrap gap-2">
      <Button size="sm" onClick={() => setConfirm(true)}>
        Review change
      </Button>
      <Button size="sm" onClick={() => send('dismissed')}>
        Dismiss
      </Button>
    </div>
  );
}

const goalKey = ['settings', 'nutrition'];
function PreviewSession({ onToggle, onSelectDate, onAskCoach }: CoachProps) {
  const client = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  const query = useQuery({
    queryKey: goalKey,
    queryFn: () => apiClient.getNutritionGoal(),
    retry: false,
    staleTime: 0,
    gcTime: 30 * 60 * 1000,
    refetchOnWindowFocus: true,
    refetchOnReconnect: 'always',
  });
  const save = useMutation({
    networkMode: 'always',
    mutationFn: async (change: Parameters<typeof apiClient.saveNutritionGoal>[0]) => {
      if (!navigator.onLine) throw new Error('Offline');
      return apiClient.saveNutritionGoal(change);
    },
    onSuccess: async (saved) => {
      await client.cancelQueries({ queryKey: goalKey });
      client.setQueryData(goalKey, saved);
      void client.invalidateQueries({ queryKey: decisionsKey });
      setEditing(false);
    },
  });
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
  const goal = query.data;
  if (query.isError || query.isPaused || !online)
    return goal?.enabled && goal.config ? (
      <>
        <p>Stale settings · Read only. Reconnect to review changes.</p>
        <NutritionDashboard onToggle={onToggle} goal={goal} today={today} stale />
      </>
    ) : (
      <p>Settings unavailable. Reconnect and reopen Lean bulk.</p>
    );
  if (!goal || (query.isFetching && goal.enabled && !editing)) return <p>Checking settings…</p>;
  const change = (config: LeanBulkConfig, enabled: boolean) =>
    save.mutate({ version: 1, revision: goal.revision, enabled, config, confirmTarget: true });
  const calibrating =
    goal.resetDate && shiftDateIST(getWeekRange(today).weekStart, -21) <= goal.resetDate;
  return (
    <>
      <p role="status">
        {save.isPending
          ? 'Saving online…'
          : save.isError
            ? 'Settings unavailable'
            : goal.enabled
              ? 'Adaptive nutrition enabled · Saved'
              : 'Adaptive nutrition off'}
      </p>
      <DecisionHistory />
      {save.isError && (
        <p role="alert">Save unconfirmed. Reconnect and reopen to check the latest settings.</p>
      )}
      {!goal.enabled || !goal.config || editing ? (
        <>
          <Configuration
            key={goal.revision}
            goal={goal}
            pending={save.isPending}
            onSave={(config) => change(config, true)}
          />
          {goal.enabled && (
            <Button size="sm" disabled={save.isPending} onClick={() => setEditing(false)}>
              Cancel
            </Button>
          )}
        </>
      ) : (
        <>
          {!save.isPending && !save.isError && (
            <NutritionDashboard onToggle={onToggle} goal={goal} today={today} />
          )}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={save.isPending} onClick={() => setEditing(true)}>
              Edit goal
            </Button>
            <Button
              size="sm"
              disabled={save.isPending}
              onClick={() => goal.config && change(goal.config, false)}
            >
              Disable
            </Button>
          </div>
          {!save.isPending &&
            !save.isError &&
            (calibrating ? (
              <p>
                Calibration needs three full IST weeks after {goal.resetDate}. Target{' '}
                {goal.config.acceptedKcal} kcal/day.
              </p>
            ) : (
              <Recommendation
                onSelectDate={onSelectDate}
                onAskCoach={onAskCoach}
                key={today + goal.revision}
                settings={{
                  ...goal.config,
                  revision: goal.revision,
                  lastAdjustmentAt: goal.lastAdjustmentAt,
                }}
                now={now}
              />
            ))}
        </>
      )}
    </>
  );
}

export function NutritionPreview({ onToggle, onSelectDate, onAskCoach }: CoachProps) {
  const [open, setOpen] = useState(false);
  return (
    <Card className="min-w-0 flex flex-col gap-3 text-sm [overflow-wrap:anywhere]">
      <button
        type="button"
        className="flex min-h-11 items-center justify-between text-left font-semibold"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
          onToggle?.(false);
        }}
      >
        <span>
          Lean bulk
          <small aria-hidden="true" className="block text-muted font-normal">
            Calorie targets and weekly reviews
          </small>
        </span>{' '}
        <span aria-hidden="true">{open ? '−' : '+'}</span>
      </button>
      {open && (
        <PreviewSession onToggle={onToggle} onSelectDate={onSelectDate} onAskCoach={onAskCoach} />
      )}
    </Card>
  );
}
