import {
  exerciseName,
  isSkill,
  loadLabel,
  timed,
  gymLoadLabel,
  type ISetLog,
} from '@fitness-app/shared';
import { useRef, useState } from 'react';
import { GYM_RIR_OPTIONS, RIR_OPTIONS } from './SetRow.tsx';
import { Button } from './ui/Button.tsx';
import { Portal } from './ui/Portal.tsx';

export type CopiedSet = Pick<
  ISetLog,
  'exercise' | 'loadUnit' | 'load' | 'reps' | 'seconds' | 'rir' | 'assistance'
>;

interface CopySetDialogProps {
  gym?: boolean;
  source: ISetLog;
  perSide?: boolean;
  onCancel: () => void;
  onConfirm: (copy: CopiedSet) => Promise<void>;
}

export function CopySetDialog({ gym, source, perSide, onCancel, onConfirm }: CopySetDialogProps) {
  const { exercise, loadUnit } = source;
  const hold = timed(exercise);
  const skill = isSkill(exercise);
  const [load, setLoad] = useState(String(source.load ?? ''));
  const [amount, setAmount] = useState(String(hold ? source.seconds : source.reps));
  const [rir, setRir] = useState<number>();
  const [assistance, setAssistance] = useState('');
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const max = hold ? 3600 : 100;
  const validLoad = load === '' || (Number(load) >= 0 && Number(load) <= 200);
  const validAmount =
    Number.isInteger(Number(amount)) && Number(amount) > 0 && Number(amount) <= max;
  const ready = validLoad && validAmount && (skill || rir != null);
  const field =
    'block w-full mt-1 rounded-md bg-surface min-h-12 px-3 text-base border border-border';

  async function confirm() {
    if (!ready || submitting.current) return;
    submitting.current = true;
    setSaving(true);
    setFailed(false);
    try {
      // Only the new attempt's values cross the write boundary.
      await onConfirm({
        exercise,
        loadUnit,
        ...(load !== '' && { load: Number(load) }),
        ...(hold ? { seconds: Number(amount) } : { reps: Number(amount) }),
        ...(!skill && { rir }),
        ...(skill && assistance.trim() && { assistance: assistance.trim() }),
      });
    } catch {
      submitting.current = false;
      setSaving(false);
      setFailed(true);
    }
  }

  return (
    <Portal lockScroll trapFocus onEscape={() => !submitting.current && onCancel()}>
      <div className="fixed inset-0 z-60 flex items-end sm:items-center justify-center bg-black/60 p-3">
        <form
          role="dialog"
          aria-modal="true"
          aria-labelledby="copy-set-title"
          className="w-full max-w-sm max-h-[90dvh] overflow-y-auto rounded-lg p-4 bg-surface-raised text-text text-sm"
          onSubmit={(event) => {
            event.preventDefault();
            void confirm();
          }}
        >
          <h3 id="copy-set-title" className="text-h3 font-semibold">
            Copy set {source.setIndex}
          </h3>
          <p className="text-muted mb-4">{exerciseName(exercise)}</p>
          <fieldset disabled={saving} className="grid gap-3 min-w-0">
            <div className="flex gap-3 items-end">
              {(!hold || (source.load != null && source.load !== 0)) && (
                <label className="flex-1 min-w-0">
                  {gym
                    ? gymLoadLabel(exercise)
                    : hold
                      ? 'Load (kg)'
                      : loadLabel(exercise, loadUnit)}
                  <input
                    className={field}
                    type="number"
                    inputMode="decimal"
                    min={0}
                    max={200}
                    step="any"
                    value={load}
                    placeholder="—"
                    onChange={(e) => setLoad(e.target.value)}
                  />
                </label>
              )}
              <label className="flex-1 min-w-0">
                {hold ? 'Seconds' : perSide ? 'Reps per side' : 'Reps'}
                <input
                  className={field}
                  type="number"
                  inputMode="numeric"
                  required
                  min={1}
                  max={max}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </label>
            </div>
            {!validAmount && (
              <p role="alert">
                Enter 1–{max} {hold ? 'seconds' : 'reps'}.
              </p>
            )}
            {!validLoad && <p role="alert">Enter 0–200 kg or leave the load blank.</p>}
            {skill ? (
              <label>
                Assistance (optional)
                <input
                  className={field}
                  maxLength={80}
                  value={assistance}
                  onChange={(e) => setAssistance(e.target.value)}
                />
              </label>
            ) : (
              <fieldset>
                <legend className="mb-2">Choose RIR for this set</legend>
                <div
                  className={
                    gym ? 'grid grid-cols-3 gap-2 sm:grid-cols-6' : 'grid grid-cols-4 gap-2'
                  }
                >
                  {(gym ? GYM_RIR_OPTIONS : RIR_OPTIONS).map((value) => (
                    <Button
                      key={value}
                      type="button"
                      size="sm"
                      aria-pressed={rir === value}
                      variant={rir === value ? 'primary' : 'secondary'}
                      onClick={() => setRir(rir === value ? undefined : value)}
                    >
                      {!gym && value === 3 ? '3+' : value}
                    </Button>
                  ))}
                </div>
              </fieldset>
            )}
            {failed && (
              <p role="alert">Couldn’t save on this device. Check storage and try again.</p>
            )}
            <div className="flex flex-row-reverse gap-2 mt-1">
              <Button type="submit" className="flex-1" variant="primary" disabled={!ready}>
                {saving ? 'Saving…' : skill ? 'Log attempt' : 'Log set'}
              </Button>
              <Button type="button" onClick={onCancel}>
                Cancel
              </Button>
            </div>
          </fieldset>
        </form>
      </div>
    </Portal>
  );
}
