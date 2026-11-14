import React from 'react';
import {
  ResponsiveContainer,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Area,
  ComposedChart,
  ReferenceLine,
} from 'recharts';
import type { WeightTrendPoint, TrendBandPoint, ProjectionPoint } from '@fitness-app/shared';
import { Card } from './ui/index.ts';

interface WeightChartProps {
  points: WeightTrendPoint[];
  /** Extended points that include bandLow / bandHigh — optional. */
  trendBand?: TrendBandPoint[];
  /** 4-week linear projection points — optional. */
  projection?: ProjectionPoint[] | null;
  /** The date string of the last real data point (used to anchor projection). */
  lastDate?: string;
}

/**
 * WeightChart
 *
 * Displays:
 *  1. Daily weight scatter (grey line)
 *  2. 7-day moving average (amber line)
 *  3. ±0.125 kg lean-bulk corridor (soft amber shaded area) — only when
 *     trendBand is provided and has at least one point with MA data.
 *     Formula: band = MA ± 0.125 kg (target rate 0.25 kg/wk ± half a week)
 *  4. Linear projection as a dashed amber line — shown only when projection
 *     is provided, clearly separated from real data with a reference line.
 */
export const WeightChart: React.FC<WeightChartProps> = ({
  points,
  trendBand,
  projection,
  lastDate,
}) => {
  if (points.length === 0) {
    return (
      <Card className="p-8 flex flex-col items-center text-center gap-3">
        <div className="w-14 h-14 rounded-2xl bg-slate-800 border border-slate-700 flex items-center justify-center text-2xl">
          📉
        </div>
        <p className="text-sm font-bold text-slate-300">No weight history yet</p>
        <p className="text-xs text-slate-500 max-w-xs leading-relaxed">
          Log your morning bodyweight in the form below to track your lean bulk trend.
        </p>
      </Card>
    );
  }

  // ── Build chart data ────────────────────────────────────────────────────────
  // Real data points
  const realData = (trendBand ?? points).map((p) => {
    const [, m, d] = p.date.split('-');
    return {
      date: `${m}/${d}`,
      fullDate: p.date,
      weight: (p as WeightTrendPoint).weightKg,
      movingAvg: p.movingAverage,
      bandLow: (p as TrendBandPoint).bandLow ?? undefined,
      bandHigh: (p as TrendBandPoint).bandHigh ?? undefined,
    };
  });

  // Projection points (virtual dates after real data ends)
  const projData = projection
    ? projection.map((pp) => ({
        date: `+${pp.weekOffset}w`,
        fullDate: `${pp.weekOffset}-week projection`,
        weight: undefined,
        movingAvg: undefined,
        bandLow: undefined,
        bandHigh: undefined,
        projected: pp.projectedKg,
      }))
    : [];

  const allData = [...realData, ...projData];

  // Y-axis domain
  const validWeights = allData
    .flatMap((d) => [
      d.weight,
      d.movingAvg,
      d.bandLow,
      d.bandHigh,
      (d as { projected?: number }).projected,
    ])
    .filter((v): v is number => typeof v === 'number' && !isNaN(v));
  const minVal = validWeights.length > 0 ? Math.floor(Math.min(...validWeights) - 1) : 58;
  const maxVal = validWeights.length > 0 ? Math.ceil(Math.max(...validWeights) + 1) : 62;

  // Show band only if at least one point has band data
  const hasBand = realData.some((d) => d.bandLow !== undefined);
  // Show projection only if provided and non-empty
  const hasProjection = projData.length > 0;

  return (
    <Card className="p-5 flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-black text-slate-400 uppercase tracking-widest font-mono">
          Weight &amp; 7-Day Trend
        </h3>
        <span className="text-[11px] font-bold text-slate-500 tabular-nums font-mono">
          {points.length} entries
        </span>
      </div>

      {/* Legend row */}
      <div className="flex items-center gap-4 flex-wrap text-[11px] font-semibold text-slate-400">
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-0.5 bg-slate-400 rounded inline-block" />
          Daily
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-0.5 bg-amber-400 rounded inline-block" />
          7-Day Avg
        </span>
        {hasBand && (
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-2 rounded bg-amber-400/20 border border-amber-400/30 inline-block" />
            ±0.125 kg corridor
          </span>
        )}
        {hasProjection && (
          <span className="flex items-center gap-1.5">
            <span
              className="w-3 inline-block"
              style={{ height: 0, borderTop: '2px dashed #f59e0b' }}
            />
            Projection
          </span>
        )}
      </div>

      <div className="w-full h-56">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={allData} margin={{ top: 4, right: 8, left: -24, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
            <XAxis
              dataKey="date"
              stroke="#475569"
              fontSize={10}
              tickLine={false}
              axisLine={false}
              tick={{ fill: '#64748b' }}
            />
            <YAxis
              domain={[minVal, maxVal]}
              stroke="#475569"
              fontSize={10}
              tickLine={false}
              axisLine={false}
              tick={{ fill: '#64748b' }}
              tickFormatter={(v) => `${v}`}
            />
            <Tooltip
              content={({ active, payload }) => {
                if (active && payload && payload.length) {
                  const data = payload[0]?.payload as (typeof allData)[number] & {
                    projected?: number;
                  };
                  return (
                    <div className="bg-slate-900 border border-slate-700/80 p-3 rounded-xl shadow-2xl text-xs flex flex-col gap-1.5">
                      <span className="font-bold text-slate-300 font-mono">{data?.fullDate}</span>
                      {data?.weight != null && (
                        <span className="text-slate-300">
                          Daily:{' '}
                          <span className="font-black text-slate-100 tabular-nums">
                            {data.weight} kg
                          </span>
                        </span>
                      )}
                      {data?.movingAvg != null && (
                        <span className="text-amber-400">
                          7-Day Avg:{' '}
                          <span className="font-black tabular-nums">{data.movingAvg} kg</span>
                        </span>
                      )}
                      {data.bandLow != null && data.bandHigh != null && (
                        <span className="text-amber-400/60 text-[10px]">
                          Corridor: {data.bandLow}–{data.bandHigh} kg
                        </span>
                      )}
                      {data.projected != null && (
                        <span className="text-amber-300">
                          Projected:{' '}
                          <span className="font-black tabular-nums">{data.projected} kg</span>
                        </span>
                      )}
                    </div>
                  );
                }
                return null;
              }}
            />

            {/* ── Trend band (shaded corridor ± 0.125 kg) ── */}
            {hasBand && (
              <Area
                type="monotone"
                dataKey="bandHigh"
                stroke="none"
                fill="#f59e0b"
                fillOpacity={0.08}
                connectNulls
                activeDot={false}
                dot={false}
                legendType="none"
                name="Band high"
              />
            )}
            {hasBand && (
              <Area
                type="monotone"
                dataKey="bandLow"
                stroke="none"
                fill="#0f172a" // fill back to background to cut out the lower area
                fillOpacity={1}
                connectNulls
                activeDot={false}
                dot={false}
                legendType="none"
                name="Band low"
              />
            )}

            {/* ── Divider line between real data and projection ── */}
            {hasProjection && lastDate && (
              <ReferenceLine
                x={(() => {
                  const [, m, d] = lastDate.split('-');
                  return `${m}/${d}`;
                })()}
                stroke="#334155"
                strokeDasharray="4 2"
              />
            )}

            {/* ── Daily weight (grey dots) ── */}
            <Line
              type="monotone"
              dataKey="weight"
              name="Daily"
              stroke="#64748b"
              strokeWidth={1.5}
              dot={{ r: 3, fill: '#64748b', strokeWidth: 0 }}
              activeDot={{ r: 5, fill: '#94a3b8' }}
              connectNulls
            />

            {/* ── 7-day moving average (amber) ── */}
            <Line
              type="monotone"
              dataKey="movingAvg"
              name="7-Day Avg"
              stroke="#f59e0b"
              strokeWidth={2.5}
              dot={false}
              activeDot={{ r: 5, fill: '#f59e0b' }}
              connectNulls
            />

            {/* ── Projection (dashed amber) ── */}
            {hasProjection && (
              <Line
                type="monotone"
                dataKey="projected"
                name="Projection"
                stroke="#f59e0b"
                strokeWidth={2}
                strokeDasharray="6 4"
                dot={{ r: 3, fill: '#f59e0b', strokeWidth: 0 }}
                activeDot={{ r: 5, fill: '#fcd34d' }}
                connectNulls
              />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      {/* Corridor explanation */}
      {hasBand && (
        <p className="text-[10px] text-slate-600 leading-relaxed">
          Shaded corridor = 7-day average ± 0.125 kg (lean-bulk target: +0.25 kg/wk). Stay inside
          the band for optimal lean gains.
        </p>
      )}
    </Card>
  );
};
