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
}

export const ExerciseDetailView: React.FC<ExerciseDetailViewProps> = ({
  detail,
  isLoading = false,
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
      <Card className="p-6 flex flex-col items-center justify-center text-center gap-2 border-slate-800">
        <span className="text-3xl">🏋️</span>
        <h4 className="text-sm font-bold text-slate-300">No session data for this exercise</h4>
        <p className="text-xs text-slate-500 max-w-sm">
          Log sets for this exercise during your workouts to see best sets, volume trends, fatigue
          profiles, and stall detection.
        </p>
      </Card>
    );
  }

  const { bestSet, volumeTrend, repsAtLoad, pullUp1RM, stallInfo, fatigueProfile, restAdherence } =
    detail;

  const latestFatigue = fatigueProfile[fatigueProfile.length - 1];

  return (
    <div className="flex flex-col gap-5 animate-in fade-in duration-150">
      {/* Header with formula toggle */}
      <div className="flex items-center justify-between px-1">
        <h3 className="text-xs font-black uppercase tracking-widest text-slate-400 font-mono">
          Deep Exercise Analytics
        </h3>
        <button
          type="button"
          onClick={() => setShowFormulas((v) => !v)}
          className="text-[11px] font-bold text-amber-400 hover:text-amber-300 transition-colors min-h-[36px] px-2 flex items-center gap-1"
        >
          <span>{showFormulas ? '✕ Hide formulas' : 'ℹ️ Show formulas'}</span>
        </button>
      </div>

      {/* ── 1. Best Set Card ── */}
      {bestSet && (
        <Card variant="gold" className="p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-widest text-amber-400/80 font-mono">
              All-Time Best Set 🏆
            </span>
            <span className="text-xs text-slate-400 font-mono tabular-nums">{bestSet.date}</span>
          </div>

          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-black tabular-nums text-amber-300">
              {bestSet.load !== null
                ? `${bestSet.load}kg × ${bestSet.reps}`
                : `${bestSet.reps} reps`}
            </span>
            {bestSet.rir !== undefined && (
              <span className="text-xs font-bold text-slate-400 font-mono">
                @ RIR {bestSet.rir}
              </span>
            )}
          </div>

          {bestSet.estimated1RM !== undefined && (
            <div className="flex items-center gap-2 text-xs text-amber-200/90 font-mono">
              <span>Est. 1RM:</span>
              <span className="font-bold text-amber-300 tabular-nums">
                ~{bestSet.estimated1RM} kg
              </span>
            </div>
          )}

          {showFormulas && (
            <div className="p-2.5 rounded-xl bg-slate-950/70 border border-amber-500/20 text-[10px] font-mono text-slate-400">
              <span className="text-amber-300 font-bold">Epley Formula:</span> 1RM = load × (1 +
              reps ÷ 30). Predicts your maximum single rep strength from submaximal reps.
            </div>
          )}
        </Card>
      )}

      {/* ── 2. Weighted Pull-Up 1RM Card (only for pull-up) ── */}
      {pullUp1RM && (
        <Card variant="success" className="p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-widest text-emerald-400/80 font-mono">
              Weighted Pull-Up 1RM
            </span>
            <span className="text-[11px] font-bold text-slate-400 font-mono tabular-nums">
              BW {pullUp1RM.bodyweightKg} kg
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col p-2.5 rounded-xl bg-slate-950/60 border border-emerald-500/20">
              <span className="text-[10px] font-bold text-slate-400 uppercase font-mono">
                Total 1RM
              </span>
              <span className="text-2xl font-black text-emerald-300 tabular-nums font-mono">
                {pullUp1RM.total1RM}
                <span className="text-xs font-normal text-slate-400 ml-1">kg</span>
              </span>
            </div>
            <div className="flex flex-col p-2.5 rounded-xl bg-slate-950/60 border border-emerald-500/20">
              <span className="text-[10px] font-bold text-slate-400 uppercase font-mono">
                Added 1RM
              </span>
              <span className="text-2xl font-black text-emerald-400 tabular-nums font-mono">
                +{pullUp1RM.added1RM}
                <span className="text-xs font-normal text-slate-400 ml-1">kg</span>
              </span>
            </div>
          </div>

          <p className="text-xs text-emerald-200/80 leading-relaxed">
            Effective load: {pullUp1RM.effectiveLoad} kg ({pullUp1RM.bodyweightKg}kg BW +{' '}
            {pullUp1RM.addedLoad}kg added) × {pullUp1RM.reps} reps.
          </p>

          {showFormulas && (
            <div className="p-2.5 rounded-xl bg-slate-950/70 border border-emerald-500/20 text-[10px] font-mono text-slate-400">
              <span className="text-emerald-300 font-bold">Formula:</span> Effective load = BW +
              added load; Total 1RM = effectiveLoad × (1 + reps ÷ 30); Added 1RM = Total 1RM − BW.
            </div>
          )}
        </Card>
      )}

      {/* ── 3. Stall Detector & Suggestions ── */}
      <Card
        className={`p-5 flex flex-col gap-3 ${
          stallInfo.isStalled ? 'bg-amber-950/30 border-amber-500/30' : 'border-slate-800'
        }`}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-base" aria-hidden="true">
              {stallInfo.isStalled ? '⚠️' : '⚡'}
            </span>
            <h4 className="text-xs font-black uppercase tracking-widest font-mono text-slate-200">
              Stall Detector
            </h4>
          </div>

          <span
            className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
              stallInfo.isStalled
                ? 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
            }`}
          >
            {stallInfo.isStalled ? 'Stall Detected' : 'Active Progression'}
          </span>
        </div>

        <p className="text-xs text-slate-300 leading-relaxed">{stallInfo.reason}</p>

        {stallInfo.suggestions.length > 0 && (
          <div className="flex flex-col gap-1.5 pt-1">
            <span className="text-[10px] font-black uppercase tracking-widest text-amber-400 font-mono">
              Actionable Suggestions:
            </span>
            <ul className="list-disc list-inside flex flex-col gap-1 text-xs text-slate-300">
              {stallInfo.suggestions.map((s, idx) => (
                <li key={idx} className="leading-relaxed">
                  {s}
                </li>
              ))}
            </ul>
          </div>
        )}

        {showFormulas && (
          <div className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800 text-[10px] font-mono text-slate-400">
            <span className="text-slate-300 font-bold">Rule:</span> Checks top set and volume over 3
            consecutive sessions. If load and reps fail to beat baseline, specific protocol
            suggestions are triggered.
          </div>
        )}
      </Card>

      {/* ── 4. Fatigue Profile & Rest Adherence ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* Fatigue Profile */}
        <Card className="p-4 flex flex-col gap-2.5 border-slate-800">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 font-mono">
              Fatigue Profile
            </span>
            {latestFatigue && (
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                  latestFatigue.rating === 'resilient'
                    ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                    : latestFatigue.rating === 'moderate'
                      ? 'bg-slate-800 border-slate-700 text-slate-300'
                      : 'bg-rose-500/15 border-rose-500/30 text-rose-300'
                }`}
              >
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
                <span className="text-2xl font-black tabular-nums text-slate-100 font-mono">
                  {latestFatigue.dropPercentage}%
                </span>
                <span className="text-xs text-slate-500">rep drop (Set 1 → Last)</span>
              </div>
              <p className="text-[11px] text-slate-400">
                {latestFatigue.firstSetReps} reps → {latestFatigue.lastSetReps} reps (
                {latestFatigue.repDrop} reps lost).
              </p>
            </div>
          ) : (
            <p className="text-xs text-slate-500">
              Need ≥2 working sets in a session to calculate drop.
            </p>
          )}

          {showFormulas && (
            <div className="mt-1 p-2 rounded-lg bg-slate-950/70 border border-slate-800 text-[10px] font-mono text-slate-400">
              Drop % = ((First Set Reps − Last Set Reps) ÷ First Set Reps) × 100%. ≤15% is
              resilient.
            </div>
          )}
        </Card>

        {/* Rest Adherence */}
        <Card className="p-4 flex flex-col gap-2.5 border-slate-800">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 font-mono">
              Rest Adherence
            </span>
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                restAdherence.status === 'on_target'
                  ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                  : restAdherence.status === 'rushing'
                    ? 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                    : restAdherence.status === 'resting_too_long'
                      ? 'bg-rose-500/15 border-rose-500/30 text-rose-300'
                      : 'bg-slate-800 border-slate-700 text-slate-400'
              }`}
            >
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
              <span className="text-2xl font-black tabular-nums text-slate-100 font-mono">
                {restAdherence.averageActualRestSec !== null
                  ? `${restAdherence.averageActualRestSec}s`
                  : '—'}
              </span>
              <span className="text-xs text-slate-500">
                avg actual / {restAdherence.prescribedRestSec}s target
              </span>
            </div>
            {restAdherence.adherencePercentage !== null && (
              <p className="text-[11px] text-slate-400">
                Adherence score: {restAdherence.adherencePercentage}%
              </p>
            )}
          </div>

          {showFormulas && (
            <div className="mt-1 p-2 rounded-lg bg-slate-950/70 border border-slate-800 text-[10px] font-mono text-slate-400">
              Adherence = max(0, 100 − (|actual − target| ÷ target × 100)).
            </div>
          )}
        </Card>
      </div>

      {/* ── 5. Volume Trend Chart ── */}
      {volumeTrend.length > 0 && (
        <Card className="p-5 flex flex-col gap-3 border-slate-800">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-black uppercase tracking-widest text-slate-300 font-mono">
              Volume Trend (Load × Reps)
            </h4>
            <span className="text-[11px] text-slate-500 font-mono tabular-nums">
              {volumeTrend.length} sessions
            </span>
          </div>

          <div className="w-full h-44">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={volumeTrend.map((v) => ({
                  date: v.date.slice(5),
                  volume: v.totalVolume,
                  reps: v.totalReps,
                  sets: v.totalSets,
                }))}
                margin={{ top: 4, right: 8, left: -24, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                <XAxis
                  dataKey="date"
                  stroke="#475569"
                  fontSize={10}
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: '#64748b' }}
                />
                <YAxis
                  stroke="#475569"
                  fontSize={10}
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: '#64748b' }}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: '0.75rem',
                    fontSize: '11px',
                    color: '#f8fafc',
                  }}
                  formatter={(val) => [`${val} kg·reps`, 'Volume']}
                />
                <Line
                  type="monotone"
                  dataKey="volume"
                  stroke="#38bdf8"
                  strokeWidth={2.5}
                  dot={{ r: 3, fill: '#38bdf8', strokeWidth: 0 }}
                  activeDot={{ r: 5 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>

          {showFormulas && (
            <div className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800 text-[10px] font-mono text-slate-400">
              <span className="text-slate-300 font-bold">Volume Formula:</span> Sum of (load × reps)
              for all working sets in the session.
            </div>
          )}
        </Card>
      )}

      {/* ── 6. Reps at Each Load Over Time ── */}
      {repsAtLoad.length > 0 && (
        <div className="flex flex-col gap-2.5">
          <h4 className="text-[10px] font-black uppercase tracking-widest text-slate-500 px-1 font-mono">
            Reps at Each Load Over Time
          </h4>
          <div className="flex flex-col gap-2">
            {repsAtLoad.map((group) => (
              <div
                key={group.load}
                className="flex flex-col gap-2 p-3.5 rounded-xl bg-slate-900/60 border border-slate-800"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-amber-400 font-mono">
                    {group.load > 0 ? `${group.load} kg` : 'Bodyweight'}
                  </span>
                  <span className="text-[10px] text-slate-500 font-mono">
                    {group.history.length} session{group.history.length !== 1 ? 's' : ''}
                  </span>
                </div>

                <div className="flex flex-wrap gap-2">
                  {group.history.map((h) => (
                    <div
                      key={h.sessionId}
                      className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-950/60 border border-slate-800/80 text-xs font-mono"
                    >
                      <span className="text-slate-500 text-[10px]">{h.date.slice(5)}:</span>
                      <span className="font-bold text-slate-200">[{h.reps.join(', ')}]</span>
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
