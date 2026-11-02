import React from 'react';
import type { BulkingStatus } from '@fitness-app/shared';

interface WeightStatsCardProps {
  latestWeight?: number | null;
  movingAverage?: number | null;
  weeklyRate?: number | null;
  status?: BulkingStatus;
}

export const WeightStatsCard: React.FC<WeightStatsCardProps> = ({
  latestWeight,
  movingAverage,
  weeklyRate,
  status = 'insufficient_data',
}) => {
  const getStatusBadge = () => {
    switch (status) {
      case 'on_track':
        return {
          label: 'On Track (Lean Bulk)',
          desc: 'Target: 0.25–0.30 kg/week',
          classes: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
        };
      case 'gaining_fast':
        return {
          label: 'Gaining Fast',
          desc: 'Rate > 0.35 kg/week. Consider reducing calories slightly.',
          classes: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
        };
      case 'stalled':
        return {
          label: 'Stalled',
          desc: 'Rate < 0.10 kg/week for 2 weeks. Time to bump calories (+150 kcal).',
          classes: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
        };
      case 'insufficient_data':
      default:
        return {
          label: 'Building Baseline',
          desc: 'Log 4+ days in a 7-day window to activate trend guidance.',
          classes: 'bg-slate-700/40 text-slate-400 border-slate-600/40',
        };
    }
  };

  const badge = getStatusBadge();

  return (
    <section className="flex flex-col gap-3 p-4 bg-slate-800/80 border border-slate-700/70 rounded-2xl shadow-sm">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider">
          Weight Trend Overview
        </h3>
        <span
          className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${badge.classes}`}
        >
          {badge.label}
        </span>
      </div>

      {/* 3 KPI Stats Grid */}
      <div className="grid grid-cols-3 gap-2">
        {/* Latest */}
        <div className="flex flex-col p-2.5 rounded-xl bg-slate-900/80 border border-slate-800 text-center">
          <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
            Latest
          </span>
          <span className="text-base font-black text-slate-100 mt-0.5">
            {latestWeight !== undefined && latestWeight !== null ? `${latestWeight} kg` : '—'}
          </span>
        </div>

        {/* 7-Day Average */}
        <div className="flex flex-col p-2.5 rounded-xl bg-slate-900/80 border border-slate-800 text-center">
          <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
            7-Day Avg
          </span>
          <span className="text-base font-black text-indigo-400 mt-0.5">
            {movingAverage !== undefined && movingAverage !== null
              ? `${movingAverage} kg`
              : 'Need 4+ entries'}
          </span>
        </div>

        {/* Weekly Rate */}
        <div className="flex flex-col p-2.5 rounded-xl bg-slate-900/80 border border-slate-800 text-center">
          <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
            Weekly Rate
          </span>
          <span className="text-base font-black text-slate-200 mt-0.5">
            {weeklyRate !== undefined && weeklyRate !== null
              ? `${weeklyRate > 0 ? '+' : ''}${weeklyRate} kg/wk`
              : '—'}
          </span>
        </div>
      </div>

      <p className="text-xs text-slate-400 italic px-1">{badge.desc}</p>
    </section>
  );
};
