import React from 'react';
import type { IDailyLog, WeightTrendPoint, IMeasurement } from '@fitness-app/shared';
import { formatDisplayDate } from '@fitness-app/shared';
import { WeightStatsCard } from './WeightStatsCard.tsx';
import { WeightChart } from './WeightChart.tsx';
import { DailyLogForm } from './DailyLogForm.tsx';
import { MeasurementsSection } from './MeasurementsSection.tsx';
import { ExportSection } from './ExportSection.tsx';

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
}) => {
  return (
    <div className="flex flex-col gap-6 w-full max-w-xl mx-auto pb-24 animate-in fade-in duration-150">
      {/* Page header */}
      <header className="flex flex-col gap-1">
        <span className="text-xs font-black tracking-widest text-amber-400/90 uppercase font-mono">
          Weight &amp; Habits
        </span>
        <h1 className="text-2xl md:text-3xl font-black text-slate-100 tracking-tight">
          Daily Log
        </h1>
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
          <span className="text-sm font-bold text-slate-300 tabular-nums font-mono">{selectedDate}</span>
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

      {/* Weight Trend Chart */}
      <WeightChart points={weightPoints} />

      {/* Daily Metrics Form */}
      <DailyLogForm
        date={selectedDate}
        initialData={dailyLog}
        onSave={onSaveDailyLog}
        isSaving={isSaving}
      />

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
