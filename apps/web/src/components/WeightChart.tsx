import React from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import type { WeightTrendPoint } from '@fitness-app/shared';
import { Card } from './ui/index.ts';

interface WeightChartProps {
  points: WeightTrendPoint[];
}

export const WeightChart: React.FC<WeightChartProps> = ({ points }) => {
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

  const chartData = points.map((p) => {
    const [, m, d] = p.date.split('-');
    return {
      date: `${m}/${d}`,
      fullDate: p.date,
      weight: p.weightKg,
      movingAvg: p.movingAverage,
    };
  });

  const validWeights = points
    .flatMap((p) => [p.weightKg, p.movingAverage])
    .filter((v): v is number => typeof v === 'number' && !isNaN(v));

  const minVal = validWeights.length > 0 ? Math.floor(Math.min(...validWeights) - 1) : 58;
  const maxVal = validWeights.length > 0 ? Math.ceil(Math.max(...validWeights) + 1) : 62;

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
      <div className="flex items-center gap-4 text-[11px] font-semibold text-slate-400">
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-0.5 bg-slate-400 rounded inline-block" />
          Daily
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-0.5 bg-amber-400 rounded inline-block" />
          7-Day Avg
        </span>
      </div>

      <div className="w-full h-56">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData} margin={{ top: 4, right: 8, left: -24, bottom: 0 }}>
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
                  const data = payload[0]?.payload;
                  return (
                    <div className="bg-slate-900 border border-slate-700/80 p-3 rounded-xl shadow-2xl text-xs flex flex-col gap-1.5">
                      <span className="font-bold text-slate-300 font-mono">{data?.fullDate}</span>
                      {data?.weight != null && (
                        <span className="text-slate-300">
                          Daily: <span className="font-black text-slate-100 tabular-nums">{data.weight} kg</span>
                        </span>
                      )}
                      {data?.movingAvg != null && (
                        <span className="text-amber-400">
                          7-Day Avg: <span className="font-black tabular-nums">{data.movingAvg} kg</span>
                        </span>
                      )}
                    </div>
                  );
                }
                return null;
              }}
            />
            <Line
              type="monotone"
              dataKey="weight"
              stroke="#64748b"
              strokeWidth={1.5}
              dot={{ r: 3, fill: '#64748b', strokeWidth: 0 }}
              activeDot={{ r: 5, fill: '#94a3b8' }}
              connectNulls
            />
            <Line
              type="monotone"
              dataKey="movingAvg"
              stroke="#f59e0b"
              strokeWidth={2.5}
              dot={false}
              activeDot={{ r: 5, fill: '#f59e0b' }}
              connectNulls
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
};
