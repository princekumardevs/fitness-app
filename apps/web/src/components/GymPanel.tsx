import { useState } from 'react';
import {
  exerciseName,
  formatDisplayDate,
  gymDays,
  gymStart,
  gymEnd,
  gymFocus,
  hybridTraining,
  shiftDateIST,
  trainingPeriod,
  trainingWeek,
  type TrainingChoice,
} from '@fitness-app/shared';
import type { useTraining } from '../hooks/useTraining.ts';
import { Button } from './ui/index.ts';

const labels: Record<TrainingChoice, string> = {
  gym: 'Absolute Fitness · Phase 11',
  previous: 'Previous training schedule',
  original: 'Saved D1–D7 plan',
};

export function GymPanel({
  today,
  training,
  onReview,
  program,
}: {
  today: string;
  training: ReturnType<typeof useTraining>;
  onReview: () => void;
  program?: ReturnType<typeof trainingPeriod>['program'];
}) {
  const { selection, query, save } = training;
  const last = selection?.choices.at(-1);
  const resolved =
    program ?? trainingPeriod({ ...hybridTraining, training: selection }, today).program;
  const gym = resolved === 'gym';
  const original = resolved === 'original';
  const pendingGym = last?.program === 'gym' && last.from === gymStart && today < gymStart;
  const week = trainingWeek(gymStart, today);
  const complete = today > gymEnd;
  const [preview, setPreview] = useState(Math.min(12, Math.max(1, week)));
  const [pending, setPending] = useState<{ program: TrainingChoice; revision: number }>();
  const days = gymDays(preview);
  const start = shiftDateIST(gymStart, (preview - 1) * 7);
  const sets = days.flatMap((d) => d.items).reduce((sum, i) => sum + i.sets, 0);
  const readOnly = !navigator.onLine || !query.isSuccess || !selection;
  const status = complete ? 'Block complete' : week < 1 ? 'Starts 4 Jan' : `Week ${week} of 12`;
  function choose(program: TrainingChoice) {
    save.reset();
    if (selection) setPending({ program, revision: selection.revision });
  }
  return (
    <section aria-label="Gym program" className="panel grid gap-3 min-w-0 text-sm">
      <div>
        <p className="font-mono text-xs text-muted uppercase tracking-wide">
          Gym · {gym || pendingGym ? status : '12-week program'}
        </p>
        <h2 className="text-lg font-bold mt-1">{labels.gym}</h2>
        <p className="text-muted">4 Jan – 28 Mar 2027 · IST</p>
      </div>
      <div>
        <p className="font-medium">5 workouts a week · Thu &amp; Sun rest</p>
        <p className="text-muted">46 → 55 → 66 → 74 working sets per week</p>
      </div>
      {gym ? (
        <p className="font-semibold">
          {complete ? 'Choose your next plan below.' : 'Selected · ' + status}
        </p>
      ) : (
        <p className="font-semibold">
          {original ? 'Selected · Saved D1–D7 plan' : 'Selected · Hybrid schedule'}
        </p>
      )}
      {gym && week > 0 && <Button onClick={onReview}>Review block</Button>}
      <details className="border-y border-border">
        <summary className="font-semibold">Preview all 12 weeks</summary>
        <div className="grid gap-2 pb-3">
          <label className="grid gap-1">
            Gym preview week
            <select
              className="w-full rounded-md min-h-12 bg-surface-raised px-2 text-base"
              value={preview}
              onChange={(e) => setPreview(+e.target.value)}
            >
              {Array.from({ length: 12 }, (_, i) => (
                <option key={i} value={i + 1}>
                  Week {i + 1} · {formatDisplayDate(shiftDateIST(gymStart, i * 7))}
                </option>
              ))}
            </select>
          </label>
          <p className="font-semibold">
            {formatDisplayDate(start)} – {formatDisplayDate(shiftDateIST(start, 6))}
          </p>
          <p>
            {sets} working sets ·{' '}
            {preview < 4 ? `RIR ${days[0]!.items[0]!.rir}` : 'RIR 1–2 or 2 by lift'}
          </p>
          <div key={preview}>
            {days.map((d, i) => {
              const name = `${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][i]} · ${d.name}`;
              return d.kind === 'rest' ? (
                <p key={d.key} className="text-muted py-3 border-t border-border">
                  {name}
                </p>
              ) : (
                <details key={d.key} className="border-t border-border">
                  <summary>
                    {name} · {d.items.reduce((n, x) => n + x.sets, 0)} sets
                  </summary>
                  <p className="text-muted">{gymFocus(d.key)}</p>
                  <ol className="my-2 grid gap-2">
                    {d.items.map((item, index) => (
                      <li key={item.exercise}>
                        <span className="font-medium">
                          {index + 1}. {exerciseName(item.exercise)}
                        </span>
                        <p className="text-muted">
                          {item.sets} × {item.repMin}–{item.repMax}
                          {item.perSide ? ' per side' : ''} · RIR {item.rir} · {item.restSec}s rest
                        </p>
                      </li>
                    ))}
                  </ol>
                </details>
              );
            })}
          </div>
          <p>
            Review after weeks 4, 8 and 12. Warm-ups are separate. Complete both sides before
            recording one paired set.
          </p>
          <p className="text-muted">Membership date: 3 Mar. Training continues through 28 Mar.</p>
        </div>
      </details>
      {readOnly ? (
        <p className="text-muted">Reconnect to confirm your training plan.</p>
      ) : pending ? (
        <div className="grid gap-2">
          <p className="font-semibold">{labels[pending.program]}</p>
          <p>
            New workouts follow this plan{' '}
            {pending.program === 'gym' && week < 1 ? 'from 4 Jan' : 'from today'}. Saved workouts,
            nutrition and equipment stay unchanged.
          </p>
          <Button
            variant="primary"
            disabled={save.isPending}
            onClick={() => save.mutate(pending, { onSettled: () => setPending(undefined) })}
          >
            {pending.program === 'gym' ? 'Confirm Gym program' : 'Confirm change'}
          </Button>
          <Button variant="ghost" disabled={save.isPending} onClick={() => setPending(undefined)}>
            Cancel
          </Button>
        </div>
      ) : (
        <>
          {!gym && !pendingGym && !complete && (
            <Button variant="primary" onClick={() => choose('gym')}>
              Select Gym program
            </Button>
          )}
          {last && last.program !== 'previous' && (
            <Button onClick={() => choose('previous')}>Return to previous schedule</Button>
          )}
          {!original && (gym || pendingGym || complete) && (
            <Button onClick={() => choose('original')}>Use saved D1–D7 plan</Button>
          )}
        </>
      )}
      {save.isError && (
        <p role="alert">Plan change unconfirmed. Check the current selection and try again.</p>
      )}
      {save.isSuccess && <p role="status">Training plan saved. Open Today to continue.</p>}
    </section>
  );
}
