import React, { useState } from 'react';
import type { PRTimelineEvent } from '@fitness-app/shared';

interface PRTimelineCardProps {
  events: PRTimelineEvent[];
}

export const PRTimelineCard: React.FC<PRTimelineCardProps> = ({ events }) => {
  const [showFormula, setShowFormula] = useState(false);

  return (
    <div className="flex flex-col gap-3 p-4 rounded-2xl bg-slate-900/80 border border-slate-800 shadow-sm">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-lg">🏆</span>
          <div className="flex flex-col">
            <span className="text-[10px] font-black uppercase tracking-wider text-amber-400/90 font-mono">
              Milestone Feed
            </span>
            <h2 className="text-sm font-bold text-slate-100">Personal Records Timeline</h2>
          </div>
        </div>

        <span className="text-xs font-mono font-bold text-slate-400 bg-slate-950/80 px-2 py-0.5 rounded-lg border border-slate-800">
          {events.length} {events.length === 1 ? 'Record' : 'Records'}
        </span>
      </div>

      {/* Events list */}
      {events.length === 0 ? (
        <div className="flex flex-col items-center justify-center p-6 text-center gap-2 bg-slate-950/40 rounded-xl border border-slate-800/60">
          <span className="text-2xl">🎯</span>
          <p className="text-xs text-slate-400 font-semibold">No personal records logged yet.</p>
          <p className="text-[11px] text-slate-500">
            Log working sets to track all-time weight and 1RM milestones automatically.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-2 max-h-[380px] overflow-y-auto pr-1">
          {events.map((ev) => {
            const isWeight = ev.type === 'weight_pr';
            const isFirst = ev.type === 'first_recorded';

            const badgeBg = isWeight
              ? 'bg-amber-500/15 border-amber-500/30 text-amber-300'
              : isFirst
                ? 'bg-cyan-500/15 border-cyan-500/30 text-cyan-300'
                : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300';

            const badgeText = isWeight ? 'Weight PR' : isFirst ? 'First Record' : '1RM PR';

            return (
              <div
                key={ev.id}
                className="flex items-center justify-between p-2.5 rounded-xl bg-slate-950/60 border border-slate-800/70 hover:border-slate-700/80 transition-colors"
              >
                <div className="flex flex-col gap-0.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-100">{ev.exerciseName}</span>
                    <span
                      className={`text-[9px] font-black px-1.5 py-0.2 rounded border uppercase tracking-wider ${badgeBg}`}
                    >
                      {badgeText}
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-400 font-mono">
                    {ev.load} kg × {ev.reps} reps (est. 1RM {ev.estimated1RM} kg)
                  </span>
                </div>

                <div className="flex flex-col items-end gap-0.5">
                  <span className="text-[10px] text-slate-500 font-mono">{ev.date}</span>
                  {ev.improvement > 0 ? (
                    <span className="text-xs font-black font-mono text-emerald-400">
                      +{ev.improvement} kg ({ev.improvementPercent}%)
                    </span>
                  ) : (
                    <span className="text-[10px] text-slate-500 font-mono">Baseline</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Formula toggle */}
      <div className="pt-1">
        <button
          type="button"
          onClick={() => setShowFormula((prev) => !prev)}
          aria-label="How PRs are calculated"
          className="text-[11px] font-semibold text-amber-400/80 hover:text-amber-300 transition-colors flex items-center gap-1"
        >
          <span>{showFormula ? '▾ Hide formula' : '▸ How PRs are calculated?'}</span>
        </button>

        {showFormula && (
          <div className="mt-2 p-3 rounded-xl bg-slate-950/80 border border-slate-800 text-[11px] text-slate-400 leading-relaxed flex flex-col gap-1 font-mono">
            <div>
              <span className="text-slate-200 font-bold">Epley Formula:</span> estimated 1RM = load
              × (1 + reps / 30).
            </div>
            <div>
              <span className="text-slate-200 font-bold">Weight PR:</span> highest working load ever
              logged for this exercise.
            </div>
            <div>
              <span className="text-slate-200 font-bold">1RM PR:</span> highest theoretical 1-rep
              maximum based on set volume.
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
