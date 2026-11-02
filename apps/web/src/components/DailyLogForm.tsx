import React, { useState, useEffect } from 'react';
import type { IDailyLog } from '@fitness-app/shared';

interface DailyLogFormProps {
  date: string;
  initialData?: Partial<IDailyLog> | null;
  onSave: (data: Partial<IDailyLog>) => void;
  isSaving?: boolean;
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
    <form onSubmit={handleSubmit} className="flex flex-col gap-4 bg-slate-800/80 border border-slate-700/70 p-5 rounded-2xl shadow-sm">
      <h3 className="text-base font-bold text-slate-100 border-b border-slate-700/60 pb-2">
        Daily Metrics
      </h3>

      {/* Bodyweight field with quick steppers */}
      <div className="flex flex-col gap-1.5">
        <label className="text-xs font-semibold text-slate-300">
          Bodyweight (kg) <span className="text-indigo-400 font-normal">• morning, fasted</span>
        </label>
        <div className="flex items-center bg-slate-950/90 rounded-xl border border-slate-700 overflow-hidden">
          <button
            type="button"
            aria-label="-0.1"
            onClick={() => handleWeightStep(-0.1)}
            className="px-3.5 py-2.5 text-xs font-bold text-slate-300 hover:bg-slate-800 active:bg-slate-700 min-h-[48px] min-w-[48px] flex items-center justify-center transition"
          >
            -0.1
          </button>
          <input
            type="number"
            step="0.05"
            placeholder="e.g. 59.8"
            value={weightKg ?? ''}
            onChange={(e) => {
              const val = parseFloat(e.target.value);
              setWeightKg(isNaN(val) ? null : val);
            }}
            className="w-full text-center bg-transparent text-slate-100 font-black text-lg focus:outline-none min-h-[48px]"
          />
          <button
            type="button"
            aria-label="+0.1"
            onClick={() => handleWeightStep(0.1)}
            className="px-3.5 py-2.5 text-xs font-bold text-slate-300 hover:bg-slate-800 active:bg-slate-700 min-h-[48px] min-w-[48px] flex items-center justify-center transition"
          >
            +0.1
          </button>
        </div>
      </div>

      {/* Nutrition: Calories & Protein */}
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1">
          <label className="text-xs font-semibold text-slate-400">Calories (kcal)</label>
          <input
            type="number"
            placeholder="2700"
            value={calories ?? ''}
            onChange={(e) => {
              const val = parseInt(e.target.value, 10);
              setCalories(isNaN(val) ? null : val);
            }}
            className="w-full bg-slate-950/90 border border-slate-700 rounded-xl px-3 py-2.5 text-slate-100 font-semibold text-sm focus:outline-none focus:border-indigo-500 min-h-[44px]"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-xs font-semibold text-slate-400">Protein (g)</label>
          <input
            type="number"
            placeholder="125"
            value={proteinG ?? ''}
            onChange={(e) => {
              const val = parseInt(e.target.value, 10);
              setProteinG(isNaN(val) ? null : val);
            }}
            className="w-full bg-slate-950/90 border border-slate-700 rounded-xl px-3 py-2.5 text-slate-100 font-semibold text-sm focus:outline-none focus:border-indigo-500 min-h-[44px]"
          />
        </div>
      </div>

      {/* Recovery: Sleep & Steps */}
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1">
          <label className="text-xs font-semibold text-slate-400">Sleep (hours)</label>
          <input
            type="number"
            step="0.5"
            placeholder="7.5"
            value={sleepHours ?? ''}
            onChange={(e) => {
              const val = parseFloat(e.target.value);
              setSleepHours(isNaN(val) ? null : val);
            }}
            className="w-full bg-slate-950/90 border border-slate-700 rounded-xl px-3 py-2.5 text-slate-100 font-semibold text-sm focus:outline-none focus:border-indigo-500 min-h-[44px]"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-xs font-semibold text-slate-400">Daily Steps</label>
          <input
            type="number"
            placeholder="8000"
            value={steps ?? ''}
            onChange={(e) => {
              const val = parseInt(e.target.value, 10);
              setSteps(isNaN(val) ? null : val);
            }}
            className="w-full bg-slate-950/90 border border-slate-700 rounded-xl px-3 py-2.5 text-slate-100 font-semibold text-sm focus:outline-none focus:border-indigo-500 min-h-[44px]"
          />
        </div>
      </div>

      {/* Notes */}
      <div className="flex flex-col gap-1">
        <label className="text-xs font-semibold text-slate-400">Notes / Energy</label>
        <textarea
          rows={2}
          placeholder="Digestion, sleep quality, energy levels..."
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className="w-full bg-slate-950/90 border border-slate-700 rounded-xl p-3 text-slate-100 text-sm focus:outline-none focus:border-indigo-500 resize-none"
        />
      </div>

      {/* Submit Button */}
      <button
        type="submit"
        disabled={isSaving}
        className="w-full min-h-[48px] py-3 px-4 bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 text-white font-bold rounded-xl transition shadow-lg shadow-indigo-600/30 flex items-center justify-center mt-2 disabled:opacity-50"
      >
        {isSaving ? 'Saving...' : 'Save Daily Log'}
      </button>
    </form>
  );
};
