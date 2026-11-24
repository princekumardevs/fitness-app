import React, { useState } from 'react';
import type { WeeklyReviewMetrics } from '@fitness-app/shared';

interface WeeklyReviewCardProps {
  metrics: WeeklyReviewMetrics | null;
  summary: string;
  isLoading?: boolean;
  onAskCoach?: (question: string) => void;
}

export const WeeklyReviewCard: React.FC<WeeklyReviewCardProps> = ({
  metrics,
  summary,
  isLoading = false,
  onAskCoach,
}) => {
  const [showFormula, setShowFormula] = useState(false);

  if (isLoading && !metrics) {
    return (
      <div className="flex flex-col gap-3 p-4 rounded-lg bg-surface border border-border animate-pulse">
        <div className="h-5 bg-surface-raised rounded-md w-1/3" />
        <div className="h-16 bg-surface-raised rounded-md" />
      </div>
    );
  }

  if (!metrics) {
    return null;
  }

  const badgeText = 'Computed Review 📊';

  return (
    <div className="flex flex-col gap-3.5 p-4 rounded-lg bg-surface border border-border">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-lg" aria-hidden="true">
            📋
          </span>
          <div className="flex flex-col">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-muted font-mono">
              Coaching Debrief
            </span>
            <div className="flex items-baseline gap-2">
              <h2 className="text-sm font-semibold text-primary">Weekly Review</h2>
              <span className="text-xs font-mono text-muted">
                {metrics.weekStart} – {metrics.weekEnd}
              </span>
            </div>
          </div>
        </div>

        <span className="text-[10px] font-mono font-medium px-2.5 py-0.5 rounded-full border border-border bg-surface-raised text-muted uppercase tracking-wider">
          {badgeText}
        </span>
      </div>

      {/* Numerical tiles */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <div className="flex flex-col p-2.5 rounded-md bg-surface-raised border border-border">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted font-mono">
            Workouts
          </span>
          <span className="text-lg font-bold font-mono text-primary tabular-nums">
            {metrics.totalWorkouts}
          </span>
        </div>

        <div className="flex flex-col p-2.5 rounded-md bg-surface-raised border border-border">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted font-mono">
            Hard Sets
          </span>
          <span className="text-lg font-bold font-mono text-primary tabular-nums">
            {metrics.totalHardSets}
          </span>
        </div>

        <div className="flex flex-col p-2.5 rounded-md bg-surface-raised border border-border">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted font-mono">
            Avg Sleep
          </span>
          <span className="text-lg font-bold font-mono text-primary tabular-nums">
            {metrics.avgSleep !== null ? `${metrics.avgSleep} hrs` : 'N/A'}
          </span>
        </div>

        <div className="flex flex-col p-2.5 rounded-md bg-surface-raised border border-border">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted font-mono">
            Weight Δ
          </span>
          <span className="text-lg font-bold font-mono text-primary tabular-nums">
            {metrics.weightChangeKg !== null
              ? `${metrics.weightChangeKg > 0 ? '+' : ''}${metrics.weightChangeKg} kg`
              : 'N/A'}
          </span>
        </div>
      </div>

      {/* Summary Narrative */}
      <div className="p-3.5 rounded-md bg-surface-raised border border-border text-xs text-primary leading-relaxed whitespace-pre-line font-sans">
        {summary}
      </div>

      {/* Ask coach button */}
      {onAskCoach && (
        <div className="flex justify-end pt-0.5">
          <button
            type="button"
            onClick={() => onAskCoach('What should I change next week?')}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-surface-raised hover:bg-surface border border-border text-primary transition-colors active:scale-95"
            aria-label="Ask coach about weekly review"
          >
            <span aria-hidden="true">🤖</span>
            <span>Ask coach</span>
          </button>
        </div>
      )}

      {/* Formula & Rule Disclosure Toggle */}
      <div className="pt-1">
        <button
          type="button"
          onClick={() => setShowFormula((prev) => !prev)}
          aria-label="How this review is generated"
          className="text-xs font-mono text-muted hover:text-primary transition-colors flex items-center gap-1 min-h-[44px]"
        >
          <span>{showFormula ? '▾ Hide explanation' : '▸ How this review is generated?'}</span>
        </button>

        {showFormula && (
          <div className="mt-2 p-3 rounded-md bg-surface-raised border border-border text-xs text-muted leading-relaxed flex flex-col gap-1.5 font-mono">
            <div>
              <span className="text-primary font-medium">Rule:</span> All numbers and commentary are
              computed deterministically in pure code from your session and daily records.
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
