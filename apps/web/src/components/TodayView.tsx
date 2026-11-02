import React from 'react';
import type { IPlanDay, PlanDayKey } from '@fitness-app/shared';
import { formatDisplayDate } from '@fitness-app/shared';

const ALL_PLAN_KEYS: PlanDayKey[] = ['D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7'];

interface TodayViewProps {
  dateStr: string;
  planDays: IPlanDay[];
  selectedKey: PlanDayKey;
  onSelectKey: (key: PlanDayKey) => void;
  onStartSession: (key: PlanDayKey) => void;
  activeSessionId?: string | null;
  onNavigateToDaily?: () => void;
}

export const TodayView: React.FC<TodayViewProps> = ({
  dateStr,
  planDays,
  selectedKey,
  onSelectKey,
  onStartSession,
  activeSessionId,
  onNavigateToDaily,
}) => {
  const currentPlan = planDays.find((p) => p.key === selectedKey) ?? {
    key: selectedKey,
    name: selectedKey === 'D7' ? 'Rest' : `Day ${selectedKey}`,
    kind: selectedKey === 'D7' ? ('rest' as const) : ('training' as const),
    items: [],
  };

  const isRest = currentPlan.kind === 'rest';

  return (
    <div className="flex flex-col gap-6 w-full max-w-md mx-auto pb-12">
      {/* Date & Title Header */}
      <header className="flex flex-col gap-1">
        <span className="text-sm font-semibold tracking-wide text-indigo-400 uppercase">
          {formatDisplayDate(dateStr)}
        </span>
        <h1 className="text-2xl font-black text-slate-100">Today&apos;s Training</h1>
      </header>

      {/* Day Selector (D1–D7) */}
      <nav aria-label="Plan day selector" className="flex items-center justify-between gap-1 bg-slate-800/80 p-1.5 rounded-xl border border-slate-700/60">
        {ALL_PLAN_KEYS.map((key) => {
          const isSelected = key === selectedKey;
          return (
            <button
              key={key}
              type="button"
              onClick={() => onSelectKey(key)}
              className={`flex-1 py-2 text-xs font-bold rounded-lg transition-colors min-h-[44px] flex items-center justify-center ${
                isSelected
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-700/50'
              }`}
              aria-pressed={isSelected}
            >
              {key}
            </button>
          );
        })}
      </nav>

      {/* Main Card */}
      {isRest ? (
        <section className="bg-slate-800/70 border border-slate-700/60 rounded-2xl p-6 flex flex-col items-center text-center gap-4">
          <div className="w-16 h-16 rounded-full bg-indigo-950/60 border border-indigo-500/30 flex items-center justify-center text-2xl">
            🛌
          </div>
          <div className="flex flex-col gap-1">
            <h2 className="text-xl font-bold text-slate-100">Rest Day</h2>
            <p className="text-sm text-slate-400">
              Recovery is where muscle builds. Eat your protein, stay hydrated, and get quality sleep.
            </p>
          </div>
          {onNavigateToDaily && (
            <button
              type="button"
              onClick={onNavigateToDaily}
              className="w-full min-h-[48px] py-3 px-4 bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 text-white font-bold rounded-xl transition shadow-lg shadow-indigo-600/30 flex items-center justify-center gap-2 mt-1"
            >
              <span>Log Weight &amp; Daily Metrics</span>
              <span aria-hidden="true">→</span>
            </button>
          )}
          <p className="text-xs text-slate-500 mt-1">
            Need to make up a session? Tap any day above (D1–D6) to train today.
          </p>
        </section>
      ) : (
        <section className="bg-slate-800/70 border border-slate-700/60 rounded-2xl p-5 flex flex-col gap-5">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-xs font-bold text-indigo-400 uppercase tracking-wider">
                {currentPlan.key}
              </span>
              <h2 className="text-xl font-bold text-slate-100">{currentPlan.name}</h2>
            </div>
            <span className="text-xs px-2.5 py-1 rounded-full bg-slate-700 text-slate-300 font-semibold">
              {currentPlan.items.length} exercises
            </span>
          </div>

          {/* Exercise items list preview */}
          <div className="flex flex-col gap-2.5">
            {currentPlan.items.map((item, idx) => (
              <div
                key={`${item.exercise}-${idx}`}
                className="flex items-center justify-between py-2 px-3 rounded-lg bg-slate-900/60 border border-slate-800 text-sm"
              >
                <div className="flex flex-col">
                  <span className="font-medium text-slate-200 capitalize">
                    {item.exercise.replace(/-/g, ' ')}
                  </span>
                  {item.notes && <span className="text-xs text-slate-500">{item.notes}</span>}
                </div>
                <span className="text-xs font-semibold text-slate-400">
                  {item.sets} × {item.repMin}–{item.repMax}
                </span>
              </div>
            ))}
          </div>

          {/* Action button */}
          <button
            type="button"
            onClick={() => onStartSession(currentPlan.key)}
            className="w-full min-h-[48px] py-3.5 px-4 bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 text-white font-bold rounded-xl transition shadow-lg shadow-indigo-600/30 flex items-center justify-center gap-2"
          >
            <span>{activeSessionId ? 'Resume Workout' : 'Start Workout'}</span>
            <span aria-hidden="true">→</span>
          </button>
        </section>
      )}
    </div>
  );
};
