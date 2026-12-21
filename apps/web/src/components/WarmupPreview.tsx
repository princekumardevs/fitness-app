import { useRef, useState } from 'react';
import {
  loadLabel,
  warmupSteps,
  type EquipmentProfile,
  type EquipmentAdvice,
  type ISetLog,
} from '@fitness-app/shared';
import { Button } from './ui/Button.tsx';

export type LogWarmup = (
  row: Required<Pick<ISetLog, 'exercise' | 'load' | 'loadUnit' | 'reps'>>,
) => Promise<void>;

export function WarmupPreview({
  slug,
  profile,
  advice,
  sets,
  onLog,
}: {
  slug: string;
  profile: EquipmentProfile;
  advice: EquipmentAdvice;
  sets: ISetLog[];
  onLog: LogWarmup;
}) {
  const plan = warmupSteps(slug, profile, advice);
  const logged = sets.filter((s) => !s.deletedAt);
  if (
    !plan ||
    logged.some(
      (s) =>
        !s.isWarmup ||
        s.loadUnit !== plan.unit ||
        !s.reps ||
        !s.load ||
        (s.status && s.status !== 'done'),
    )
  )
    return null;
  const highest = Math.max(0, ...logged.map((s) => s.load ?? 0));
  if (logged.length >= plan.steps.length || !plan.lighter.some((n) => n > highest)) return null;
  return (
    <details className="rounded-md border border-border px-3">
      <summary>Preview warm-up</summary>
      <Steps
        key={`${slug}:${plan.load}:${plan.lighter.join()}`}
        slug={slug}
        plan={plan}
        count={logged.length}
        highest={highest}
        onLog={onLog}
      />
    </details>
  );
}

function Steps({
  slug,
  plan,
  count,
  highest,
  onLog,
}: {
  slug: string;
  plan: NonNullable<ReturnType<typeof warmupSteps>>;
  count: number;
  highest: number;
  onLog: LogWarmup;
}) {
  const [steps, setSteps] = useState(plan.steps);
  const unit = loadLabel(slug, plan.unit);
  const valid = steps.every(
    (step, i) =>
      i < count ||
      (step.load > (i === count ? highest : steps[i - 1]!.load) &&
        Number.isInteger(step.reps) &&
        step.reps >= 1 &&
        step.reps <= 100),
  );
  return (
    <div className="grid gap-3 pb-3 text-sm">
      <p>
        Working load: {plan.load} {unit}. Warm-ups don’t count toward your target.
      </p>
      {steps.map((step, i) =>
        i < count ? null : (
          <div key={i} className="grid grid-cols-2 gap-2">
            <label className="grid min-w-0 gap-1">
              {unit}
              <select
                className="min-h-12"
                aria-label={`Warm-up ${i + 1} ${unit}`}
                value={step.load}
                onChange={(e) =>
                  setSteps(
                    steps.map((s, j) => (j === i ? { ...s, load: Number(e.target.value) } : s)),
                  )
                }
              >
                {plan.lighter.map((value) => (
                  <option key={value} disabled={value <= highest}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid min-w-0 gap-1">
              Reps
              <input
                className="min-h-12"
                type="number"
                inputMode="numeric"
                min="1"
                max="100"
                aria-label={`Warm-up ${i + 1} reps`}
                value={step.reps || ''}
                onChange={(e) =>
                  setSteps(
                    steps.map((s, j) => (j === i ? { ...s, reps: Number(e.target.value) } : s)),
                  )
                }
              />
            </label>
          </div>
        ),
      )}
      {!valid && <p role="alert">Choose increasing weights and 1–100 reps per step.</p>}
      <LogStep
        key={count}
        number={count + 1}
        valid={valid}
        save={() => onLog({ exercise: slug, loadUnit: plan.unit, ...steps[count]! })}
      />
    </div>
  );
}

// The committed row advances the step. Keep the lock through that render,
// even if a network response arrives before React updates the set list.
function LogStep({
  number,
  valid,
  save,
}: {
  number: number;
  valid: boolean;
  save: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const submitting = useRef(false);
  async function log() {
    if (!valid || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setFailed(false);
    try {
      await save();
    } catch {
      submitting.current = false;
      setBusy(false);
      setFailed(true);
    }
  }
  return (
    <>
      {failed && <p role="alert">Couldn’t log this warm-up. Check device storage and retry.</p>}
      <Button disabled={!valid || busy} onClick={log}>
        Log warm-up {number}
      </Button>
    </>
  );
}
