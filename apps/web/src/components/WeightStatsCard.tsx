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
          dot: 'var(--color-primary)',
          sub: 'Lean bulk range: 0.25–0.30 kg/wk',
        };
      case 'gaining_fast':
        return {
          label: 'Gaining Fast',
          dot: '#f59e0b',
          sub: '>0.35 kg/wk — consider –150 kcal',
        };
      case 'stalled':
        return {
          label: 'Stalled',
          dot: '#f59e0b',
          sub: '<0.10 kg/wk — bump calories +150 kcal',
        };
      case 'losing':
        return {
          label: 'Losing Weight',
          dot: '#ef4444',
          sub: 'Weight dropping — increase calories to bulk',
        };
      default:
        return {
          label: 'Building Baseline',
          dot: 'var(--color-muted)',
          sub: 'Log 4+ days in a 7-day window for trend guidance',
        };
    }
  };

  const cfg = getStatusConfig();

  return (
    <Card className="p-5 flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h3
          className="font-semibold uppercase tracking-[0.08em]"
          style={{
            fontSize: 'var(--text-overline)',
            color: 'var(--color-muted)',
            fontFamily: 'var(--font-mono)',
          }}
        >
          Weight Overview
        </h3>
        <span
          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-sm font-semibold uppercase tracking-[0.08em]"
          style={{
            fontSize: 'var(--text-overline)',
            background: 'var(--color-surface-raised)',
            border: '1px solid var(--color-border)',
            color: 'var(--color-text)',
          }}
        >
          <span className="w-1.5 h-1.5 rounded-full" style={{ background: cfg.dot }} />
          {cfg.label}
        </span>
      </div>

      {/* 3 KPI tiles — key stats in stat light weight */}
      <div className="grid grid-cols-3 gap-1.5 sm:gap-2.5">
        <div
          className="flex flex-col items-center p-2 sm:p-3 rounded-md text-center"
          style={{
            background: 'var(--color-surface-raised)',
            border: '1px solid var(--color-border)',
          }}
        >
          <span
            className="uppercase tracking-[0.08em] font-semibold mb-1"
            style={{ fontSize: 'var(--text-overline)', color: 'var(--color-muted)' }}
          >
            Today
          </span>
          <span
            className="font-light tabular-nums leading-none"
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 'clamp(1rem, 4vw, 1.563rem)',
              color: 'var(--color-text)',
            }}
          >
            {latestWeight != null ? `${latestWeight}` : '—'}
          </span>
          <span
            className="mt-1"
            style={{ fontSize: 'var(--text-sm)', color: 'var(--color-muted)' }}
          >
            kg
          </span>
        </div>

        <div
          className="flex flex-col items-center p-2 sm:p-3 rounded-md text-center"
          style={{
            background: 'var(--color-surface-raised)',
            border: '1px solid var(--color-border)',
          }}
        >
          <span
            className="uppercase tracking-[0.08em] font-semibold mb-1"
            style={{ fontSize: 'var(--text-overline)', color: 'var(--color-muted)' }}
          >
            7-Day Avg
          </span>
          <span
            className="font-light tabular-nums leading-none"
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 'clamp(1rem, 4vw, 1.563rem)',
              color: 'var(--color-text)',
            }}
          >
            {movingAverage != null ? `${movingAverage}` : '—'}
          </span>
          <span
            className="mt-1"
            style={{ fontSize: 'var(--text-sm)', color: 'var(--color-muted)' }}
          >
            kg
          </span>
        </div>

        <div
          className="flex flex-col items-center p-2 sm:p-3 rounded-md text-center"
          style={{
            background: 'var(--color-surface-raised)',
            border: '1px solid var(--color-border)',
          }}
        >
          <span
            className="uppercase tracking-[0.08em] font-semibold mb-1"
            style={{ fontSize: 'var(--text-overline)', color: 'var(--color-muted)' }}
          >
            Rate
          </span>
          <span
            className="font-light tabular-nums leading-none"
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 'clamp(1rem, 4vw, 1.563rem)',
              color: 'var(--color-text)',
            }}
          >
            {weeklyRate != null ? `${weeklyRate > 0 ? '+' : ''}${weeklyRate}` : '—'}
          </span>
          <span
            className="mt-1"
            style={{ fontSize: 'var(--text-sm)', color: 'var(--color-muted)' }}
          >
            kg/wk
          </span>
        </div>
      </div>

      <p style={{ fontSize: 'var(--text-sm)', color: 'var(--color-muted)', lineHeight: 1.5 }}>
        {cfg.sub}
      </p>
    </Card>
  );
};
