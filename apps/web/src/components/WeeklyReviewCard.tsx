import React, { useState } from 'react';
import type { WeeklyReviewMetrics } from '@fitness-app/shared';

interface WeeklyReviewCardProps {
  metrics: WeeklyReviewMetrics | null;
  summary: string;
  aiGenerated: boolean;
  isLoading?: boolean;
}

export const WeeklyReviewCard: React.FC<WeeklyReviewCardProps> = ({
  metrics,
  summary,
  aiGenerated,
  isLoading = false,
}) => {
  const [showFormula, setShowFormula] = useState(false);

  if (isLoading && !metrics) {
    return (
      <div className="flex flex-col gap-3 p-4 rounded-2xl bg-slate-900/80 border border-slate-800 animate-pulse">
        <div className="h-5 bg-slate-800 rounded w-1/3" />
        <div className="h-16 bg-slate-800/60 rounded-xl" />
      </div>
    );
  }

  if (!metrics) {
    return null;
  }

  const badgeBg = aiGenerated
    ? 'bg-purple-500/15 border-purple-500/30 text-purple-300'
    : 'bg-amber-500/15 border-amber-500/30 text-amber-300';

  const badgeText = aiGenerated ? 'AI Coach ✨' : 'Computed Review 📊';

  return (
    <div className="flex flex-col gap-3.5 p-4 rounded-2xl bg-slate-900/80 border border-slate-800 shadow-sm">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-lg">📋</span>
          <div className="flex flex-col">
            <span className="text-[10px] font-black uppercase tracking-wider text-amber-400/90 font-mono">
              Coaching Debrief
            </span>
            <div className="flex items-baseline gap-2">
              <h2 className="text-sm font-bold text-slate-100">Weekly Review</h2>
              <span className="text-[10px] font-mono text-slate-400">
                {metrics.weekStart} – {metrics.weekEnd}
              </span>
            </div>
          </div>
        </div>

        <span
          className={`text-[10px] font-black px-2.5 py-1 rounded-full border uppercase tracking-wider ${badgeBg}`}
        >
          {badgeText}
        </span>
      </div>

      {/* Numerical tiles */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <div className="flex flex-col p-2.5 rounded-xl bg-slate-950/60 border border-slate-800/60">
          <span className="text-[10px] font-semibold text-slate-400">Workouts</span>
          <span className="text-lg font-black font-mono text-slate-100 tabular-nums">
            {metrics.totalWorkouts}
          </span>
        </div>

        <div className="flex flex-col p-2.5 rounded-xl bg-slate-950/60 border border-slate-800/60">
          <span className="text-[10px] font-semibold text-slate-400">Hard Sets</span>
          <span className="text-lg font-black font-mono text-amber-400 tabular-nums">
            {metrics.totalHardSets}
          </span>
        </div>

        <div className="flex flex-col p-2.5 rounded-xl bg-slate-950/60 border border-slate-800/60">
          <span className="text-[10px] font-semibold text-slate-400">Avg Sleep</span>
          <span className="text-lg font-black font-mono text-slate-100 tabular-nums">
            {metrics.avgSleep !== null ? `${metrics.avgSleep} hrs` : 'N/A'}
          </span>
        </div>

        <div className="flex flex-col p-2.5 rounded-xl bg-slate-950/60 border border-slate-800/60">
          <span className="text-[10px] font-semibold text-slate-400">Weight Δ</span>
          <span className="text-lg font-black font-mono text-slate-100 tabular-nums">
            {metrics.weightChangeKg !== null
              ? `${metrics.weightChangeKg > 0 ? '+' : ''}${metrics.weightChangeKg} kg`
              : 'N/A'}
          </span>
        </div>
      </div>

      {/* Summary Narrative */}
      <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800/80 text-xs text-slate-200 leading-relaxed whitespace-pre-line font-sans">
        {summary}
      </div>

      {/* Formula & Rule Disclosure Toggle */}
      <div className="pt-1">
        <button
          type="button"
          onClick={() => setShowFormula((prev) => !prev)}
          aria-label="How this review is generated"
          className="text-[11px] font-semibold text-amber-400/80 hover:text-amber-300 transition-colors flex items-center gap-1"
        >
          <span>{showFormula ? '▾ Hide explanation' : '▸ How this review is generated?'}</span>
        </button>

        {showFormula && (
          <div className="mt-2 p-3 rounded-xl bg-slate-950/80 border border-slate-800 text-[11px] text-slate-400 leading-relaxed flex flex-col gap-1 font-mono">
            <div>
              <span className="text-slate-200 font-bold">Rule:</span> All numbers are computed
              deterministically in pure code from your session and daily records.
            </div>
            <div>
              <span className="text-slate-200 font-bold">Gemini Phrasing:</span> When available,
              Gemini formats the computed metrics into actionable coaching prose without
              recalculating or modifying any numbers.
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
