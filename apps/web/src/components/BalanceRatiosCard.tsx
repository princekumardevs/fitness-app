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
          badge: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
        };
      case 'push_dominant':
        return {
          label: 'Push Dominant',
          badge: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
        };
      case 'pull_dominant':
        return {
          label: 'Pull Dominant',
          badge: 'bg-blue-500/15 text-blue-300 border-blue-500/30',
        };
      default:
        return {
          label: 'Need More Data',
          badge: 'bg-slate-800 text-slate-400 border-slate-700',
        };
    }
  };

  const getQuadHamstringBadge = () => {
    switch (quadHamstring.status) {
      case 'balanced':
        return {
          label: 'Balanced (1–1.5)',
          badge: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
        };
      case 'quad_dominant':
        return {
          label: 'Quad Dominant',
          badge: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
        };
      case 'hamstring_dominant':
        return {
          label: 'Hamstring Dominant',
          badge: 'bg-blue-500/15 text-blue-300 border-blue-500/30',
        };
      default:
        return {
          label: 'Need More Data',
          badge: 'bg-slate-800 text-slate-400 border-slate-700',
        };
    }
  };

  const ppCfg = getPushPullBadge();
  const qhCfg = getQuadHamstringBadge();

  return (
    <Card className="p-5 flex flex-col gap-4 border-slate-800">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-base" aria-hidden="true">
            ⚖️
          </span>
          <h4 className="text-xs font-black uppercase tracking-widest text-slate-300 font-mono">
            Movement Balance Ratios
          </h4>
        </div>
        <button
          type="button"
          onClick={() => setShowFormula((v) => !v)}
          className="text-[10px] font-bold text-slate-500 hover:text-amber-400 transition-colors min-h-[32px] px-1.5"
          aria-expanded={showFormula}
        >
          {showFormula ? 'Hide' : 'How?'}
        </button>
      </div>

      {/* 2 Tiles: Push/Pull and Quad/Hamstring */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 font-mono">
        {/* Push / Pull */}
        <div className="flex flex-col gap-2 p-3.5 rounded-xl bg-slate-950/60 border border-slate-800">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase text-slate-400">Push / Pull</span>
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${ppCfg.badge}`}
            >
              {ppCfg.label}
            </span>
          </div>

          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-black tabular-nums text-slate-100">
              {pushPull.ratio !== null ? `${pushPull.ratio}` : '—'}
            </span>
            <span className="text-[11px] text-slate-500 font-sans">
              ({pushPull.pushSets} push : {pushPull.pullSets} pull sets)
            </span>
          </div>

          <p className="text-[11px] text-slate-400 font-sans leading-relaxed">
            {pushPull.suggestion}
          </p>
        </div>

        {/* Quad / Hamstring */}
        <div className="flex flex-col gap-2 p-3.5 rounded-xl bg-slate-950/60 border border-slate-800">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase text-slate-400">Quad / Hamstring</span>
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${qhCfg.badge}`}
            >
              {qhCfg.label}
            </span>
          </div>

          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-black tabular-nums text-slate-100">
              {quadHamstring.ratio !== null ? `${quadHamstring.ratio}` : '—'}
            </span>
            <span className="text-[11px] text-slate-500 font-sans">
              ({quadHamstring.quadSets} quad : {quadHamstring.hamstringSets} ham sets)
            </span>
          </div>

          <p className="text-[11px] text-slate-400 font-sans leading-relaxed">
            {quadHamstring.suggestion}
          </p>
        </div>
      </div>

      {/* Formula explanation */}
      {showFormula && (
        <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 flex flex-col gap-2 text-[11px] font-mono text-slate-400">
          <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
            Formulas &amp; Balance Benchmarks
          </div>
          <div className="leading-relaxed">
            • <span className="text-amber-300">Push/Pull Ratio</span> = (Chest + Side Delts +
            Triceps) ÷ (Lats + Rear Delts + Biceps). Target range: 0.80–1.25 for balanced
            glenohumeral mechanics.
          </div>
          <div className="leading-relaxed">
            • <span className="text-amber-300">Quad/Hamstring Ratio</span> = Quads ÷ Hamstrings.
            Target range: 1.00–1.50 for knee joint stability and cruciate ligament protection.
          </div>
        </div>
      )}
    </Card>
  );
};
