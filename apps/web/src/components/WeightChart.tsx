import React from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from 'recharts';
import type { WeightTrendPoint } from '@fitness-app/shared';

interface WeightChartProps {
  points: WeightTrendPoint[];
}

export const WeightChart: React.FC<WeightChartProps> = ({ points }) => {
  if (points.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center p-8 bg-slate-800/60 border border-slate-700/60 rounded-2xl text-center gap-2">
        <span className="text-2xl">📉</span>
        <p className="text-sm font-semibold text-slate-300">No weight history yet</p>
        <p className="text-xs text-slate-500">Log your morning bodyweight above to track your bulk.</p>
      </div>
    );
  }

  // Format data for recharts
  const chartData = points.map((p) => {
    const [, m, d] = p.date.split('-');
    return {
      date: `${m}/${d}`,
      fullDate: p.date,
      weight: p.weightKg,
      movingAvg: p.movingAverage,
    };
  });

  // Calculate dynamic Y-axis domain
  const validWeights = points
    .flatMap((p) => [p.weightKg, p.movingAverage])
    .filter((v): v is number => typeof v === 'number' && !isNaN(v));

  const minVal = validWeights.length > 0 ? Math.floor(Math.min(...validWeights) - 1) : 58;
  const maxVal = validWeights.length > 0 ? Math.ceil(Math.max(...validWeights) + 1) : 62;

  return (
    <div className="flex flex-col gap-2 p-4 bg-slate-800/80 border border-slate-700/70 rounded-2xl shadow-sm">
      <div className="flex items-center justify-between border-b border-slate-700/60 pb-2">
        <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider">
          Weight & 7-Day Trend
        </h3>
        <span className="text-[11px] text-slate-400 font-semibold">{points.length} entries</span>
      </div>

      <div className="w-full h-56 pt-2">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData} margin={{ top: 8, right: 10, left: -20, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#334155" vertical={false} />
            <XAxis
              dataKey="date"
              stroke="#64748b"
              fontSize={11}
              tickLine={false}
              axisLine={{ stroke: '#475569' }}
            />
            <YAxis
              domain={[minVal, maxVal]}
              stroke="#64748b"
              fontSize={11}
              tickLine={false}
              axisLine={{ stroke: '#475569' }}
              tickFormatter={(v) => `${v}`}
            />
            <Tooltip
              content={({ active, payload }) => {
                if (active && payload && payload.length) {
                  const data = payload[0]?.payload;
                  return (
                    <div className="bg-slate-900 border border-slate-700 p-2.5 rounded-xl shadow-xl text-xs flex flex-col gap-1">
                      <span className="font-bold text-slate-300">{data?.fullDate}</span>
                      {data?.weight !== null && data?.weight !== undefined && (
                        <span className="text-slate-200">
                          Daily:{' '}
                          <span className="font-bold text-slate-100">{data.weight} kg</span>
                        </span>
                      )}
                      {data?.movingAvg !== null && data?.movingAvg !== undefined && (
                        <span className="text-indigo-300">
                          7-Day Avg:{' '}
                          <span className="font-bold text-indigo-400">{data.movingAvg} kg</span>
                        </span>
                      )}
                    </div>
                  );
                }
                return null;
              }}
            />
            <Legend
              verticalAlign="top"
              align="right"
              iconSize={8}
              wrapperStyle={{ fontSize: '11px', paddingBottom: '8px' }}
            />
            {/* Daily weight dots & line */}
            <Line
              type="monotone"
              dataKey="weight"
              name="Daily"
              stroke="#94a3b8"
              strokeWidth={1.5}
              dot={{ r: 3, fill: '#94a3b8' }}
              connectNulls
            />
            {/* 7-day average solid trend */}
            <Line
              type="monotone"
              dataKey="movingAvg"
              name="7-Day Avg"
              stroke="#818cf8"
              strokeWidth={2.5}
              dot={false}
              connectNulls
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};
