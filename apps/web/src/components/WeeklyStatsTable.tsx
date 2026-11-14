import React from 'react';
import type { WeeklyRow } from '@fitness-app/shared';

interface WeeklyStatsTableProps {
  rows: WeeklyRow[];
}

function fmt(val: number | null, decimals = 1): string {
  if (val === null) return '—';
  return val.toFixed(decimals);
}

function fmtInt(val: number | null): string {
  if (val === null) return '—';
  return Math.round(val).toLocaleString();
}

/**
 * WeeklyStatsTable
 *
 * Displays a scrollable table of per-week averages:
 *   Week | Weight avg | Calories avg | Protein/kg | Steps avg | Sleep avg
 *
 * A ⚠️ badge appears on rows with qualityFlag=true (fewer than 3 days of weight
 * data in that week), alerting the user that the averages may be unreliable.
 *
 * Fields show "—" when no data was logged for that metric in a given week.
 */
export const WeeklyStatsTable: React.FC<WeeklyStatsTableProps> = ({ rows }) => {
  if (rows.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center p-8 text-center gap-2 bg-slate-900/60 border border-slate-800 rounded-2xl">
        <span className="text-2xl">📋</span>
        <p className="text-sm font-bold text-slate-300">No weekly data yet</p>
        <p className="text-xs text-slate-500">
          Log weight and calories for a week to see the summary table.
        </p>
      </div>
    );
  }

  // Most-recent week first
  const displayRows = [...rows].reverse();

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between px-1">
        <h4 className="text-[10px] font-black text-slate-500 uppercase tracking-widest font-mono">
          Weekly Summary
        </h4>
        <span className="text-[10px] text-slate-600 font-mono">{rows.length} weeks</span>
      </div>

      {/* Horizontal scroll wrapper for small screens */}
      <div className="overflow-x-auto rounded-2xl border border-slate-800">
        <table className="w-full text-xs font-mono text-left border-collapse min-w-[520px]">
          <thead>
            <tr className="bg-slate-900/90 text-[10px] font-black uppercase tracking-widest text-slate-500">
              <th className="px-3 py-2.5 font-black">Week</th>
              <th className="px-3 py-2.5 text-right">
                Weight
                <span className="font-normal text-slate-600 normal-case ml-1">kg</span>
              </th>
              <th className="px-3 py-2.5 text-right">
                Calories
                <span className="font-normal text-slate-600 normal-case ml-1">kcal</span>
              </th>
              <th className="px-3 py-2.5 text-right">
                Protein
                <span className="font-normal text-slate-600 normal-case ml-1">g/kg</span>
              </th>
              <th className="px-3 py-2.5 text-right">Steps</th>
              <th className="px-3 py-2.5 text-right">
                Sleep
                <span className="font-normal text-slate-600 normal-case ml-1">h</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {displayRows.map((row, idx) => (
              <tr
                key={row.weekStart}
                className={`border-t border-slate-800/80 transition-colors ${
                  idx === 0 ? 'bg-slate-800/30' : 'bg-slate-900/40 hover:bg-slate-800/20'
                }`}
              >
                {/* Week label */}
                <td className="px-3 py-2.5 whitespace-nowrap">
                  <div className="flex items-center gap-1.5">
                    <span className="text-slate-300 font-bold tabular-nums">
                      {row.weekStart.slice(5)}
                    </span>
                    {row.qualityFlag && (
                      <span
                        title="Fewer than 3 days of weight logged — averages may be unreliable"
                        className="text-amber-400 text-[11px] cursor-help"
                        aria-label="Sparse data"
                      >
                        ⚠️
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-slate-600 tabular-nums">
                    {row.daysLogged}d logged
                  </div>
                </td>

                {/* Weight avg */}
                <td className="px-3 py-2.5 text-right tabular-nums">
                  <span
                    className={
                      row.weightAvg !== null ? 'text-slate-100 font-bold' : 'text-slate-600'
                    }
                  >
                    {fmt(row.weightAvg)}
                  </span>
                </td>

                {/* Calories avg */}
                <td className="px-3 py-2.5 text-right tabular-nums">
                  <span className={row.calAvg !== null ? 'text-slate-200' : 'text-slate-600'}>
                    {fmtInt(row.calAvg)}
                  </span>
                </td>

                {/* Protein per kg */}
                <td className="px-3 py-2.5 text-right tabular-nums">
                  {row.proteinPerKg !== null ? (
                    <span
                      className={
                        row.proteinPerKg >= 2.0
                          ? 'text-emerald-400 font-bold'
                          : row.proteinPerKg >= 1.6
                            ? 'text-amber-400'
                            : 'text-rose-400'
                      }
                    >
                      {fmt(row.proteinPerKg, 2)}
                    </span>
                  ) : (
                    <span className="text-slate-600">—</span>
                  )}
                </td>

                {/* Steps */}
                <td className="px-3 py-2.5 text-right tabular-nums">
                  <span className={row.stepsAvg !== null ? 'text-slate-300' : 'text-slate-600'}>
                    {fmtInt(row.stepsAvg)}
                  </span>
                </td>

                {/* Sleep */}
                <td className="px-3 py-2.5 text-right tabular-nums">
                  {row.sleepAvg !== null ? (
                    <span
                      className={
                        row.sleepAvg >= 7.5
                          ? 'text-emerald-400'
                          : row.sleepAvg >= 6.5
                            ? 'text-slate-300'
                            : 'text-rose-400'
                      }
                    >
                      {fmt(row.sleepAvg)}
                    </span>
                  ) : (
                    <span className="text-slate-600">—</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Legend */}
      <p className="text-[10px] text-slate-600 px-1 leading-relaxed">
        ⚠️ fewer than 3 weight readings — averages may be unreliable. Protein/kg coloured:{' '}
        <span className="text-emerald-400">≥2.0</span> optimal ·{' '}
        <span className="text-amber-400">≥1.6</span> adequate ·{' '}
        <span className="text-rose-400">below</span>. Sleep:{' '}
        <span className="text-emerald-400">≥7.5 h</span> optimal ·{' '}
        <span className="text-rose-400">below 6.5 h</span> at-risk.
      </p>
    </div>
  );
};
