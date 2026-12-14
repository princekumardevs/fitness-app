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
  adjustments?: { date: string; kcal: number }[];
  /** Extended points that include bandLow / bandHigh — optional. */
  trendBand?: TrendBandPoint[];
  /** 4-week linear projection points — optional. */
  projection?: ProjectionPoint[] | null;
  /** The date string of the last real data point (used to anchor projection). */
  lastDate?: string;
  onAskCoach?: (question: string) => void;
}

/**
 * WeightChart — DESIGN.md spec:
 * - Lines in primary at 2px (7-day average solid line).
 * - Raw daily points: small dots in muted.
 * - Projection: accent dashed line.
 * - Targets/corridors: surface-raised band with dashed edge.
 * - Minimal gridlines (border), labels in data-sm and muted.
 * - Tooltips: surface-raised with a 1px border, data typography.
 */
export const WeightChart: React.FC<WeightChartProps> = ({
  points,
  adjustments,
  trendBand,
  projection,
  lastDate,
  onAskCoach,
}) => {
  if (points.length === 0) {
    return (
      <Card className="p-8 flex flex-col items-center text-center gap-3">
        <div
          className="w-12 h-12 rounded-full flex items-center justify-center text-2xl"
          style={{
            background: 'var(--color-surface-raised)',
            border: '1px solid var(--color-border)',
          }}
        >
          📉
        </div>
        <p
          className="font-semibold"
          style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text)' }}
        >
          No weight history yet
        </p>
        <p style={{ fontSize: 'var(--text-sm)', color: 'var(--color-muted)', maxWidth: '280px' }}>
          Log your morning bodyweight to track your 7-day average and trend.
        </p>
      </Card>
    );
  }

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

  // Projection points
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

  const hasBand = realData.some((d) => d.bandLow !== undefined);
  const hasProjection = projData.length > 0;

  return (
    <Card className={adjustments ? 'min-w-0 flex flex-col gap-2' : 'p-5 flex flex-col gap-3'}>
      <div className="flex items-center justify-between">
        <h3
          className="font-semibold uppercase tracking-[0.08em]"
          style={{
            fontSize: 'var(--text-overline)',
            color: 'var(--color-muted)',
            fontFamily: 'var(--font-mono)',
          }}
        >
          {adjustments ? 'Trajectory · kg' : 'Weight & 7-Day Trend'}
        </h3>
        <div className="flex items-center gap-2">
          {onAskCoach && (
            <button
              type="button"
              onClick={() => onAskCoach('Why did my weight stall?')}
              className="flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold bg-surface-raised hover:bg-surface border border-border text-primary transition-colors active:scale-95"
              aria-label="Ask coach about weight trend"
            >
              <span aria-hidden="true">🤖</span>
              <span>Ask coach</span>
            </button>
          )}
          <span
            className="font-semibold tabular-nums"
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 'var(--text-overline)',
              color: 'var(--color-muted)',
            }}
          >
            {adjustments ? points.filter((p) => p.weightKg != null).length : points.length} entries
          </span>
        </div>
      </div>

      {/* Legend row */}
      <div
        className="flex items-center gap-4 flex-wrap"
        style={{ fontSize: 'var(--text-sm)', color: 'var(--color-muted)' }}
      >
        <span className="flex items-center gap-1.5">
          <span
            className="w-2 h-2 rounded-full inline-block"
            style={{ background: 'var(--color-muted)' }}
          />
          Daily
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-0.5 inline-block" style={{ background: 'var(--color-primary)' }} />
          7-Day Avg
        </span>
        {hasBand && (
          <span className="flex items-center gap-1.5">
            <span
              className="w-3 h-2 rounded-sm inline-block"
              style={{
                background: 'var(--color-surface-raised)',
                border: '1px dashed var(--color-border)',
              }}
            />
            {adjustments ? 'Target range' : '±0.125 kg corridor'}
          </span>
        )}
        {hasProjection && (
          <span className="flex items-center gap-1.5">
            <span
              className="w-3 inline-block"
              style={{ height: 0, borderTop: '2px dashed var(--color-accent)' }}
            />
            Projection
          </span>
        )}
      </div>

      <div className="w-full h-56">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={allData} margin={{ top: 4, right: 8, left: -24, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" vertical={false} />
            <XAxis
              dataKey="date"
              stroke="var(--color-border)"
              fontSize={10}
              tickLine={false}
              axisLine={false}
              tick={{ fill: 'var(--color-muted)', fontFamily: 'var(--font-mono)' }}
            />
            <YAxis
              domain={[minVal, maxVal]}
              stroke="var(--color-border)"
              fontSize={10}
              tickLine={false}
              axisLine={false}
              tick={{ fill: 'var(--color-muted)', fontFamily: 'var(--font-mono)' }}
              tickFormatter={(v) => `${v}`}
            />
            <Tooltip
              content={({ active, payload }) => {
                if (active && payload && payload.length) {
                  const data = payload[0]?.payload as (typeof allData)[number] & {
                    projected?: number;
                  };
                  return (
                    <div
                      className="p-3 rounded-md flex flex-col gap-1.5 text-xs"
                      style={{
                        background: 'var(--color-surface-raised)',
                        border: '1px solid var(--color-border)',
                        color: 'var(--color-text)',
                        fontFamily: 'var(--font-mono)',
                      }}
                    >
                      <span className="font-semibold" style={{ color: 'var(--color-muted)' }}>
                        {data?.fullDate}
                      </span>
                      {data?.weight != null && (
                        <div>
                          Daily:{' '}
                          <span className="font-semibold tabular-nums">{data.weight} kg</span>
                        </div>
                      )}
                      {data?.movingAvg != null && (
                        <div>
                          7-Day Avg:{' '}
                          <span
                            className="font-semibold tabular-nums"
                            style={{ color: 'var(--color-text)' }}
                          >
                            {data.movingAvg} kg
                          </span>
                        </div>
                      )}
                      {data.bandLow != null && data.bandHigh != null && (
                        <div
                          style={{ color: 'var(--color-muted)', fontSize: 'var(--text-overline)' }}
                        >
                          Corridor: {data.bandLow}–{data.bandHigh} kg
                        </div>
                      )}
                      {data.projected != null && (
                        <div style={{ color: 'var(--color-accent)' }}>
                          Projected:{' '}
                          <span className="font-semibold tabular-nums">{data.projected} kg</span>
                        </div>
                      )}
                    </div>
                  );
                }
                return null;
              }}
            />

            {/* Shaded Corridor */}
            {hasBand && (
              <Area
                type="monotone"
                dataKey="bandHigh"
                stroke="none"
                fill="var(--color-surface-raised)"
                fillOpacity={0.6}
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
                fill="var(--color-surface)"
                fillOpacity={1}
                connectNulls
                activeDot={false}
                dot={false}
                legendType="none"
                name="Band low"
              />
            )}

            {adjustments?.map((a) => (
              <ReferenceLine
                key={a.date}
                x={a.date.slice(5).replace('-', '/')}
                stroke="var(--color-text)"
                strokeDasharray="3 3"
                label={{
                  value: String(a.kcal),
                  position: 'insideTopRight',
                  fontSize: 10,
                  fill: 'var(--color-text)',
                }}
              />
            ))}
            {/* Divider line between real data and projection */}
            {hasProjection && lastDate && (
              <ReferenceLine
                x={(() => {
                  const [, m, d] = lastDate.split('-');
                  return `${m}/${d}`;
                })()}
                stroke="var(--color-border)"
                strokeDasharray="4 2"
              />
            )}

            {/* Daily weight (muted dots) */}
            <Line
              type="monotone"
              dataKey="weight"
              name="Daily"
              stroke="var(--color-border)"
              strokeWidth={1}
              dot={{ r: 3, fill: 'var(--color-muted)', strokeWidth: 0 }}
              activeDot={{ r: 4, fill: 'var(--color-text)' }}
              connectNulls={!adjustments}
            />

            {/* 7-day moving average (solid primary at 2px) */}
            <Line
              type="monotone"
              dataKey="movingAvg"
              name="7-Day Avg"
              stroke="var(--color-primary)"
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 5, fill: 'var(--color-primary)' }}
              connectNulls={!adjustments}
            />

            {/* Projection (dashed accent) */}
            {hasProjection && (
              <Line
                type="monotone"
                dataKey="projected"
                name="Projection"
                stroke="var(--color-accent)"
                strokeWidth={2}
                strokeDasharray="4 4"
                dot={{ r: 3, fill: 'var(--color-accent)', strokeWidth: 0 }}
                activeDot={{ r: 4, fill: 'var(--color-text)' }}
                connectNulls
              />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      {/* Corridor explanation */}
      {hasBand && !adjustments && (
        <p
          style={{ fontSize: 'var(--text-overline)', color: 'var(--color-muted)', lineHeight: 1.4 }}
        >
          Shaded corridor = 7-day average ± 0.125 kg (lean-bulk target: +0.25 kg/wk).
        </p>
      )}
    </Card>
  );
};
