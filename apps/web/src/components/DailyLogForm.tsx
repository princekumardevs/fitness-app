import React, { useState, useEffect } from 'react';
import type { IDailyLog } from '@fitness-app/shared';
import { Button } from './ui/index.ts';

interface DailyLogFormProps {
  date: string;
  initialData?: Partial<IDailyLog> | null;
  onSave: (data: Partial<IDailyLog>) => void;
  isSaving?: boolean;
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
    <div className="flex flex-col gap-1.5">
      <label className="flex items-center gap-1.5 text-xs font-bold text-slate-400">
        <span aria-hidden="true">{icon}</span>
        {label}
      </label>
      <input
        type="number"
        step={step ?? '1'}
        placeholder={placeholder}
        inputMode={inputMode ?? 'decimal'}
        value={value ?? ''}
        onChange={(e) => {
          const val = step?.includes('.') ? parseFloat(e.target.value) : parseInt(e.target.value, 10);
          onChange(isNaN(val) ? null : val);
        }}
        className="w-full bg-slate-950/70 border border-slate-800 rounded-xl px-3 py-3 text-slate-100 font-bold text-base focus:outline-none focus:border-amber-500/60 min-h-[48px] tabular-nums transition-colors placeholder:text-slate-600"
        style={{ fontSize: '16px' }}
      />
    </div>
  );
}

export const DailyLogForm: React.FC<DailyLogFormProps> = ({
  date,
  initialData,
  onSave,
  isSaving,
}) => {
  const [weightKg, setWeightKg] = useState<number | null>(initialData?.weightKg ?? null);
  const [steps, setSteps] = useState<number | null>(initialData?.steps ?? null);
  const [sleepHours, setSleepHours] = useState<number | null>(initialData?.sleepHours ?? null);
  const [calories, setCalories] = useState<number | null>(initialData?.calories ?? null);
  const [proteinG, setProteinG] = useState<number | null>(initialData?.proteinG ?? null);
  const [note, setNote] = useState<string>(initialData?.note ?? '');

  useEffect(() => {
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

  const handleWeightStep = (delta: number) => {
    const current = weightKg ?? 60.0;
    const next = Math.max(0, Math.round((current + delta) * 10) / 10);
    setWeightKg(next);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      date,
      weightKg: weightKg !== null && !isNaN(weightKg) ? weightKg : undefined,
      steps: steps !== null && !isNaN(steps) ? steps : undefined,
      sleepHours: sleepHours !== null && !isNaN(sleepHours) ? sleepHours : undefined,
      calories: calories !== null && !isNaN(calories) ? calories : undefined,
      proteinG: proteinG !== null && !isNaN(proteinG) ? proteinG : undefined,
      note: note.trim() ? note.trim() : undefined,
    });
  };

  return (
    <form onSubmit={handleSubmit} className="rounded-2xl border backdrop-blur-sm p-5 transition-colors duration-150 bg-slate-800/80 border-slate-700/60 shadow-lg shadow-black/20 flex flex-col gap-5">
      {/* Section title */}
      <div className="flex items-center justify-between pb-3 border-b border-slate-800/80">
        <h3 className="text-sm font-black text-slate-100">Daily Metrics</h3>
        {initialData && (
          <span className="text-[10px] font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-full">
            ✓ Saved
          </span>
        )}
      </div>

      {/* Bodyweight with steppers */}
      <div className="flex flex-col gap-2">
        <label className="text-xs font-bold text-slate-400">
          ⚖️ Bodyweight <span className="text-amber-400/70 font-normal">• morning, fasted</span>
        </label>
        <div className="flex items-center rounded-xl border border-slate-800 bg-slate-950/70 overflow-hidden">
          <button
            type="button"
            aria-label="Decrease by 0.1 kg"
            onClick={() => handleWeightStep(-0.1)}
            className="min-h-[52px] min-w-[56px] px-4 text-sm font-black text-slate-300 hover:bg-slate-800/80 active:bg-slate-700 transition-colors flex items-center justify-center border-r border-slate-800"
          >
            −0.1
          </button>
          <input
            type="number"
            step="0.05"
            placeholder="60.0"
            inputMode="decimal"
            value={weightKg ?? ''}
            onChange={(e) => {
              const val = parseFloat(e.target.value);
              setWeightKg(isNaN(val) ? null : val);
            }}
            className="flex-1 text-center bg-transparent text-slate-100 font-black text-xl focus:outline-none min-h-[52px] tabular-nums placeholder:text-slate-600"
            style={{ fontSize: '20px' }}
          />
          <button
            type="button"
            aria-label="Increase by 0.1 kg"
            onClick={() => handleWeightStep(0.1)}
            className="min-h-[52px] min-w-[56px] px-4 text-sm font-black text-slate-300 hover:bg-slate-800/80 active:bg-slate-700 transition-colors flex items-center justify-center border-l border-slate-800"
          >
            +0.1
          </button>
        </div>
      </div>

      {/* Nutrition grid */}
      <div className="grid grid-cols-2 gap-3">
        <MetricField label="Calories (kcal)" icon="🔥" value={calories} onChange={setCalories} placeholder="2700" inputMode="numeric" />
        <MetricField label="Protein (g)" icon="🥩" value={proteinG} onChange={setProteinG} placeholder="125" inputMode="numeric" />
      </div>

      {/* Recovery grid */}
      <div className="grid grid-cols-2 gap-3">
        <MetricField label="Sleep (hrs)" icon="🌙" value={sleepHours} onChange={setSleepHours} placeholder="7.5" step="0.5" inputMode="decimal" />
        <MetricField label="Steps" icon="👟" value={steps} onChange={setSteps} placeholder="8000" inputMode="numeric" />
      </div>

      {/* Notes */}
      <div className="flex flex-col gap-1.5">
        <label className="flex items-center gap-1.5 text-xs font-bold text-slate-400">
          <span aria-hidden="true">📝</span>
          Notes / Energy
        </label>
        <textarea
          rows={2}
          placeholder="Digestion, energy levels, sleep quality..."
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className="w-full bg-slate-950/70 border border-slate-800 rounded-xl p-3 text-slate-100 text-sm focus:outline-none focus:border-amber-500/60 resize-none placeholder:text-slate-600 transition-colors"
          style={{ fontSize: '16px' }}
        />
      </div>

      {/* Save button */}
      <Button
        type="submit"
        variant="primary"
        size="lg"
        disabled={isSaving}
        className="w-full mt-1 font-black"
      >
        {isSaving ? (
          <span className="flex items-center gap-2">
            <span className="w-4 h-4 border-2 border-slate-950/30 border-t-slate-950 rounded-full animate-spin" />
            Saving...
          </span>
        ) : (
          'Save Daily Log'
        )}
      </Button>
    </form>
  );
};
