import { WeightChart } from './WeightChart.tsx';
import { HistoricalReview } from './HistoricalReview.tsx';
import { defaultStart } from '@fitness-app/shared';
import React from 'react';
import type {
  IDailyLog,
  WeightTrendPoint,
  IMeasurement,
  TrendBandPoint,
  ProjectionPoint,
  WeeklyRow,
  MaintenanceEstimate,
  WeeklyReviewMetrics,
} from '@fitness-app/shared';
import { getTodayDateIST, formatDisplayDate } from '@fitness-app/shared';
import { phase, type Block } from '@fitness-app/shared';
import { CutPanel } from './BlockPanel.tsx';
import { DailyLogForm } from './DailyLogForm.tsx';
import { MeasurementsSection } from './MeasurementsSection.tsx';

import { WeeklyStatsTable } from './WeeklyStatsTable.tsx';
import { NutritionPreview } from './NutritionPreview.tsx';

interface DailyViewProps {
  block?: Block | null;
  today?: string;
  checkingBlock?: boolean;
  measurementsLoading?: boolean;
  measurementsError?: boolean;
  loading?: boolean;
  error?: boolean;
  retry?: () => void;
  selectedDate: string;
  onSelectDate: (date: string) => void;
  dailyLog?: IDailyLog | null;
  dailySyncState?: 'pending' | 'failed';
  onSaveDailyLog: (data: Partial<IDailyLog>) => void;
  isSaving?: boolean;
  weightPoints: WeightTrendPoint[];
  latestWeightInfo: WeightTrendPoint | null;
  currentMeasurement?: IMeasurement | null;
  measurementHistory?: IMeasurement[];
  onSaveMeasurement?: (data: Partial<IMeasurement>) => void;
  isSavingMeasurement?: boolean;
  measurementSaveFailed?: boolean;
  /** Trend band points (MA ± 0.125 kg corridor). */
  trendBand?: TrendBandPoint[];
  /** 4-week projection from the last moving average. */
  projection4?: ProjectionPoint[] | null;
  /** Weekly summary table rows. */
  weeklyRows?: WeeklyRow[];
  /** Adaptive maintenance estimate (requires ≥3 qualifying weeks). */
  maintenance?: MaintenanceEstimate | null;
  weeklyReview?: { metrics: WeeklyReviewMetrics; summary: string } | null;
  isReviewLoading?: boolean;
  onAskCoach?: (question: string) => void;
}

