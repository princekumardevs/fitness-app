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
    <div className="flex flex-col gap-6 w-full max-w-md mx-auto pb-16">
      {/* Date Header with Stepper */}
      <header className="flex items-center justify-between bg-slate-800/80 border border-slate-700/60 p-2 rounded-2xl">
        <button
          type="button"
          aria-label="Previous Day"
          onClick={() => onSelectDate(shiftDateString(selectedDate, -1))}
          className="min-h-[44px] min-w-[44px] p-2 text-slate-300 hover:text-white bg-slate-900/60 hover:bg-slate-900 rounded-xl flex items-center justify-center font-bold text-base transition"
        >
          ←
        </button>

        <div className="flex flex-col items-center">
          <span className="text-[11px] font-bold text-indigo-400 uppercase tracking-wider">
            {formatDisplayDate(selectedDate)}
          </span>
          <span className="text-sm font-black text-slate-100">{selectedDate}</span>
        </div>

        <button
          type="button"
          aria-label="Next Day"
          onClick={() => onSelectDate(shiftDateString(selectedDate, 1))}
          className="min-h-[44px] min-w-[44px] p-2 text-slate-300 hover:text-white bg-slate-900/60 hover:bg-slate-900 rounded-xl flex items-center justify-center font-bold text-base transition"
        >
          →
        </button>
      </header>

      {/* KPI Stats Card */}
      <WeightStatsCard
        latestWeight={latestWeightInfo?.weightKg}
        movingAverage={latestWeightInfo?.movingAverage}
        weeklyRate={latestWeightInfo?.weeklyRate}
        status={latestWeightInfo?.status}
      />

      {/* Weight & Trend Recharts Chart */}
      <WeightChart points={weightPoints} />

      {/* Daily Metrics Form */}
      <DailyLogForm
        date={selectedDate}
        initialData={dailyLog}
        onSave={onSaveDailyLog}
        isSaving={isSaving}
      />

      {/* Body Measurements Tracker */}
      <MeasurementsSection
        date={selectedDate}
        currentMeasurement={currentMeasurement}
        history={measurementHistory}
        onSave={(data) => onSaveMeasurement?.(data)}
        isSaving={isSavingMeasurement}
      />

      {/* Full Data Export Section */}
      <ExportSection />
    </div>
  );
};
