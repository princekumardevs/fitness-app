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
import { WeeklyReviewCard } from './WeeklyReviewCard.tsx';

interface DailyViewProps {
  selectedDate: string;
  onSelectDate: (date: string) => void;
  dailyLog?: IDailyLog | null;
  onSaveDailyLog: (data: Partial<IDailyLog>) => void;
  isSaving?: boolean;
  weightPoints: WeightTrendPoint[];
  latestWeightInfo: WeightTrendPoint | null;
  currentMeasurement?: IMeasurement | null;
  measurementHistory?: IMeasurement[];
  onSaveMeasurement?: (data: Partial<IMeasurement>) => void;
  isSavingMeasurement?: boolean;
  // ── Batch A additions ──────────────────────────────────────────────────────
  /** Trend band points (MA ± 0.125 kg corridor). */
  trendBand?: TrendBandPoint[];
  /** 4-week projection from the last moving average. */
  projection4?: ProjectionPoint[] | null;
  /** Weekly summary table rows. */
  weeklyRows?: WeeklyRow[];
  /** Adaptive maintenance estimate (requires ≥3 qualifying weeks). */
  maintenance?: MaintenanceEstimate | null;
  // ── Batch D additions ──────────────────────────────────────────────────────
  weeklyReview?: { metrics: WeeklyReviewMetrics; summary: string; aiGenerated: boolean } | null;
  isReviewLoading?: boolean;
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
        <span className="text-xs font-black tracking-widest text-amber-400/90 uppercase font-mono">
          Weight &amp; Habits
        </span>
        <h1 className="text-2xl md:text-3xl font-black text-slate-100 tracking-tight">Daily Log</h1>
      </header>

      {/* Date Navigator */}
      <div className="flex items-center justify-between bg-slate-900/90 border border-slate-800 rounded-2xl p-2 shadow-inner">
        <button
          type="button"
          aria-label="Previous Day"
          onClick={() => onSelectDate(shiftDateString(selectedDate, -1))}
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-slate-800/70 active:scale-95 transition text-lg font-bold"
        >
          ←
        </button>

        <div className="flex flex-col items-center">
          <span className="text-[11px] font-black text-amber-400/80 uppercase tracking-widest font-mono">
            {formatDisplayDate(selectedDate)}
          </span>
          <span className="text-sm font-bold text-slate-300 tabular-nums font-mono">
            {selectedDate}
          </span>
        </div>

        <button
          type="button"
          aria-label="Next Day"
          onClick={() => onSelectDate(shiftDateString(selectedDate, 1))}
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-slate-800/70 active:scale-95 transition text-lg font-bold"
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

      {/* Weight Trend Chart — now with trend band + 4-week projection */}
      <WeightChart
        points={weightPoints}
        trendBand={trendBand}
        projection={projection4}
        lastDate={lastDate}
      />

      {/* Daily Metrics Form */}
      <DailyLogForm
        date={selectedDate}
        initialData={dailyLog}
        onSave={onSaveDailyLog}
        isSaving={isSaving}
      />

      {/* ── Batch D: Weekly Coaching Review ───────────────────────────────── */}
      {weeklyReview && (
        <WeeklyReviewCard
          metrics={weeklyReview.metrics}
          summary={weeklyReview.summary}
          aiGenerated={weeklyReview.aiGenerated}
          isLoading={isReviewLoading}
        />
      )}

      {/* ── Batch A: Weekly Summary Table ───────────────────────────────────── */}
      {weeklyRows.length > 0 && <WeeklyStatsTable rows={weeklyRows} />}

      {/* ── Batch A: Adaptive Maintenance Card ──────────────────────────────── */}
      <MaintenanceCard maintenance={maintenance} weeksAvailable={qualifyingWeeks} />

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
