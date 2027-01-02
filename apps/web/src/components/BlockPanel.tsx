import { liveQuery } from 'dexie';
import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  exerciseName,
  timed,
  formatDisplayDate,
  phase,
  shiftDateIST,
  defaultStart,
  cutEnd,
  trainingWeek,
  mealDay,
  cutReview,
  hybridDays,
  type Block,
  type TrainingSchedule,
  type Options,
  type IDailyLog,
} from '@fitness-app/shared';
import { api } from '../api/client.ts';
import { Button, Card } from './ui/index.ts';
import { db } from '../db/index.ts';

export const blockKey = ['settings', 'block'];
export function useBlockSave() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.setBlock,
    onSuccess: (saved) => {
      client.setQueryData(blockKey, saved);
      void client.invalidateQueries({ queryKey: ['insights'] });
      void client.invalidateQueries({ queryKey: ['settings', 'nutrition'] });
    },
  });
}
type Props = {
  collapsed?: boolean;
  preview?: boolean;
  onReview?: () => void;
  readOnly?: boolean;
  schedule: TrainingSchedule;
  block: Block | null;
  today: string;
  day: string;
  options: Options;
  setOptions: (o: Options) => void;
};
export function BlockPanel({
  collapsed,
  preview,
  onReview,
  readOnly,
  schedule,
  block,
  today,
  day,
  options: o,
  setOptions,
}: Props) {
  const [start, setStart] = useState(schedule.start);
  const [bars, setBars] = useState(schedule.bars);
  const [pike, setPike] = useState(schedule.pike);
  const [diet, setDiet] = useState<Block['diet']>();
  const [error, setError] = useState(false);
  const save = useBlockSave();
  const week = trainingWeek(schedule.start, today);
  const [selectedWeek, setWeek] = useState(Math.min(12, Math.max(1, week)));
  const monday = start && new Date(start).getUTCDay() === 1;
  const option = (key: keyof Options, title: string) => (
    <label className="flex gap-2 items-center min-h-11">
      <input
        type="checkbox"
        checked={!!o[key]}
        onChange={(e) => setOptions({ ...o, [key]: e.target.checked })}
      />
      {title}
    </label>
  );
  return (
    <section className="mx-auto w-full mb-3 max-w-xl text-sm">
      {preview && (
        <details open={!collapsed} className="rounded-lg bg-surface p-3">
          <summary className="cursor-pointer font-semibold py-2">
            {collapsed
              ? 'Hybrid plan and meal settings'
              : week > 12
                ? 'Training complete · Review'
                : week < 1
                  ? 'Hybrid starts ' + formatDisplayDate(schedule.start)
                  : 'Hybrid · Week ' + week + ' of 12'}
          </summary>
          <div className="grid gap-2 pt-2">
            {onReview && week > 0 && <Button onClick={onReview}>Review block</Button>}
            <label>
              Program week{' '}
              <select value={selectedWeek} onChange={(e) => setWeek(Number(e.target.value))}>
                {Array.from({ length: 12 }, (_, i) => (
                  <option key={i} value={i + 1}>
                    {i + 1} · {formatDisplayDate(shiftDateIST(schedule.start, i * 7))}
                  </option>
                ))}
              </select>
            </label>
            {hybridDays(
              schedule,
              shiftDateIST(schedule.start, (selectedWeek - 1) * 7),
              selectedWeek === week ? o : {},
            ).map((d, i) => (
              <details key={d.key}>
                <summary>
                  {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][i]} · {d.name}
                </summary>
                {d.kind === 'rest' && (
                  <p className="text-muted">
                    {d.key === 'D6'
                      ? selectedWeek <= 2
                        ? 'Skip Saturday during re-entry.'
                        : 'Choose Home or Park from Today after consistent lower days.'
                      : 'Rest day'}
                  </p>
                )}
                {d.items.map((x) => (
                  <p className="py-2" key={x.exercise}>
                    {exerciseName(x.exercise)} · {x.sets} × {x.repMin}–{x.repMax}
                    {timed(x.exercise) ? 's' : ''} {x.perSide ? 'per side' : ''} · {x.restSec}s rest
                    <br />
                    {x.rir === 'Practice' ? 'Skill practice' : 'RIR ' + x.rir}
                  </p>
                ))}
              </details>
            ))}
            <details>
              <summary>Progression and skill goals</summary>
              <div className="space-y-2 text-muted">
                <p>
                  Weeks 1–2 · Easy holds, assisted pistols and 1–2 working sets per lower-body
                  exercise at 3 RIR. Rest on Saturday.
                </p>
                <p>
                  Weeks 3–4 · Build to full volume as recovery allows. Add one Saturday option only
                  after both lower days are consistent.
                </p>
                <p>
                  Weeks 5–12 · Add reps or hold time first. When all sets reach the top of the range
                  at target RIR, increase load if available. At 15 kg per hand use pauses or a
                  harder variation. For persistent fatigue, use a lighter week.
                </p>
                <p>
                  Skills · Aim for a controlled 30–45 second wall hold with a safe exit, three
                  30-second L-sits and five controlled pistols per leg. At the park, build toward
                  one clean muscle-up with high pulls, assisted transitions and dips.
                </p>
              </div>
            </details>
            {block && (
              <details>
                <summary>Saved meal reference</summary>
                {block.diet.meals.map((meal, i) => (
                  <p key={i}>{meal}</p>
                ))}
                <p>{block.diet.notes}</p>
              </details>
            )}
            {!readOnly && (
              <details open={!!block}>
                <summary>
                  {block ? 'Training settings' : 'Optional meal reference and targets'}
                </summary>
                {!block && (
                  <>
                    <label>
                      First Monday{' '}
                      <input
                        className="bg-surface-raised p-2"
                        type="date"
                        value={start}
                        onChange={(e) => setStart(e.target.value)}
                      />
                    </label>
                    <p>
                      {monday ? 'Through ' + shiftDateIST(start, 83) : 'Choose a Monday'} · Four
                      required sessions per week
                    </p>
                    <p>
                      Import your private meal reference. Cut runs {defaultStart} through {cutEnd}.
                      Saved bulk settings stay separate. Maintenance requires a new decision.
                    </p>
                    <input
                      className="w-full min-w-0"
                      aria-label="Private meal reference"
                      type="file"
                      accept=".json"
                      onChange={async (e) => {
                        setDiet(undefined);
                        setError(false);
                        try {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const data = JSON.parse(await file.text());
                          if (
                            !Number.isInteger(data.kcal) ||
                            !Number.isInteger(data.protein) ||
                            !Number.isInteger(data.fat) ||
                            data.meals?.length !== 6 ||
                            !data.meals.every((m: unknown) => typeof m === 'string')
                          )
                            throw Error();
                          setDiet(data);
                        } catch {
                          setError(true);
                        }
                      }}
                    />
                    {error && <p role="alert">Choose the meal reference JSON file.</p>}
                    {diet && (
                      <p>
                        Daily target · {diet.kcal} kcal · {diet.protein} g protein · {diet.fat} g
                        fat · {(diet.kcal - 4 * diet.protein - 9 * diet.fat) / 4} g carbs
                      </p>
                    )}
                  </>
                )}
                <details open>
                  <summary>Equipment substitutions</summary>
                  <label className="flex items-center gap-2 min-h-11 py-2">
                    <input
                      type="checkbox"
                      checked={bars}
                      onChange={(e) => setBars(e.target.checked)}
                    />{' '}
                    Verified load-rated pull-up setup
                  </label>
                  <label className="flex items-center gap-2 min-h-11 py-2">
                    <input
                      type="checkbox"
                      checked={pike}
                      onChange={(e) => setPike(e.target.checked)}
                    />{' '}
                    Clean pike push-ups possible
                  </label>
                  {block ? (
                    <Button
                      disabled={save.isPending}
                      onClick={() => save.mutate({ action: 'equipment', bars, pike })}
                    >
                      Save substitutions
                    </Button>
                  ) : (
                    <Button
                      disabled={!diet || !monday || save.isPending}
                      onClick={() =>
                        diet &&
                        save.mutate({ action: 'activate', block: { start, bars, pike, diet } })
                      }
                    >
                      Confirm plan and targets
                    </Button>
                  )}
                </details>
                {save.isError && (
                  <p role="alert">Plan unconfirmed. Check the file and reconnect to retry.</p>
                )}
              </details>
            )}
          </div>
        </details>
      )}
      {!preview &&
        week >= 1 &&
        week <= 12 &&
        !['D3', 'D7'].includes(day) &&
        (day !== 'D6' || week > 2) && (
          <details className="panel">
            <summary>Workout options &amp; warm-up</summary>
            <p>
              Warm up 5–10 min with movement, wrist prep and lighter loads. Skills first. Stop
              before form breaks.
            </p>
            <p>
              {week <= 2
                ? 'Easy handstands and pistols. Lower work at 3 RIR. Skip Saturday.'
                : week <= 4
                  ? 'Build to full volume if recovered.'
                  : 'Progress reps, duration or difficulty.'}
            </p>
            {['D2', 'D5'].includes(day) && (
              <>
                {option('minimum', 'Minimum leg day · 15–25 min')}
                {day === 'D5' && o.minimum && option('rdl', 'Use RDL instead of squat')}
                {week <= 2 && option('one', 'One working set per exercise')}
              </>
            )}
            {day === 'D1' && option('cap', 'Incline press at 15 kg per hand')}
            {week > 4 && option('easy', 'Persistent fatigue · reduce this week’s sets at 3–4 RIR')}
            {day === 'D6' && week > 2 && (
              <>
                {week <= 4 && option('consistent', 'Both lower days consistent')}
                {(week > 4 || o.consistent) && (
                  <>
                    <label>
                      Optional Saturday{' '}
                      <select
                        className="p-3 bg-surface"
                        value={o.saturday ?? 'Rest'}
                        onChange={(e) =>
                          setOptions({ ...o, saturday: e.target.value as Options['saturday'] })
                        }
                      >
                        <option>Rest</option>
                        <option>Home</option>
                        {schedule.bars && <option>Park</option>}
                      </select>
                    </label>
                    <p>
                      {o.saturday === 'Home'
                        ? '30–40 min. Warm wrists and shoulders. Skip pressing if fatigued.'
                        : o.saturday === 'Park'
                          ? '30–45 min. Secure bars only. Clean symmetrical transitions, no chicken-wing reps.'
                          : ''}
                    </p>
                  </>
                )}
              </>
            )}
          </details>
        )}
    </section>
  );
}

