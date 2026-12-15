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
import { formatDisplayDate } from '@fitness-app/shared';
import { WeightStatsCard } from './WeightStatsCard.tsx';
import { WeightChart } from './WeightChart.tsx';
import { DailyLogForm } from './DailyLogForm.tsx';
import { MeasurementsSection } from './MeasurementsSection.tsx';
import { ExportSection } from './ExportSection.tsx';
import { WeeklyStatsTable } from './WeeklyStatsTable.tsx';
import { MaintenanceCard } from './MaintenanceCard.tsx';
import { NutritionPreview } from './NutritionPreview.tsx';
import { WeeklyReviewCard } from './WeeklyReviewCard.tsx';

interface DailyViewProps {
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
  selectedDate,
  onSelectDate,
  dailyLog,
  dailySyncState,
  onSaveDailyLog,
  isSaving,
  weightPoints,
  latestWeightInfo,
  currentMeasurement,
  measurementHistory = [],
  onSaveMeasurement,
  isSavingMeasurement,
  trendBand,
  projection4,
  weeklyRows = [],
  maintenance = null,
  weeklyReview = null,
  isReviewLoading = false,
  onAskCoach,
}) => {
  const lastDate =
    [...(trendBand ?? [])].reverse().find((p) => p.movingAverage !== null)?.date ??
    weightPoints[weightPoints.length - 1]?.date;

  // Count qualifying weeks for maintenance progress indicator
  const qualifyingWeeks = weeklyRows.filter(
    (r) => r.calAvg !== null && r.weightAvg !== null && r.daysLogged >= 4,
  ).length;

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

      {/* KPI Stats Card */}
      <WeightStatsCard
        latestWeight={latestWeightInfo?.weightKg}
        movingAverage={latestWeightInfo?.movingAverage}
        weeklyRate={latestWeightInfo?.weeklyRate}
        status={latestWeightInfo?.status}
      />

      {/* Weight Trend Chart — with trend band + 4-week projection */}
      <WeightChart
        points={weightPoints}
        trendBand={trendBand}
        projection={projection4}
        lastDate={lastDate}
        onAskCoach={onAskCoach}
      />

      {/* Daily Metrics Form */}
      <DailyLogForm
        date={selectedDate}
        initialData={dailyLog}
        syncState={dailySyncState}
        onSave={onSaveDailyLog}
        isSaving={isSaving}
      />

      {/* Weekly Coaching Review */}
      {weeklyReview && (
        <WeeklyReviewCard
          metrics={weeklyReview.metrics}
          summary={weeklyReview.summary}
          isLoading={isReviewLoading}
          onAskCoach={onAskCoach}
        />
      )}

      {/* Weekly Summary Table */}
      {weeklyRows.length > 0 && <WeeklyStatsTable rows={weeklyRows} />}

      {/* Adaptive Maintenance Card */}
      <MaintenanceCard maintenance={maintenance} weeksAvailable={qualifyingWeeks} />
      <NutritionPreview onAskCoach={onAskCoach} />

      {/* Body Measurements */}
      <MeasurementsSection
        date={selectedDate}
        currentMeasurement={currentMeasurement}
        history={measurementHistory}
        onSave={(data) => onSaveMeasurement?.(data)}
        isSaving={isSavingMeasurement}
      />

      {/* Data Export */}
      <ExportSection />
    </div>
  );
};
