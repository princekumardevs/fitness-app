import React from 'react';
import type { IPlanDay, PlanDayKey, ReadinessScoreResult } from '@fitness-app/shared';
import { formatDisplayDate } from '@fitness-app/shared';
import { Card, Button } from './ui/index.ts';
import { ReadinessCard } from './ReadinessCard.tsx';

const ALL_PLAN_KEYS: PlanDayKey[] = ['D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7'];

interface TodayViewProps {
  dateStr: string;
  planDays: IPlanDay[];
  selectedKey: PlanDayKey;
  onSelectKey: (key: PlanDayKey) => void;
  onStartSession: (key: PlanDayKey) => void;
  activeSessionId?: string | null;
  onNavigateToDaily?: () => void;
  readiness?: ReadinessScoreResult | null;
}

export const TodayView: React.FC<TodayViewProps> = ({
  dateStr,
  planDays,
  selectedKey,
  onSelectKey,
  onStartSession,
  activeSessionId,
  onNavigateToDaily,
  readiness = null,
}) => {
  const currentPlan = planDays.find((p) => p.key === selectedKey) ?? {
    key: selectedKey,
    name: selectedKey === 'D7' ? 'Rest' : `Day ${selectedKey}`,
    kind: selectedKey === 'D7' ? ('rest' as const) : ('training' as const),
    items: [],
  };

  const isRest = currentPlan.kind === 'rest';

  return (
    <div className="flex flex-col gap-6 w-full max-w-xl mx-auto pb-24 animate-in fade-in duration-150">
      {/* Date & Title Header */}
      <header className="flex flex-col gap-1">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold tracking-wider text-amber-400/90 uppercase font-mono">
            {formatDisplayDate(dateStr)}
          </span>
          {activeSessionId && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-500/10 border border-amber-500/30 text-amber-300">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
              In Progress
            </span>
          )}
        </div>
        <h1 className="text-2xl md:text-3xl font-black text-slate-100 tracking-tight">
          Today&apos;s Training
        </h1>
      </header>

      {/* Daily Readiness (Batch D) */}
      <ReadinessCard readiness={readiness} />

      {/* Day Selector (D1–D7) */}
      <nav
        aria-label="Plan day selector"
        className="flex items-center justify-between gap-1 bg-slate-900/90 p-1.5 rounded-2xl border border-slate-800 shadow-inner"
      >
        {ALL_PLAN_KEYS.map((key) => {
          const isSelected = key === selectedKey;
          return (
            <button
              key={key}
              type="button"
              onClick={() => onSelectKey(key)}
              aria-pressed={isSelected}
              className={`flex-1 min-h-[44px] py-2 px-1 text-xs font-bold rounded-xl transition-all duration-150 flex items-center justify-center select-none ${
                isSelected
                  ? 'bg-amber-500 text-slate-950 font-black shadow-md shadow-amber-500/20 scale-[1.02]'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60 active:scale-95'
              }`}
            >
              {key}
            </button>
          );
        })}
      </nav>

      {/* Main Card */}
      {isRest ? (
        <Card className="p-8 flex flex-col items-center text-center gap-5 border-slate-800/80 bg-slate-900/60">
          <div className="w-20 h-20 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-3xl shadow-inner">
            🛌
          </div>
          <div className="flex flex-col gap-1.5 max-w-sm">
            <h2 className="text-xl font-black text-slate-100">Rest &amp; Recover</h2>
            <p className="text-sm text-slate-400 leading-relaxed">
              Muscles grow during recovery. Hit your protein target, stay hydrated, and get quality
              sleep tonight.
            </p>
          </div>

          {onNavigateToDaily && (
            <Button variant="primary" size="lg" onClick={onNavigateToDaily} className="w-full mt-2">
              <span>Log Weight &amp; Daily Metrics</span>
              <span aria-hidden="true">→</span>
            </Button>
          )}

          <p className="text-xs text-slate-500">
            Need to catch up? Tap any day above (D1–D6) to train today.
          </p>
        </Card>
      ) : (
        <Card className="p-5 md:p-6 flex flex-col gap-5 border-slate-800/80 bg-slate-900/60">
          {/* Card Title & Exercises Counter */}
          <div className="flex items-center justify-between pb-4 border-b border-slate-800/80">
            <div className="flex flex-col">
              <span className="text-xs font-black text-amber-400 uppercase tracking-widest font-mono">
                {currentPlan.key}
              </span>
              <h2 className="text-xl md:text-2xl font-black text-slate-100 tracking-tight">
                {currentPlan.name}
              </h2>
            </div>
            <span className="text-xs px-2.5 py-1 rounded-full bg-slate-800 border border-slate-700/60 text-slate-300 font-semibold font-mono tabular-nums">
              <span className="tabular-nums">{currentPlan.items.length}</span> exercises
            </span>
          </div>

          {/* Exercise items list preview */}
          <div className="flex flex-col gap-2.5">
            {currentPlan.items.map((item, idx) => (
              <div
                key={`${item.exercise}-${idx}`}
                className="flex items-center justify-between py-3 px-3.5 rounded-xl bg-slate-950/50 border border-slate-800/80 transition-colors hover:border-slate-700/80"
              >
                <div className="flex flex-col gap-0.5">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-md bg-slate-800 border border-slate-700/70 text-[10px] font-mono font-bold text-slate-400 flex items-center justify-center tabular-nums">
                      {idx + 1}
                    </span>
                    <span className="text-sm font-bold text-slate-200 capitalize">
                      {item.exercise.replace(/-/g, ' ')}
                    </span>
                  </div>
                  {item.notes && (
                    <span className="text-[11px] text-slate-400 pl-7">{item.notes}</span>
                  )}
                </div>

                <div className="flex flex-col items-end gap-0.5 font-mono">
                  <span className="text-xs font-bold text-slate-300 tabular-nums">
                    {item.sets} <span className="text-slate-500 font-normal">×</span> {item.repMin}–
                    {item.repMax}
                  </span>
                  {item.restSec && (
                    <span className="text-[10px] text-slate-500 tabular-nums">
                      {item.restSec}s rest
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Action Button */}
          <Button
            variant="primary"
            size="lg"
            onClick={() => onStartSession(currentPlan.key)}
            className="w-full mt-2 font-black text-base shadow-lg shadow-amber-500/20"
          >
            <span>{activeSessionId ? 'Resume Workout' : 'Start Workout'}</span>
            <span aria-hidden="true">→</span>
          </Button>
        </Card>
      )}
    </div>
  );
};
