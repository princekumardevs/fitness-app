import React, { useState } from 'react';
import { loadLabel, type PRTimelineEvent } from '@fitness-app/shared';

interface PRTimelineCardProps {
  events: PRTimelineEvent[];
}

export const PRTimelineCard: React.FC<PRTimelineCardProps> = ({ events }) => {
  const [limit, setLimit] = useState(12);
  const [showFormula, setShowFormula] = useState(false);

  return (
    <div className="flex flex-col gap-3 p-4 rounded-lg bg-surface border border-border">
      {/* Header */}
      <div className="flex flex-wrap gap-2 items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="flex flex-col">
            <h2 className="text-lg font-semibold text-primary">Personal Records Timeline</h2>
          </div>
        </div>

        <span className="text-sm font-mono font-medium text-muted bg-surface-raised px-2 py-0.5 rounded-md border border-border">
          {events.length} {events.length === 1 ? 'Record' : 'Records'}
        </span>
      </div>

      {/* Events list */}
      {events.length === 0 ? (
        <div className="flex flex-col items-center justify-center p-6 text-center gap-2">
          <p className="text-sm text-muted font-semibold">No personal records logged yet.</p>
          <p className="text-sm text-muted">
            Log working sets to track load, rep, hold and estimated 1RM milestones automatically.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-2 ">
          {events.slice(0, limit).map((ev) => {
            const isWeight = ev.type === 'weight_pr';
            const isFirst = ev.type === 'first_recorded';
            const badgeText =
              ev.type === 'rep_pr'
                ? 'Rep PR'
                : ev.type === 'duration_pr'
                  ? 'Duration PR'
                  : isWeight
                    ? 'Weight PR'
                    : isFirst
                      ? 'First Record'
                      : '1RM PR';

            return (
              <div
                key={ev.id}
                className="flex flex-wrap items-start justify-between gap-2 py-3 border-t border-border"
              >
                <div className="flex flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-primary">{ev.exerciseName}</span>
                    <span className="text-xs font-medium text-muted">{badgeText}</span>
                  </div>
                  <span className="text-sm text-muted font-mono">
                    {ev.seconds
                      ? ev.seconds + ' s'
                      : (ev.load
                          ? (ev.exerciseSlug === 'weighted-pull-up'
                              ? '+' + ev.load + ' kg'
                              : ev.load +
                                ' ' +
                                (ev.loadUnit ? loadLabel(ev.exerciseSlug, ev.loadUnit) : 'kg')) +
                            ' × '
                          : '') +
                        ev.reps +
                        ' reps'}{' '}
                    {ev.assistance}
                    {ev.load > 0 && !ev.loadUnit && ev.exerciseSlug !== 'weighted-pull-up'
                      ? ' · unit unknown'
                      : ''}
                    {ev.estimated1RM !== undefined && (
                      <>
                        {' '}
                        (est. {ev.exerciseSlug === 'weighted-pull-up' ? 'total ' : ''}1RM{' '}
                        {ev.estimated1RM} kg)
                      </>
                    )}
                  </span>
                </div>

                <div className="flex flex-wrap gap-2 items-baseline">
                  <span className="text-sm text-muted font-mono">{ev.date}</span>
                  {ev.improvement > 0 ? (
                    <span className="text-sm font-bold font-mono text-primary">
                      +{ev.improvement}{' '}
                      {ev.type === 'duration_pr' ? 's' : ev.type === 'rep_pr' ? 'reps' : 'kg'} (
                      {ev.improvementPercent}%)
                    </span>
                  ) : (
                    <span className="text-sm text-muted font-mono">Baseline</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {limit < events.length && (
        <button onClick={() => setLimit(limit + 12)}>Show more records</button>
      )}
      <div className="pt-1">
        <button
          type="button"
          onClick={() => setShowFormula((prev) => !prev)}
          aria-label="How PRs are calculated"
          className="text-sm font-mono text-muted hover:text-primary transition-colors flex items-center gap-1 min-h-[44px]"
        >
          <span>{showFormula ? '▾ Hide formula' : '▸ How PRs are calculated?'}</span>
        </button>

        {showFormula && (
          <div className="mt-2 p-3 rounded-md bg-surface-raised border border-border text-sm text-muted leading-relaxed flex flex-col gap-1 font-mono">
            <div>
              <span className="text-primary font-medium">Epley Formula:</span> estimated 1RM = load
              × (1 + reps / 30).
            </div>
            <div>
              <span className="text-primary font-medium">Weight PR:</span> highest working load ever
              logged for this exercise.
            </div>
            <div>
              <span className="text-primary font-medium">1RM PR:</span> highest theoretical 1-rep
              maximum based on set volume.
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
