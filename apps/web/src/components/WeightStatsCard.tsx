import React from 'react';
import type { BulkingStatus } from '@fitness-app/shared';
import { Card } from './ui/index.ts';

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
  const getStatusConfig = () => {
    switch (status) {
      case 'on_track':
        return {
          label: 'On Track',
          sub: 'Lean bulk range: 0.25–0.30 kg/wk',
          dot: 'bg-emerald-400',
          badge: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
        };
      case 'gaining_fast':
        return {
          label: 'Gaining Fast',
          sub: '>0.35 kg/wk — consider –150 kcal',
          dot: 'bg-amber-400',
          badge: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
        };
      case 'stalled':
        return {
          label: 'Stalled',
          sub: '<0.10 kg/wk — bump calories +150 kcal',
          dot: 'bg-rose-400',
          badge: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
        };
      default:
        return {
          label: 'Building Baseline',
          sub: 'Log 4+ days in a 7-day window for trend guidance',
          dot: 'bg-slate-500',
          badge: 'bg-slate-700/40 text-slate-400 border-slate-600/40',
        };
    }
  };

  const cfg = getStatusConfig();

  return (
    <Card className="p-5 flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-black text-slate-400 uppercase tracking-widest font-mono">
          Weight Overview
        </h3>
        <span className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full border ${cfg.badge}`}>
          <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`} />
          {cfg.label}
        </span>
      </div>

      {/* 3 KPI tiles */}
      <div className="grid grid-cols-3 gap-2.5">
        <div className="flex flex-col items-center p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
          <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-1">Today</span>
          <span className="text-lg font-black tabular-nums text-slate-100">
            {latestWeight != null ? `${latestWeight}` : '—'}
          </span>
          <span className="text-[10px] text-slate-500 mt-0.5">kg</span>
        </div>

        <div className="flex flex-col items-center p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
          <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-1">7-Day Avg</span>
          <span className="text-lg font-black tabular-nums text-amber-400">
            {movingAverage != null ? `${movingAverage}` : '—'}
          </span>
          <span className="text-[10px] text-slate-500 mt-0.5">kg</span>
        </div>

        <div className="flex flex-col items-center p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
          <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-1">Rate</span>
          <span className={`text-lg font-black tabular-nums ${
            weeklyRate != null
              ? weeklyRate > 0 ? 'text-emerald-400' : weeklyRate < 0 ? 'text-rose-400' : 'text-slate-300'
              : 'text-slate-500'
          }`}>
            {weeklyRate != null ? `${weeklyRate > 0 ? '+' : ''}${weeklyRate}` : '—'}
          </span>
          <span className="text-[10px] text-slate-500 mt-0.5">kg/wk</span>
        </div>
      </div>

      <p className="text-[11px] text-slate-500 leading-relaxed">{cfg.sub}</p>
    </Card>
  );
};
