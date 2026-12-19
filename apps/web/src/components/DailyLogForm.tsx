import React, { useState, useEffect } from 'react';
import { validLogDate, type IDailyLog } from '@fitness-app/shared';
import { Button } from './ui/index.ts';

interface DailyLogFormProps {
  date: string;
  initialData?: Partial<IDailyLog> | null;
  onSave: (data: Partial<IDailyLog>) => void;
  isSaving?: boolean;
  syncState?: 'pending' | 'failed';
}

// Labelled metric input field with icon
function MetricField({
  label,
  icon,
  value,
  onChange,
  placeholder,
  step,
  inputMode,
}: {
  label: string;
  icon: string;
  value: number | null;
  onChange: (v: number | null) => void;
  placeholder: string;
  step?: string;
  inputMode?: React.InputHTMLAttributes<HTMLInputElement>['inputMode'];
}) {
  return (
    <div className="flex flex-col gap-1">
      <label
        className="flex items-center gap-1.5 font-semibold"
        style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text)' }}
      >
        <span aria-hidden="true">{icon}</span>
        {label}
      </label>
      <input
        type="number"
        step={step ?? '1'}
        min={0}
        max={
          label === 'Steps'
            ? 100000
            : label.startsWith('Sleep')
              ? 24
              : label.startsWith('Calories')
                ? 20000
                : 1000
        }
        aria-label={label}
        placeholder={placeholder}
        inputMode={inputMode ?? 'decimal'}
        value={value ?? ''}
        onChange={(e) => {
          const val = e.target.valueAsNumber;
          onChange(isNaN(val) ? null : val);
        }}
        className="w-full rounded-md px-3 font-semibold focus:outline-none tabular-nums transition-colors font-mono"
        style={{
          height: 'var(--control-height)',
          background: 'var(--color-surface-raised)',
          border: '1px solid var(--color-border)',
          color: 'var(--color-text)',
          fontFamily: 'var(--font-mono)',
          fontSize: '16px',
        }}
      />
    </div>
  );
}