function shiftDateString(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, (d ?? 1) + deltaDays, 12, 0, 0));
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export const DailyView: React.FC<DailyViewProps> = ({
  measurementsLoading,
  measurementsError,
  loading,
  error,
  retry,
  selectedDate,
  onSelectDate,
  dailyLog,
  dailySyncState,
  onSaveDailyLog,
  isSaving,
  block,
  today = getTodayDateIST(),
  checkingBlock,
  weightPoints,
  currentMeasurement,
  measurementHistory = [],
  onSaveMeasurement,
  isSavingMeasurement,
  measurementSaveFailed,
  weeklyRows = [],
  onAskCoach,
}) => {
  const [nutritionOpened, setOpened] = React.useState(false);
  const [tab, setTab] = React.useState('Daily');
  const [range, setRange] = React.useState(90);
  const points = weightPoints.filter((p) => !range || p.date >= shiftDateString(today, 1 - range));
  const logged = points.filter((p) => p.weightKg != null);
  const dateControls = (
    <div className="date-controls">
      <div className="flex justify-around gap-4 text-sm font-medium">
        <button onClick={() => onSelectDate(shiftDateString(today, -1))}>Yesterday</button>
        <button aria-label="Log today" onClick={() => onSelectDate(today)}>
          Today
        </button>
      </div>

      {/* Date Navigator */}
      <div
        className="flex items-center justify-between p-2 rounded-md"
        style={{
          background: 'var(--color-surface-raised)',
          border: '1px solid var(--color-border)',
        }}
      >
        <button
          type="button"
          aria-label="Previous Day"
          onClick={() => onSelectDate(shiftDateString(selectedDate, -1))}
          className="flex items-center justify-center font-bold text-lg hover:opacity-70 active:opacity-50 transition-opacity"
          style={{
            minHeight: 'var(--tap-min)',
            minWidth: 'var(--tap-min)',
            color: 'var(--color-text)',
            transitionDuration: 'var(--duration-fast)',
          }}
        >
          ←
        </button>

        <div className="flex flex-col items-center">
          <span
            className="font-semibold uppercase tracking-[0.08em]"
            style={{
              fontSize: 'var(--text-overline)',
              color: 'var(--color-muted)',
              fontFamily: 'var(--font-mono)',
            }}
          >
            {formatDisplayDate(selectedDate)}
          </span>
          <input
            aria-label="Log date"
            type="date"
            value={selectedDate}
            max={today}
            onChange={(e) => {
              if (e.target.value && e.target.value <= today) onSelectDate(e.target.value);
            }}
          />
        </div>

        <button
          type="button"
          aria-label="Next Day"
          disabled={selectedDate >= getTodayDateIST()}
          onClick={() => onSelectDate(shiftDateString(selectedDate, 1))}
          className="flex items-center justify-center font-bold text-lg hover:opacity-70 active:opacity-50 transition-opacity"
          style={{
            minHeight: 'var(--tap-min)',
            minWidth: 'var(--tap-min)',
            color: 'var(--color-text)',
            transitionDuration: 'var(--duration-fast)',
          }}
        >
          →
        </button>
      </div>
    </div>
  );
  return (
    <div className="flex flex-col gap-3 w-full max-w-xl mx-auto animate-in fade-in duration-150">
      {/* Page header */}
      <h1>Health</h1>
      <div className="switcher">
        {['Daily', 'Nutrition', 'Trends'].map((t) => (
          <button
            key={t}
            aria-pressed={tab === t}
            onClick={() => {
              if (t === 'Nutrition') setOpened(true);
              setTab(t);
            }}
          >
            {t}
          </button>
        ))}
      </div>
      {tab !== 'Trends' && dateControls}

      <div hidden={tab !== 'Daily'}>
        {loading ? (
          <p role="status">Loading daily metrics…</p>
        ) : error ? (
          <button onClick={retry}>Couldn’t load metrics. Retry</button>
        ) : (
          <>
            {!navigator.onLine && (
              <p>Offline · {dailyLog ? 'Cached values' : 'No saved copy on this device'}</p>
            )}
            <DailyLogForm
              key={selectedDate}
              date={selectedDate}
              initialData={dailyLog}
              syncState={dailySyncState}
              onSave={onSaveDailyLog}
              isSaving={isSaving}
            />
          </>
        )}
      </div>
      {nutritionOpened && (
        <div
          className="grid gap-4"
          hidden={tab !== 'Nutrition'}
          style={{ display: tab === 'Nutrition' ? 'grid' : 'none' }}
        >
          {block && phase(block, today) === 'bulk' && (
            <p>Lean bulk · Cut begins {formatDisplayDate(defaultStart)}</p>
          )}
          {checkingBlock ? (
            <p>Waiting for current goal. Reconnect to review.</p>
          ) : block && phase(block, today) !== 'bulk' ? (
            <CutPanel
              block={block}
              date={selectedDate}
              today={today}
              log={dailyLog}
              onAsk={onAskCoach}
            />
          ) : (
            <NutritionPreview
              onSelectDate={(date) => {
                setTab('Daily');
                onSelectDate(date);
                window.scrollTo(0, 0);
              }}
              onAskCoach={onAskCoach}
            />
          )}
          <HistoricalReview
            today={today}
            onSelectDate={(d) => {
              setTab('Daily');
              onSelectDate(d);
            }}
          />
        </div>
      )}
      {tab === 'Trends' && (
        <>
          <div className="switcher">
            {[30, 90, 0].map((n) => (
              <button key={n} aria-pressed={range === n} onClick={() => setRange(n)}>
                {n ? n + 'd' : 'All'}
              </button>
            ))}
          </div>
          {logged.length > 1 && (
            <p className="text-sm text-muted">
              First to latest · {(logged.at(-1)!.weightKg! - logged[0]!.weightKg!).toFixed(2)} kg
            </p>
          )}
          <WeightChart points={points} />
          {weeklyRows.length > 0 && (
            <details>
              <summary className="min-h-11">Weekly logged averages</summary>
              <WeeklyStatsTable rows={weeklyRows} />
            </details>
          )}

          {/* Body Measurements */}
          {dateControls}
          {measurementsLoading ? (
            <p>Loading measurements…</p>
          ) : measurementsError && !measurementSaveFailed ? (
            <p>Measurements unavailable. Reconnect to refresh.</p>
          ) : (
            <MeasurementsSection
              key={selectedDate}
              date={selectedDate}
              currentMeasurement={currentMeasurement}
              history={measurementHistory}
              onSave={(data) => onSaveMeasurement?.(data)}
              isSaving={isSavingMeasurement}
              saveFailed={measurementSaveFailed}
            />
          )}
        </>
      )}
    </div>
  );
};
