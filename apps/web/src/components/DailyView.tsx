import { WeightChart } from './WeightChart.tsx';
import { HistoricalReview } from './HistoricalReview.tsx';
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
import { ExportSection } from './ExportSection.tsx';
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
  weeklyRows = [],
  onAskCoach,
}) => {
  const [showBulk, setShowBulk] = React.useState(false);
  return (
    <div className="flex flex-col gap-6 w-full max-w-xl mx-auto pb-24 animate-in fade-in duration-150">
      {/* Page header */}
      <header className="flex flex-col gap-1">
        <span
          className="font-semibold uppercase tracking-[0.08em]"
          style={{
            fontSize: 'var(--text-overline)',
            color: 'var(--color-muted)',
            fontFamily: 'var(--font-mono)',
          }}
        >
          Weight &amp; Habits
        </span>
        <h1
          className="font-bold tracking-tight"
          style={{ fontSize: 'var(--text-h1)', color: 'var(--color-text)' }}
        >
          Daily Log
        </h1>
      </header>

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
          <span
            className="font-semibold tabular-nums"
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 'var(--text-sm)',
              color: 'var(--color-text)',
            }}
          >
            {selectedDate}
          </span>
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
      {(!showBulk || (block && phase(block, today) !== 'bulk')) && weightPoints.length > 0 && (
        <WeightChart points={weightPoints} />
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
          onToggle={setShowBulk}
          onSelectDate={(date) => {
            onSelectDate(date);
            window.scrollTo(0, 0);
          }}
          onAskCoach={onAskCoach}
        />
      )}
      {weeklyRows.length > 0 && (
        <details>
          <summary className="min-h-11">Weekly logged averages</summary>
          <WeeklyStatsTable rows={weeklyRows} />
        </details>
      )}

      <HistoricalReview today={today} onSelectDate={onSelectDate} />
      {/* Body Measurements */}
      {measurementsLoading ? (
        <p>Loading measurements…</p>
      ) : measurementsError ? (
        <p>Measurements unavailable. Reconnect to refresh.</p>
      ) : (
        <MeasurementsSection
          key={selectedDate}
          date={selectedDate}
          currentMeasurement={currentMeasurement}
          history={measurementHistory}
          onSave={(data) => onSaveMeasurement?.(data)}
          isSaving={isSavingMeasurement}
        />
      )}

      {/* Data Export */}
      <ExportSection />
    </div>
  );
};
