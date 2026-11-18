import React, { useState } from 'react';
import type { EffortShareResult } from '@fitness-app/shared';
import { Card } from './ui/index.ts';

interface EffortShareCardProps {
  effortShare: EffortShareResult;
}

export const EffortShareCard: React.FC<EffortShareCardProps> = ({ effortShare }) => {
  const [showFormula, setShowFormula] = useState(false);
  const { totalWorkingSets, hardSets, hardSetPercentage, breakdown, status } = effortShare;

  const getStatusConfig = () => {
    switch (status) {
      case 'high_effort':
        return {
          label: 'High Intensity (Optimal)',
          badge: 'bg-surface-raised text-primary border-border',
          dot: 'bg-primary',
          sub: '≥80% of sets taken to effective RIR 0–2 range for maximal growth.',
        };
      case 'moderate_effort':
        return {
          label: 'Moderate Intensity',
          badge: 'bg-surface-raised text-muted border-border',
          dot: 'bg-muted',
          sub: '60–79% hard sets. Push a bit closer to failure (RIR 1–2) on working sets.',
        };
      case 'low_effort':
        return {
          label: 'Submaximal',
          badge: 'bg-surface-raised text-muted border-border',
          dot: 'bg-muted',
          sub: '<60% hard sets. Most sets are RIR 3+; increase load or push closer to failure.',
        };
      default:
        return {
          label: 'No Sets Logged',
          badge: 'bg-surface-raised text-muted border-border',
          dot: 'bg-muted',
          sub: 'Log working sets with RIR values to measure effort quality.',
        };
    }
  };

  const cfg = getStatusConfig();

  return (
    <Card className="flex flex-col gap-3.5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-base" aria-hidden="true">
            🔥
          </span>
          <h4 className="text-xs font-semibold uppercase tracking-wider text-muted font-mono">
            Effort Quality (RIR 0–2)
          </h4>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 text-[10px] font-mono font-medium px-2 py-0.5 rounded-full border ${cfg.badge}`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`} />
            {cfg.label}
          </span>
          <button
            type="button"
            onClick={() => setShowFormula((v) => !v)}
            className="text-xs font-mono text-muted hover:text-primary transition-colors min-h-[44px] px-2 flex items-center"
            aria-expanded={showFormula}
          >
            {showFormula ? 'Hide' : 'How?'}
          </button>
        </div>
      </div>

      {/* Main KPI */}
      <div className="flex items-baseline gap-2">
        <span className="text-3xl font-light tabular-nums text-primary font-mono">
          {hardSetPercentage !== null ? `${hardSetPercentage}%` : '—'}
        </span>
        <span className="text-xs text-muted font-mono">
          hard sets ({hardSets} / {totalWorkingSets} total working sets)
        </span>
      </div>

      {/* RIR distribution bars */}
      {totalWorkingSets > 0 && (
        <div className="flex flex-col gap-2 pt-1">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted font-mono">
            RIR Distribution:
          </span>
          <div className="grid grid-cols-4 gap-1 sm:gap-2 text-center font-mono">
            <div className="flex flex-col p-1.5 sm:p-2 rounded-md bg-surface-raised border border-border">
              <span className="text-[9px] sm:text-[10px] text-muted font-semibold uppercase">
                RIR 0 (Max)
              </span>
              <span className="text-sm sm:text-base font-bold text-primary tabular-nums">
                {breakdown.rir0}
              </span>
            </div>
            <div className="flex flex-col p-1.5 sm:p-2 rounded-md bg-surface-raised border border-border">
              <span className="text-[9px] sm:text-[10px] text-muted font-semibold uppercase">
                RIR 1
              </span>
              <span className="text-sm sm:text-base font-bold text-primary tabular-nums">
                {breakdown.rir1}
              </span>
            </div>
            <div className="flex flex-col p-1.5 sm:p-2 rounded-md bg-surface-raised border border-border">
              <span className="text-[9px] sm:text-[10px] text-muted font-semibold uppercase">
                RIR 2
              </span>
              <span className="text-sm sm:text-base font-bold text-primary tabular-nums">
                {breakdown.rir2}
              </span>
            </div>
            <div className="flex flex-col p-1.5 sm:p-2 rounded-md bg-surface-raised border border-border">
              <span className="text-[9px] sm:text-[10px] text-muted font-semibold uppercase">
                RIR 3+
              </span>
              <span className="text-sm sm:text-base font-bold text-muted tabular-nums">
                {breakdown.rir3Plus}
              </span>
            </div>
          </div>
        </div>
      )}

      <p className="text-xs text-muted leading-relaxed">{cfg.sub}</p>

      {/* Formula explanation */}
      {showFormula && (
        <div className="p-3 rounded-md bg-surface-raised border border-border flex flex-col gap-1.5 text-xs font-mono text-muted">
          <div className="text-[10px] font-semibold text-muted uppercase tracking-wider">
            Formula
          </div>
          <div className="leading-relaxed">
            <span className="text-primary font-medium">Hard Set Share</span> = (Sets at RIR 0–2 ÷
            Total Working Sets) × 100%
          </div>
          <p className="text-[10px] text-muted leading-relaxed mt-0.5">
            Non-warmup sets within 0 to 2 repetitions in reserve provide maximal motor unit
            recruitment and mechanical tension for muscle hypertrophy. Target is ≥80% hard sets.
          </p>
        </div>
      )}
    </Card>
  );
};