export const DailyLogForm: React.FC<DailyLogFormProps> = ({
  date,
  initialData,
  onSave,
  isSaving,
  syncState,
}) => {
  const [weightKg, setWeightKg] = useState<number | null>(initialData?.weightKg ?? null);
  const [steps, setSteps] = useState<number | null>(initialData?.steps ?? null);
  const [sleepHours, setSleepHours] = useState<number | null>(initialData?.sleepHours ?? null);
  const [calories, setCalories] = useState<number | null>(initialData?.calories ?? null);
  const [proteinG, setProteinG] = useState<number | null>(initialData?.proteinG ?? null);
  const [note, setNote] = useState<string>(initialData?.note ?? '');
  const [error, setError] = useState<string>('');

  const [confirm, setConfirm] = useState<boolean>();
  const editing = React.useRef(false);
  const baseline = React.useRef(initialData);
  useEffect(() => {
    const prior = baseline.current;
    baseline.current = initialData;
    if (editing.current && (!prior || prior.date === date)) {
      // Refresh untouched fields without replacing the draft during sync.
      setWeightKg((v) => (v === (prior?.weightKg ?? null) ? (initialData?.weightKg ?? null) : v));
      setSteps((v) => (v === (prior?.steps ?? null) ? (initialData?.steps ?? null) : v));
      setSleepHours((v) =>
        v === (prior?.sleepHours ?? null) ? (initialData?.sleepHours ?? null) : v,
      );
      setProteinG((v) => (v === (prior?.proteinG ?? null) ? (initialData?.proteinG ?? null) : v));
      setNote((v) => (v === (prior?.note ?? '') ? (initialData?.note ?? '') : v));
      setCalories((v) => (v === (prior?.calories ?? null) ? (initialData?.calories ?? null) : v));
      if (
        prior?.calories !== initialData?.calories ||
        prior?.calorieRevision !== initialData?.calorieRevision
      )
        setConfirm(undefined);
      return;
    }
    setConfirm(undefined);
    setError('');
    if (initialData) {
      setWeightKg(initialData.weightKg ?? null);
      setSteps(initialData.steps ?? null);
      setSleepHours(initialData.sleepHours ?? null);
      setCalories(initialData.calories ?? null);
      setProteinG(initialData.proteinG ?? null);
      setNote(initialData.note ?? '');
    } else {
      setWeightKg(null);
      setSteps(null);
      setSleepHours(null);
      setCalories(null);
      setProteinG(null);
      setNote('');
    }
  }, [initialData, date]);

  const confirmed =
    calories != null &&
    calories === initialData?.calories &&
    initialData.caloriesComplete === true &&
    initialData.confirmedCalories === calories;
  const dirty =
    calories !== (initialData?.calories ?? null) ||
    weightKg !== (initialData?.weightKg ?? null) ||
    steps !== (initialData?.steps ?? null) ||
    sleepHours !== (initialData?.sleepHours ?? null) ||
    proteinG !== (initialData?.proteinG ?? null) ||
    note !== (initialData?.note ?? '');
  const handleWeightStep = (delta: number) => {
    const current = weightKg ?? 60.0;
    const next = Math.max(0, Math.round((current + delta) * 100) / 100);
    editing.current = true;
    setWeightKg(next);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    if (!validLogDate(date)) {
      setError('Choose today or an earlier date.');
      return;
    }
    if (weightKg !== null && (weightKg < 30 || weightKg > 300)) {
      setError('Weight must be between 30 and 300 kg.');
      return;
    }
    if (steps !== null && (!Number.isInteger(steps) || steps < 0 || steps > 100000)) {
      setError('Steps must be between 0 and 100,000.');
      return;
    }
    if (sleepHours !== null && (sleepHours < 0 || sleepHours > 24)) {
      setError('Sleep must be between 0 and 24 hours.');
      return;
    }
    if (calories !== null && (calories < 0 || calories > 20000)) {
      setError('Calories must be between 0 and 20,000.');
      return;
    }
    if (proteinG !== null && (proteinG < 0 || proteinG > 1000)) {
      setError('Protein must be between 0 and 1,000 g.');
      return;
    }

    setError('');
    editing.current = false;
    onSave({
      date,
      ...(confirm !== undefined && calories != null
        ? { caloriesComplete: confirm, confirmedCalories: calories }
        : {}),
      weightKg: weightKg !== null && !isNaN(weightKg) ? weightKg : undefined,
      steps: steps !== null && !isNaN(steps) ? steps : undefined,
      sleepHours: sleepHours !== null && !isNaN(sleepHours) ? sleepHours : undefined,
      calories: calories ?? (initialData?.calories != null ? null : undefined),
      proteinG: proteinG !== null && !isNaN(proteinG) ? proteinG : undefined,
      note: note.trim() ? note.trim() : undefined,
    });
  };

  return (
    <form
      onChange={(e) => {
        if ((e.target as HTMLInputElement).type !== 'checkbox') editing.current = true;
      }}
      onSubmit={handleSubmit}
      className="rounded-lg border p-5 flex flex-col gap-4"
      style={{
        background: 'var(--color-surface)',
        borderColor: 'var(--color-border)',
      }}
    >
      {/* Section title */}
      <div
        className="flex items-center justify-between pb-3"
        style={{ borderBottom: '1px solid var(--color-border)' }}
      >
        <h3
          className="font-semibold"
          style={{ fontSize: 'var(--text-h3)', color: 'var(--color-text)' }}
        >
          Daily Metrics
        </h3>
        {(initialData || syncState || isSaving || dirty) && (
          <span
            className="px-2 py-0.5 rounded-sm font-semibold uppercase tracking-[0.08em]"
            style={{
              fontSize: 'var(--text-overline)',
              background: 'var(--color-surface-raised)',
              border: '1px solid var(--color-border)',
              color: 'var(--color-text)',
            }}
          >
            {syncState === 'failed'
              ? 'Sync failed'
              : syncState === 'pending' || isSaving
                ? 'Pending sync'
                : dirty
                  ? 'Unsaved'
                  : '✓ Saved'}
          </span>
        )}
      </div>

      {/* Bodyweight with steppers — weight field first per blueprint */}
      <div className="flex flex-col gap-1">
        <label
          className="font-semibold"
          style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text)' }}
        >
          ⚖️ Bodyweight{' '}
          <span style={{ color: 'var(--color-muted)', fontWeight: 400 }}>• morning, fasted</span>
        </label>
        <div
          className="flex items-stretch rounded-md overflow-hidden"
          style={{
            height: 'var(--stepper-button)',
            background: 'var(--color-surface-raised)',
            border: '1px solid var(--color-border)',
          }}
        >
          <button
            type="button"
            aria-label="Decrease by 0.1 kg"
            onClick={() => handleWeightStep(-0.1)}
            className="px-2 sm:px-4 font-bold flex items-center justify-center hover:opacity-70 active:scale-90 transition-all shrink-0"
            style={{
              width: 'clamp(38px, 10vw, 56px)',
              minWidth: 'clamp(38px, 10vw, 56px)',
              borderRight: '1px solid var(--color-border)',
              color: 'var(--color-text)',
              fontSize: 'clamp(0.8rem, 2.5vw, 1rem)',
              transitionDuration: 'var(--duration-fast)',
            }}
          >
            −0.1
          </button>
          <input
            type="number"
            aria-label="Morning weight (kg)"
            step="any"
            min="30"
            max="300"
            placeholder="Not logged"
            inputMode="decimal"
            value={weightKg ?? ''}
            onChange={(e) => {
              const val = parseFloat(e.target.value);
              setWeightKg(isNaN(val) ? null : val);
            }}
            className="flex-1 min-w-0 text-center bg-transparent font-semibold focus:outline-none tabular-nums"
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '1.25rem',
              color: 'var(--color-text)',
            }}
          />
          <button
            type="button"
            aria-label="Increase by 0.1 kg"
            onClick={() => handleWeightStep(0.1)}
            className="px-2 sm:px-4 font-bold flex items-center justify-center hover:opacity-70 active:scale-90 transition-all shrink-0"
            style={{
              width: 'clamp(38px, 10vw, 56px)',
              minWidth: 'clamp(38px, 10vw, 56px)',
              borderLeft: '1px solid var(--color-border)',
              color: 'var(--color-text)',
              fontSize: 'clamp(0.8rem, 2.5vw, 1rem)',
              transitionDuration: 'var(--duration-fast)',
            }}
          >
            +0.1
          </button>
        </div>
      </div>

      {/* Steps and Sleep */}
      <div className="grid grid-cols-2 gap-3">
        <MetricField
          label="Steps"
          icon="👟"
          value={steps}
          onChange={setSteps}
          placeholder="Not logged"
          inputMode="numeric"
        />
        <MetricField
          label="Sleep (hrs)"
          icon="🛌"
          value={sleepHours}
          onChange={setSleepHours}
          placeholder="Not logged"
          step="0.5"
          inputMode="decimal"
        />
      </div>

      {/* Calories and Protein */}
      <div className="grid grid-cols-2 gap-3">
        <MetricField
          label="Calories (kcal)"
          icon="🔥"
          value={calories}
          onChange={(v) => {
            setConfirm(undefined);
            setCalories(v);
          }}
          placeholder="Not logged"
          inputMode="numeric"
        />
        <MetricField
          label="Protein (g)"
          icon="🥩"
          value={proteinG}
          onChange={setProteinG}
          placeholder="Not logged"
          inputMode="numeric"
        />
      </div>

      {calories != null && (
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-5 accent-current"
            checked={confirm ?? confirmed}
            disabled={isSaving || syncState === 'failed'}
            onChange={(e) =>
              dirty
                ? setConfirm(e.target.checked)
                : onSave({
                    date,
                    calorieRevision: initialData?.calorieRevision,
                    caloriesComplete: e.target.checked,
                    confirmedCalories: calories,
                  })
            }
          />
          Full day of calories logged
          <small>Only complete days count toward reviews.</small>
        </label>
      )}

      <details>
        <summary>Optional note</summary>
        <div className="flex flex-col gap-1">
          <label
            htmlFor="daily-log-note"
            className="font-semibold"
            style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text)' }}
          >
            Daily Note
          </label>
          <textarea
            id="daily-log-note"
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="How did you feel today? Any disruptions or highlights?"
            className="rounded-md p-3 focus:outline-none resize-none"
            style={{
              background: 'var(--color-surface-raised)',
              border: '1px solid var(--color-border)',
              color: 'var(--color-text)',
              fontFamily: 'var(--font-text)',
              fontSize: '16px',
              lineHeight: 1.5,
            }}
          />
        </div>
      </details>
      {error && (
        <p className="text-xs font-medium text-danger" role="alert">
          {error}
        </p>
      )}

      {/* Submit button */}
      <Button
        type="submit"
        variant="primary"
        size="md"
        isLoading={isSaving}
        disabled={isSaving || (!dirty && confirm === undefined)}
        className="w-full mt-1"
      >
        <span>Save Daily Log</span>
      </Button>
    </form>
  );
};
