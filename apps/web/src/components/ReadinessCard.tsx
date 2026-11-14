import React, { useState } from 'react';
import type { ReadinessScoreResult } from '@fitness-app/shared';

interface ReadinessCardProps {
  readiness: ReadinessScoreResult | null;
}

export const ReadinessCard: React.FC<ReadinessCardProps> = ({ readiness }) => {
  const [showFormula, setShowFormula] = useState(false);

  if (!readiness) {
    return (
      <div className="flex flex-col gap-2 p-4 rounded-2xl bg-slate-900/60 border border-slate-800/80 text-center">
        <div className="flex items-center justify-center gap-2 text-slate-400">
          <span className="text-xl">⚡</span>
          <span className="text-xs font-bold">No recovery data yet</span>
        </div>
        <p className="text-[11px] text-slate-500">
          Log last night&apos;s sleep or finish a training session with fatigue rating to calculate
          your daily readiness.
        </p>
      </div>
    );
  }

  const isOptimal = readiness.rating === 'optimal';
  const isModerate = readiness.rating === 'moderate';

  const badgeBg = isOptimal
    ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
    : isModerate
      ? 'bg-amber-500/15 border-amber-500/30 text-amber-300'
      : 'bg-rose-500/15 border-rose-500/30 text-rose-300';

  const scoreColor = isOptimal
    ? 'text-emerald-400'
    : isModerate
      ? 'text-amber-400'
      : 'text-rose-400';

  return (
    <div className="flex flex-col gap-3 p-4 rounded-2xl bg-slate-900/80 border border-slate-800 shadow-sm">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-lg">⚡</span>
          <div className="flex flex-col">
            <span className="text-[10px] font-black uppercase tracking-wider text-amber-400/90 font-mono">
              Recovery &amp; Potentiation
            </span>
            <h2 className="text-sm font-bold text-slate-100">Daily Training Readiness</h2>
          </div>
        </div>

        <span
          className={`text-[10px] font-black px-2.5 py-1 rounded-full border uppercase tracking-wider ${badgeBg}`}
        >
          {readiness.rating} {isOptimal ? '🎯' : isModerate ? '⚡' : '⚠️'}
        </span>
      </div>

      {/* Main Score Display */}
      <div className="flex items-baseline justify-between py-1 border-b border-slate-800/80">
        <div className="flex items-baseline gap-1.5">
          <span className={`text-3xl font-black font-mono tabular-nums ${scoreColor}`}>
            {readiness.score}
          </span>
          <span className="text-xs text-slate-500 font-bold font-mono">/ 100</span>
        </div>
        <p className="text-xs text-slate-300 max-w-[280px] text-right font-medium leading-snug">
          {readiness.summary}
        </p>
      </div>

      {/* Component breakdown */}
      <div className="grid grid-cols-3 gap-2 pt-1">
        {readiness.components.map((comp) => (
          <div
            key={comp.name}
            className="flex flex-col items-center p-2 rounded-xl bg-slate-950/60 border border-slate-800/60 text-center gap-0.5"
          >
            <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
              {comp.name}
            </span>
            <span className="text-xs font-bold text-slate-100 font-mono tabular-nums">
              {comp.rawValue}
            </span>
            <span className="text-[10px] font-bold text-amber-400/80 font-mono">{comp.score}%</span>
          </div>
        ))}
      </div>

      {/* Formula toggle */}
      <div className="pt-1">
        <button
          type="button"
          onClick={() => setShowFormula((prev) => !prev)}
          aria-label="How readiness is calculated"
          className="text-[11px] font-semibold text-amber-400/80 hover:text-amber-300 transition-colors flex items-center gap-1"
        >
          <span>{showFormula ? '▾ Hide formula' : '▸ How readiness is calculated?'}</span>
        </button>

        {showFormula && (
          <div className="mt-2 p-3 rounded-xl bg-slate-950/80 border border-slate-800 text-[11px] text-slate-400 leading-relaxed flex flex-col gap-1.5 font-mono">
            <div>
              <span className="text-slate-200 font-bold">Formula:</span> {readiness.formula}
            </div>
            <div className="text-[10px] text-slate-500 border-t border-slate-900 pt-1 flex flex-col gap-0.5">
              {readiness.components.map((c) => (
                <div key={c.name}>
                  •{' '}
                  <span className="text-slate-300">
                    {c.name} ({Math.round(c.weight * 100)}%):
                  </span>{' '}
                  {c.formula}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
