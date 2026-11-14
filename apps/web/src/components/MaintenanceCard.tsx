import React, { useState } from 'react';
import type { MaintenanceEstimate } from '@fitness-app/shared';
import { Card } from './ui/index.ts';

interface MaintenanceCardProps {
  maintenance: MaintenanceEstimate | null;
  weeksAvailable: number;
}

/**
 * MaintenanceCard
 *
 * Shows the adaptive maintenance-calorie estimate once ≥3 qualifying weeks of
 * data exist. The formula is shown inline so the number is never a black box.
 *
 * Formula (shown to user):
 *   maintenance = avgCalories − (weeklyRate × 7700 ÷ 7)
 *
 * The card is hidden entirely when fewer than 3 qualifying weeks are available.
 * A progress indicator is shown when 1–2 weeks are logged.
 */
export const MaintenanceCard: React.FC<MaintenanceCardProps> = ({
  maintenance,
  weeksAvailable,
}) => {
  const [showFormula, setShowFormula] = useState(false);

  // Not enough data yet — show a progress indicator
  if (!maintenance) {
    if (weeksAvailable === 0) return null;
    return (
      <Card className="flex flex-col gap-2.5">
        <div className="flex items-center gap-2">
          <span className="text-base" aria-hidden="true">
            🔬
          </span>
          <span className="text-xs font-semibold text-muted uppercase tracking-wider font-mono">
            Maintenance Estimate
          </span>
        </div>
        <div className="flex items-center gap-2.5">
          <div className="flex gap-1.5">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className={`w-6 h-1.5 rounded-full ${
                  n <= weeksAvailable ? 'bg-primary' : 'bg-surface-raised border border-border'
                }`}
              />
            ))}
          </div>
          <span className="text-xs text-muted font-mono">
            {3 - weeksAvailable} more qualifying week{3 - weeksAvailable !== 1 ? 's' : ''} needed
          </span>
        </div>
        <p className="text-xs text-muted leading-relaxed">
          Needs ≥3 weeks with calories logged ≥4 days/week. Keep logging and it&apos;ll appear
          automatically.
        </p>
      </Card>
    );
  }

  const { maintenanceKcal, avgCaloriesKcal, weeklyRateKg, weeksUsed } = maintenance;
  const surplusPerDay = Math.round((weeklyRateKg * 7700) / 7);
  const isGaining = weeklyRateKg > 0.01;
  const isLosing = weeklyRateKg < -0.01;

  return (
    <Card className="flex flex-col gap-3.5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-base" aria-hidden="true">
            🔬
          </span>
          <h4 className="text-xs font-semibold text-muted uppercase tracking-wider font-mono">
            Adaptive Maintenance
          </h4>
        </div>
        <button
          type="button"
          onClick={() => setShowFormula((v) => !v)}
          className="text-xs font-mono text-muted hover:text-primary transition-colors min-h-[44px] px-2 flex items-center"
          aria-expanded={showFormula}
        >
          {showFormula ? 'Hide formula' : 'How?'}
        </button>
      </div>

      {/* Main KPI */}
      <div className="flex items-baseline gap-2">
        <span className="text-3xl font-light tabular-nums text-primary font-mono">
          {maintenanceKcal.toLocaleString()}
        </span>
        <span className="text-xs text-muted font-mono">kcal / day</span>
      </div>

      {/* Context sub-line */}
      <p className="text-xs text-muted leading-relaxed">
        Based on {weeksUsed} weeks of data.{' '}
        {isGaining && (
          <>
            You&apos;re gaining ~{weeklyRateKg.toFixed(2)} kg/wk (+{surplusPerDay} kcal/day
            surplus). To slow down, reduce intake by{' '}
            <span className="text-primary font-medium font-mono">~150 kcal/day</span>.
          </>
        )}
        {isLosing && (
          <>
            You&apos;re losing ~{Math.abs(weeklyRateKg).toFixed(2)} kg/wk ({surplusPerDay} kcal/day
            deficit). To slow down, add ~
            <span className="text-primary font-medium font-mono">150 kcal/day</span>.
          </>
        )}
        {!isGaining && !isLosing && (
          <>Weight is stable — your intake is very close to maintenance.</>
        )}
      </p>

      {/* Formula disclosure */}
      {showFormula && (
        <div className="p-3 rounded-md bg-surface-raised border border-border flex flex-col gap-2 text-xs font-mono text-muted">
          <div className="text-[10px] font-semibold text-muted uppercase tracking-wider mb-1">
            Formula
          </div>
          <div className="leading-relaxed">
            <span className="text-primary font-medium">maintenance</span>
            {' = avgCalories − (weeklyRate × 7700 ÷ 7)'}
          </div>
          <div className="text-muted mt-1 leading-relaxed">
            = {avgCaloriesKcal.toLocaleString()} kcal/day avg intake
            {' − ('}
            {weeklyRateKg.toFixed(3)} kg/wk × 7700 ÷ 7{')'}
          </div>
          <div className="text-muted leading-relaxed">
            = {avgCaloriesKcal.toLocaleString()} − {surplusPerDay}
            {' = '}
            <span className="text-primary font-bold">
              {maintenanceKcal.toLocaleString()} kcal/day
            </span>
          </div>
          <div className="text-muted mt-1 text-[10px] leading-relaxed">
            7700 kcal ≈ energy stored in 1 kg of body mass (mixed tissue).
          </div>
        </div>
      )}
    </Card>
  );
};
