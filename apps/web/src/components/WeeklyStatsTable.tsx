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
 * WeeklyStatsTable — DESIGN.md spec:
 * Header row: body-sm 600 muted.
 * Rows: separated by border.
 * Numbers: data-sm, right-aligned.
 * Strict monochrome.
 */
export const WeeklyStatsTable: React.FC<WeeklyStatsTableProps> = ({ rows }) => {
  if (rows.length === 0) {
    return (
      <div
        className="flex flex-col items-center justify-center p-8 text-center gap-2 rounded-lg"
        style={{
          background: 'var(--color-surface)',
          border: '1px solid var(--color-border)',
        }}
      >
        <span className="text-2xl">📋</span>
        <p
          className="font-semibold"
          style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text)' }}
        >
          No weekly data yet
        </p>
        <p style={{ fontSize: 'var(--text-sm)', color: 'var(--color-muted)' }}>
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
        <h4
          className="font-semibold uppercase tracking-[0.08em]"
          style={{
            fontSize: 'var(--text-overline)',
            color: 'var(--color-muted)',
            fontFamily: 'var(--font-mono)',
          }}
        >
          Weekly Summary
        </h4>
        <span
          className="tabular-nums"
          style={{
            fontSize: 'var(--text-overline)',
            color: 'var(--color-muted)',
            fontFamily: 'var(--font-mono)',
          }}
        >
          {rows.length} weeks
        </span>
      </div>

      {/* Horizontal scroll wrapper for small screens */}
      <div
        className="overflow-x-auto rounded-lg"
        style={{
          background: 'var(--color-surface)',
          border: '1px solid var(--color-border)',
        }}
      >
        <table className="w-full text-left border-collapse min-w-[520px]">
          <thead>
            <tr
              style={{
                borderBottom: '1px solid var(--color-border)',
                background: 'var(--color-surface-raised)',
                fontSize: 'var(--text-sm)',
                fontWeight: 600,
                color: 'var(--color-muted)',
              }}
            >
              <th className="px-3 py-2.5 font-semibold">Week</th>
              <th className="px-3 py-2.5 text-right font-semibold">
                Weight <span style={{ fontWeight: 400, color: 'var(--color-muted)' }}>kg</span>
              </th>
              <th className="px-3 py-2.5 text-right font-semibold">
                Calories <span style={{ fontWeight: 400, color: 'var(--color-muted)' }}>kcal</span>
              </th>
              <th className="px-3 py-2.5 text-right font-semibold">
                Protein <span style={{ fontWeight: 400, color: 'var(--color-muted)' }}>g/kg</span>
              </th>
              <th className="px-3 py-2.5 text-right font-semibold">Steps</th>
              <th className="px-3 py-2.5 text-right font-semibold">
                Sleep <span style={{ fontWeight: 400, color: 'var(--color-muted)' }}>h</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {displayRows.map((row) => (
              <tr
                key={row.weekStart}
                className="transition-colors"
                style={{
                  borderTop: '1px solid var(--color-border)',
                  fontFamily: 'var(--font-mono)',
                  fontSize: 'var(--text-sm)',
                }}
              >
                {/* Week label */}
                <td className="px-3 py-2.5 whitespace-nowrap">
                  <div className="flex items-center gap-1.5">
                    <span
                      className="font-semibold tabular-nums"
                      style={{ color: 'var(--color-text)' }}
                    >
                      {row.weekStart.slice(5)}
                    </span>
                    {row.qualityFlag && (
                      <span
                        title="Fewer than 3 days of weight logged — averages may be unreliable"
                        style={{ fontSize: '11px', cursor: 'help' }}
                        aria-label="Sparse data"
                      >
                        ⚠️
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 'var(--text-overline)', color: 'var(--color-muted)' }}>
                    {row.daysLogged}d logged
                  </div>
                </td>

                {/* Weight avg */}
                <td className="px-3 py-2.5 text-right tabular-nums">
                  <span
                    className="font-semibold"
                    style={{
                      color: row.weightAvg !== null ? 'var(--color-text)' : 'var(--color-muted)',
                    }}
                  >
                    {fmt(row.weightAvg)}
                  </span>
                </td>

                {/* Calories avg */}
                <td className="px-3 py-2.5 text-right tabular-nums">
                  <span
                    style={{
                      color: row.calAvg !== null ? 'var(--color-text)' : 'var(--color-muted)',
                    }}
                  >
                    {fmtInt(row.calAvg)}
                  </span>
                </td>

                {/* Protein per kg */}
                <td className="px-3 py-2.5 text-right tabular-nums">
                  {row.proteinPerKg !== null ? (
                    <span className="font-semibold" style={{ color: 'var(--color-text)' }}>
                      {fmt(row.proteinPerKg, 2)}
                    </span>
                  ) : (
                    <span style={{ color: 'var(--color-muted)' }}>—</span>
                  )}
                </td>

                {/* Steps */}
                <td className="px-3 py-2.5 text-right tabular-nums">
                  <span
                    style={{
                      color: row.stepsAvg !== null ? 'var(--color-text)' : 'var(--color-muted)',
                    }}
                  >
                    {fmtInt(row.stepsAvg)}
                  </span>
                </td>

                {/* Sleep */}
                <td className="px-3 py-2.5 text-right tabular-nums">
                  {row.sleepAvg !== null ? (
                    <span
                      style={{
                        color: row.sleepAvg < 6.5 ? 'var(--color-danger)' : 'var(--color-text)',
                      }}
                    >
                      {fmt(row.sleepAvg)}
                    </span>
                  ) : (
                    <span style={{ color: 'var(--color-muted)' }}>—</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Legend */}
      <p
        style={{
          fontSize: 'var(--text-overline)',
          color: 'var(--color-muted)',
          lineHeight: 1.4,
          padding: '0 4px',
        }}
      >
        ⚠️ fewer than 3 weight readings — averages may be unreliable. Sleep below 6.5h indicated in
        danger style.
      </p>
    </div>
  );
};
