import React, { useState } from 'react';
import type { BalanceRatiosResult } from '@fitness-app/shared';
import { Card } from './ui/index.ts';

interface BalanceRatiosCardProps {
  balanceRatios: BalanceRatiosResult;
}

export const BalanceRatiosCard: React.FC<BalanceRatiosCardProps> = ({ balanceRatios }) => {
  const [showFormula, setShowFormula] = useState(false);
  const { pushPull, quadHamstring } = balanceRatios;

  const getPushPullBadge = () => {
    switch (pushPull.status) {
      case 'balanced':
        return {
          label: 'Balanced (1:1)',
          badge: 'bg-surface-raised text-primary border-border',
        };
      case 'push_dominant':
        return {
          label: 'Push Dominant',
          badge: 'bg-surface-raised text-muted border-border',
        };
      case 'pull_dominant':
        return {
          label: 'Pull Dominant',
          badge: 'bg-surface-raised text-muted border-border',
        };
      default:
        return {
          label: 'Need More Data',
          badge: 'bg-surface-raised text-muted border-border',
        };
    }
  };

  const getQuadHamstringBadge = () => {
    switch (quadHamstring.status) {
      case 'balanced':
        return {
          label: 'Balanced (1–1.5)',
          badge: 'bg-surface-raised text-primary border-border',
        };
      case 'quad_dominant':
        return {
          label: 'Quad Dominant',
          badge: 'bg-surface-raised text-muted border-border',
        };
      case 'hamstring_dominant':
        return {
          label: 'Hamstring Dominant',
          badge: 'bg-surface-raised text-muted border-border',
        };
      default:
        return {
          label: 'Need More Data',
          badge: 'bg-surface-raised text-muted border-border',
        };
    }
  };

  const ppCfg = getPushPullBadge();
  const qhCfg = getQuadHamstringBadge();

  return (
    <Card className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-base" aria-hidden="true">
            ⚖️
          </span>
          <h4 className="text-xs font-semibold uppercase tracking-wider text-muted font-mono">
            Movement Balance Ratios
          </h4>
        </div>
        <button
          type="button"
          onClick={() => setShowFormula((v) => !v)}
          className="text-xs font-mono text-muted hover:text-primary transition-colors min-h-[44px] px-2 flex items-center"
          aria-expanded={showFormula}
        >
          {showFormula ? 'Hide' : 'How?'}
        </button>
      </div>

      {/* 2 Tiles: Push/Pull and Quad/Hamstring */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* Push / Pull */}
        <div className="flex flex-col gap-2 p-3.5 rounded-md bg-surface-raised border border-border">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted font-mono">
              Push / Pull
            </span>
            <span
              className={`text-[10px] font-mono font-medium px-2 py-0.5 rounded-full border ${ppCfg.badge}`}
            >
              {ppCfg.label}
            </span>
          </div>

          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-light font-mono tabular-nums text-primary">
              {pushPull.ratio !== null ? `${pushPull.ratio}` : '—'}
            </span>
            <span className="text-xs text-muted font-mono">
              ({pushPull.pushSets} push : {pushPull.pullSets} pull sets)
            </span>
          </div>

          <p className="text-xs text-muted font-sans leading-relaxed">{pushPull.suggestion}</p>
        </div>

        {/* Quad / Hamstring */}
        <div className="flex flex-col gap-2 p-3.5 rounded-md bg-surface-raised border border-border">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted font-mono">
              Quad / Hamstring
            </span>
            <span
              className={`text-[10px] font-mono font-medium px-2 py-0.5 rounded-full border ${qhCfg.badge}`}
            >
              {qhCfg.label}
            </span>
          </div>

          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-light font-mono tabular-nums text-primary">
              {quadHamstring.ratio !== null ? `${quadHamstring.ratio}` : '—'}
            </span>
            <span className="text-xs text-muted font-mono">
              ({quadHamstring.quadSets} quad : {quadHamstring.hamstringSets} ham sets)
            </span>
          </div>

          <p className="text-xs text-muted font-sans leading-relaxed">{quadHamstring.suggestion}</p>
        </div>
      </div>

      {/* Formula explanation */}
      {showFormula && (
        <div className="p-3 rounded-md bg-surface-raised border border-border flex flex-col gap-2 text-xs font-mono text-muted">
          <div className="text-[10px] font-semibold text-muted uppercase tracking-wider">
            Formulas &amp; Balance Benchmarks
          </div>
          <div className="leading-relaxed">
            • <span className="text-primary font-medium">Push/Pull Ratio</span> = (Chest + Side
            Delts + Triceps) ÷ (Lats + Rear Delts + Biceps). Target range: 0.80–1.25 for balanced
            glenohumeral mechanics.
          </div>
          <div className="leading-relaxed">
            • <span className="text-primary font-medium">Quad/Hamstring Ratio</span> = Quads ÷
            Hamstrings. Target range: 1.00–1.50 for knee joint stability and cruciate ligament
            protection.
          </div>
        </div>
      )}
    </Card>
  );
};