export function CutPanel({
  block,
  date,
  today,
  log,
  onAsk,
}: {
  block: Block;
  date: string;
  today: string;
  log?: IDailyLog | null;
  onAsk?: (q: string) => void;
}) {
  const save = useBlockSave();
  const [kcal, setKcal] = useState('');
  const [decline, setDecline] = useState(false);
  const [pending, setPending] = useState(true);
  React.useEffect(() => {
    const sub = liveQuery(() => db.syncQueue.where('entity').equals('daily').count()).subscribe({
      next: (n) => setPending(n > 0),
      error: () => setPending(true),
    });
    return () => sub.unsubscribe();
  }, []);
  const rows = useQuery({
    enabled: !pending,
    staleTime: 0,
    queryKey: ['insights', 'cut', today],
    queryFn: async () => {
      const logs = await api.getDailyLogs(defaultStart, cutEnd);
      if (await db.syncQueue.filter((q) => q.entity === 'daily').count())
        throw Error('Sync pending');
      return logs;
    },
    retry: false,
  });
  const { diet } = block;
  const { meals, estimate } = mealDay(diet, date);
  const ready = !pending && !rows.isError && !rows.isFetching && rows.data;
  const review = cutReview(ready || [], today, decline);
  const mode = phase(block, today);
  return (
    <Card className="grid gap-3 text-sm">
      {phase(block, date) === 'cut' && (
        <>
          <h3 className="font-bold">Mini-cut · Actual / target</h3>
          <p>
            {log?.calories ?? '—'} / {diet.kcal} kcal · {log?.proteinG ?? '—'} / {diet.protein} g
            protein
          </p>
          <p>
            Fat ≈ {diet.fat} g · Carbs ≈ {(diet.kcal - 4 * diet.protein - 9 * diet.fat) / 4} g
          </p>
          <details>
            <summary className="cursor-pointer py-2">Meals · estimate {estimate}</summary>
            {meals.map((m, i) => (
              <p key={i} className="my-2">
                {m}
              </p>
            ))}
            <p>{diet.notes}</p>
          </details>
        </>
      )}
      {mode === 'review' && (
        <>
          <p>
            Cut complete. Final weekly loss {review.loss?.toFixed(2) ?? '—'} kg. Review maintenance
            before setting a new target.
          </p>
          <input
            type="number"
            placeholder="Maintenance kcal"
            className="p-3 bg-surface-raised"
            value={kcal}
            onChange={(e) => setKcal(e.target.value)}
          />
          <Button
            disabled={save.isPending || !Number.isInteger(+kcal) || +kcal <= 0 || +kcal > 20000}
            onClick={() => save.mutate({ action: 'maintenance', kcal: +kcal })}
          >
            Confirm maintenance target
          </Button>
          {save.isError && <p>Couldn’t confirm. Reconnect and retry.</p>}
        </>
      )}
      {mode === 'maintenance' && <p>Maintenance · {block.maintenance} kcal/day</p>}
      {mode === 'cut' && (
        <>
          <p>Completed-week loss · {review.loss?.toFixed(2) ?? '—'} kg · aim 0.30–0.45 kg/week</p>
          <label>
            <input
              type="checkbox"
              checked={decline}
              onChange={(e) => setDecline(e.target.checked)}
            />{' '}
            Strength or recovery declining
          </label>
          <p>
            {ready
              ? review.advice
              : pending || rows.isError
                ? 'Sync daily logs to review.'
                : 'Checking complete weeks…'}
          </p>
          {onAsk && (
            <Button onClick={() => onAsk('Explain my current nutrition review')}>
              Explain with Coach
            </Button>
          )}
        </>
      )}
    </Card>
  );
}
