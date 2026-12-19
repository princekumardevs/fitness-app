import { loadLabel, bodyweight } from '@fitness-app/shared';
import React, { useState } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import type { ExerciseDetailResult } from '@fitness-app/shared';
import { Card, CardSkeleton } from './ui/index.ts';

interface ExerciseDetailViewProps {
  detail: ExerciseDetailResult | null;
  isLoading?: boolean;
  onAskCoach?: (question: string) => void;
}

export const ExerciseDetailView: React.FC<ExerciseDetailViewProps> = ({
  detail,
  isLoading = false,
  onAskCoach,
}) => {
  const [showFormulas, setShowFormulas] = useState(false);

  if (isLoading) {
    return (
      <div className="flex flex-col gap-4">
        <CardSkeleton className="h-28" />
        <CardSkeleton className="h-44" />
        <CardSkeleton className="h-48" />
      </div>
    );
  }

  if (!detail || (!detail.bestSet && detail.volumeTrend.length === 0)) {
    return (
      <Card className="p-6 flex flex-col items-center justify-center text-center gap-2 border-border">
        <span className="text-3xl" aria-hidden="true">
          🏋️
        </span>
        <h4 className="text-sm font-semibold text-primary">No session data for this exercise</h4>
        <p className="text-xs text-muted max-w-sm">
          Log sets for this exercise during your workouts to see best sets, volume trends, fatigue
          profiles, and stall detection.
        </p>
      </Card>
    );
  }

  const { bestSet, volumeTrend, repsAtLoad, pullUp1RM, stallInfo, fatigueProfile, restAdherence } =
    detail;

  const unit =
    detail.loadUnit || detail.exerciseSlug === 'weighted-pull-up'
      ? loadLabel(detail.exerciseSlug, detail.loadUnit ?? 'total')
      : 'kg';
  const bw = bodyweight(detail.exerciseSlug);
  const latestFatigue = fatigueProfile[fatigueProfile.length - 1];

  return (
    <div className="flex flex-col gap-5">
      {/* Header with formula toggle */}
      <div className="flex items-center justify-between px-1">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted font-mono">
          Deep Exercise Analytics
        </h3>
        <div className="flex items-center gap-2">
          {onAskCoach && (
            <button
              type="button"
              onClick={() => onAskCoach(`Review my last ${detail.exerciseSlug}`)}
              className="flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold bg-surface-raised hover:bg-surface border border-border text-primary transition-colors active:scale-95"
              aria-label="Ask coach about exercise"
            >
              <span aria-hidden="true">🤖</span>
              <span>Ask coach</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowFormulas((v) => !v)}
            className="text-xs font-mono font-medium text-muted hover:text-primary transition-colors min-h-[44px] px-2 flex items-center gap-1"
          >
            <span>{showFormulas ? '✕ Hide formulas' : 'ℹ️ Show formulas'}</span>
          </button>
        </div>
      </div>

      {/* ── 1. Best Set Card ── */}
      {bestSet && (
        <Card variant="default" className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-muted font-mono">
              All-Time Best Set 🏆
            </span>
            <span className="text-xs text-muted font-mono tabular-nums">{bestSet.date}</span>
          </div>

          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-light tabular-nums text-primary font-mono">
              {!bw && bestSet.load !== null
                ? `${bestSet.load}${unit} × ${bestSet.reps}`
                : `${bestSet.reps} reps`}
            </span>
            {bestSet.rir !== undefined && (
              <span className="text-xs text-muted font-mono">@ RIR {bestSet.rir}</span>
            )}
          </div>

          {bestSet.estimated1RM !== undefined && (
            <div className="flex items-center gap-2 text-xs text-muted font-mono">
              <span>Est. 1RM:</span>
              <span className="font-bold text-primary tabular-nums">
                ~{bestSet.estimated1RM} kg
              </span>
            </div>
          )}

          {showFormulas && (
            <div className="p-2.5 rounded-md bg-surface-raised border border-border text-xs font-mono text-muted">
              <span className="text-primary font-medium">Epley Formula:</span> 1RM = load × (1 +
              reps ÷ 30). Predicts your maximum single rep strength from submaximal reps.
            </div>
          )}
        </Card>
      )}

      {/* ── 2. Weighted Pull-Up 1RM Card (only for pull-up) ── */}
      {detail.exerciseSlug === 'weighted-pull-up' &&
        (!pullUp1RM || pullUp1RM.weightDate !== pullUp1RM.sessionDate) && (
          <p>
            — Log bodyweight on the workout date and a set of 1–10 reps for a total and added
            estimate.
          </p>
        )}
      {!bw && pullUp1RM && pullUp1RM.weightDate === pullUp1RM.sessionDate && (
        <Card variant="default" className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-muted font-mono">
              Weighted Pull-Up 1RM
            </span>
            <span className="text-xs font-mono text-muted tabular-nums">
              BW {pullUp1RM.bodyweightKg} kg · {pullUp1RM.weightDate ?? 'date unknown'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col p-2.5 rounded-md bg-surface-raised border border-border">
              <span className="text-[10px] font-semibold text-muted uppercase font-mono">
                Total 1RM
              </span>
              <span className="text-2xl font-light text-primary tabular-nums font-mono">
                {pullUp1RM.total1RM}
                <span className="text-xs font-normal text-muted ml-1">kg</span>
              </span>
            </div>
            <div className="flex flex-col p-2.5 rounded-md bg-surface-raised border border-border">
              <span className="text-[10px] font-semibold text-muted uppercase font-mono">
                Added 1RM
              </span>
              <span className="text-2xl font-light text-primary tabular-nums font-mono">
                +{pullUp1RM.added1RM}
                <span className="text-xs font-normal text-muted ml-1">kg</span>
              </span>
            </div>
          </div>

          <p className="text-xs text-muted leading-relaxed font-mono">
            Effective load: {pullUp1RM.effectiveLoad} kg ({pullUp1RM.bodyweightKg}kg BW +{' '}
            {pullUp1RM.addedLoad}kg added) × {pullUp1RM.reps} reps.
          </p>

          {showFormulas && (
            <div className="p-2.5 rounded-md bg-surface-raised border border-border text-xs font-mono text-muted">
              <span className="text-primary font-medium">Formula:</span> Effective load = BW + added
              load; Total 1RM = effectiveLoad × (1 + reps ÷ 30); Added 1RM = Total 1RM − BW.
            </div>
          )}
        </Card>
      )}

      {/* ── 3. Stall Detector & Suggestions ── */}
      {stallInfo.sessionsChecked >= 3 && (
        <>
          {' '}
          <Card className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-base" aria-hidden="true">
                  {stallInfo.isStalled ? '⚠️' : '⚡'}
                </span>
                <h4 className="text-xs font-semibold uppercase tracking-wider font-mono text-primary">
                  Stall Detector
                </h4>
              </div>

              <span className="text-[10px] font-mono font-medium px-2 py-0.5 rounded-full border border-border bg-surface-raised text-muted">
                {stallInfo.isStalled ? 'Stall Detected' : 'Active Progression'}
              </span>
            </div>

            <p className="text-xs text-muted leading-relaxed">{stallInfo.reason}</p>

            {stallInfo.suggestions.length > 0 && (
              <div className="flex flex-col gap-1.5 pt-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-muted font-mono">
                  Actionable Suggestions:
                </span>
                <ul className="list-disc list-inside flex flex-col gap-1 text-xs text-primary font-mono">
                  {stallInfo.suggestions.map((s, idx) => (
                    <li key={idx} className="leading-relaxed">
                      {s}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {showFormulas && (
              <div className="p-2.5 rounded-md bg-surface-raised border border-border text-xs font-mono text-muted">
                <span className="text-primary font-medium">Rule:</span> Checks top set and volume
                over 3 consecutive sessions. If load and reps fail to beat baseline, specific
                protocol suggestions are triggered.
              </div>
            )}
          </Card>
        </>
      )}

      {/* ── 4. Fatigue Profile & Rest Adherence ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* Fatigue Profile */}
        <Card className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-muted font-mono">
              Fatigue Profile
            </span>
            {latestFatigue && (
              <span className="text-[10px] font-mono font-medium px-2 py-0.5 rounded-full border border-border bg-surface-raised text-muted">
                {latestFatigue.rating === 'resilient'
                  ? 'Resilient'
                  : latestFatigue.rating === 'moderate'
                    ? 'Moderate Drop'
                    : 'High Fatigue'}
              </span>
            )}
          </div>

          {latestFatigue ? (
            <div className="flex flex-col gap-1">
              <div className="flex items-baseline gap-1.5">
                <span className="text-2xl font-light tabular-nums text-primary font-mono">
                  {latestFatigue.dropPercentage}%
                </span>
                <span className="text-xs text-muted font-mono">rep drop (Set 1 → Last)</span>
              </div>
              <p className="text-xs text-muted font-mono">
                {latestFatigue.firstSetReps} reps → {latestFatigue.lastSetReps} reps (
                {latestFatigue.repDrop} reps lost).
              </p>
            </div>
          ) : (
            <p className="text-xs text-muted">
              Need ≥2 working sets in a session to calculate drop.
            </p>
          )}

          {showFormulas && (
            <div className="mt-1 p-2 rounded-md bg-surface-raised border border-border text-xs font-mono text-muted">
              Drop % = ((First Set Reps − Last Set Reps) ÷ First Set Reps) × 100%. ≤15% is
              resilient.
            </div>
          )}
        </Card>

        {/* Rest Adherence */}
        <Card className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-muted font-mono">
              Rest Adherence
            </span>
            <span className="text-[10px] font-mono font-medium px-2 py-0.5 rounded-full border border-border bg-surface-raised text-muted">
              {restAdherence.status === 'on_target'
                ? 'On Target'
                : restAdherence.status === 'rushing'
                  ? 'Rushing'
                  : restAdherence.status === 'resting_too_long'
                    ? 'Resting Long'
                    : 'No Data'}
            </span>
          </div>

          <div className="flex flex-col gap-1">
            <div className="flex items-baseline gap-1.5">
              <span className="text-2xl font-light tabular-nums text-primary font-mono">
                {restAdherence.averageActualRestSec !== null
                  ? `${restAdherence.averageActualRestSec}s`
                  : '—'}
              </span>
              <span className="text-xs text-muted font-mono">
                avg logged interval / {restAdherence.prescribedRestSec}s target. Missing intervals
                are excluded.
              </span>
            </div>
            {restAdherence.adherencePercentage !== null && (
              <p className="text-xs text-muted font-mono">
                Adherence score: {restAdherence.adherencePercentage}%
              </p>
            )}
          </div>

          {showFormulas && (
            <div className="mt-1 p-2 rounded-md bg-surface-raised border border-border text-xs font-mono text-muted">
              Adherence = max(0, 100 − (|actual − target| ÷ target × 100)).
            </div>
          )}
        </Card>
      </div>

      {/* ── 5. Volume Trend Chart ── */}
      {volumeTrend.length > 0 && (
        <Card className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-muted font-mono">
              {bw ? 'Total reps per session' : 'Volume Trend (Load × Reps)'}
            </h4>
            <span className="text-xs text-muted font-mono tabular-nums">
              {volumeTrend.length} sessions
            </span>
          </div>

          <div className="w-full h-44">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={volumeTrend.map((v) => ({
                  date: v.date.slice(5),
                  volume: bw ? v.totalReps : v.totalVolume,
                  reps: v.totalReps,
                  sets: v.totalSets,
                }))}
                margin={{ top: 4, right: 8, left: -24, bottom: 0 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="var(--color-border)"
                  vertical={false}
                />
                <XAxis
                  dataKey="date"
                  stroke="var(--color-border)"
                  fontSize={10}
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: 'var(--color-muted)', fontFamily: 'var(--font-mono)' }}
                />
                <YAxis
                  stroke="var(--color-border)"
                  fontSize={10}
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: 'var(--color-muted)', fontFamily: 'var(--font-mono)' }}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--color-surface-raised)',
                    borderColor: 'var(--color-border)',
                    borderRadius: '6px',
                    fontSize: '11px',
                    color: 'var(--color-text)',
                    fontFamily: 'var(--font-mono)',
                  }}
                  formatter={(val) => [bw ? val + ' reps' : `${val} kg·reps`, 'Volume']}
                />
                <Line
                  type="monotone"
                  dataKey="volume"
                  stroke="var(--color-primary)"
                  strokeWidth={2}
                  dot={{ r: 3, fill: 'var(--color-primary)', strokeWidth: 0 }}
                  activeDot={{ r: 5, fill: 'var(--color-primary)' }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>

          {showFormulas && (
            <div className="p-2.5 rounded-md bg-surface-raised border border-border text-xs font-mono text-muted">
              <span className="text-primary font-medium">Volume Formula:</span>{' '}
              {bw ? 'Sum of reps' : 'Sum of (load × reps)'}
              for all working sets in the session.
            </div>
          )}
        </Card>
      )}

      {/* ── 6. Reps at Each Load Over Time ── */}
      {repsAtLoad.length > 0 && (
        <div className="flex flex-col gap-2.5">
          <h4 className="text-[10px] font-semibold uppercase tracking-wider text-muted px-1 font-mono">
            Reps at Each Load Over Time
          </h4>
          <div className="flex flex-col gap-2">
            {repsAtLoad.map((group) => (
              <div
                key={group.load}
                className="flex flex-col gap-2 p-3.5 rounded-md bg-surface-raised border border-border"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-primary font-mono">
                    {group.load > 0 ? `${group.load} ${unit}` : 'Bodyweight'}
                  </span>
                  <span className="text-xs text-muted font-mono">
                    {group.history.length} session{group.history.length !== 1 ? 's' : ''}
                  </span>
                </div>

                <div className="flex flex-wrap gap-2">
                  {group.history.map((h) => (
                    <div
                      key={h.sessionId}
                      className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-surface border border-border text-xs font-mono"
                    >
                      <span className="text-muted text-xs">{h.date.slice(5)}:</span>
                      <span className="font-bold text-primary">[{h.reps.join(', ')}]</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
