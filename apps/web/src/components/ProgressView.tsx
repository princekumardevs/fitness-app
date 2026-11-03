import React from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import type { DeloadRecommendation, ExercisePRs } from '@fitness-app/shared';
import { Card, CardSkeleton } from './ui/index.ts';

interface ProgressViewProps {
  deload: DeloadRecommendation | null;
  liftProgress: ExercisePRs | null;
  selectedExercise: string;
  onSelectExercise: (slug: string) => void;
  isLoading?: boolean;
}

const KEY_EXERCISES = [
  { slug: 'incline-db-press', label: 'Incline DB Press' },
  { slug: 'pull-up', label: 'Pull-up' },
  { slug: 'bulgarian-split-squat', label: 'Bulgarian Split Squat' },
  { slug: 'lateral-raise', label: 'Lateral Raise' },
  { slug: 'seated-db-shoulder-press', label: 'Seated DB Press' },
];

export const ProgressView: React.FC<ProgressViewProps> = ({
  deload,
  liftProgress,
  selectedExercise,
  onSelectExercise,
  isLoading = false,
}) => {
  const history = liftProgress?.history ?? [];
  const maxLoad = liftProgress?.maxLoad ?? 0;
  const best1RM = liftProgress?.best1RM ?? 0;

  const chartData = history.map((point) => ({
    date: point.date.slice(5),
    fullDate: point.date,
    load: point.topLoad,
    est1RM: point.estimated1RM,
    reps: point.topReps,
    isPR: point.isPR,
  }));

  return (
    <div className="flex flex-col gap-5 w-full max-w-xl mx-auto pb-24 animate-in fade-in duration-150">
      {/* Page header */}
      <header className="flex flex-col gap-1">
        <span className="text-xs font-black tracking-widest text-amber-400/90 uppercase font-mono">
          Strength &amp; PRs
        </span>
        <h1 className="text-2xl md:text-3xl font-black text-slate-100 tracking-tight">
          Progress
        </h1>
      </header>

      {/* Deload Warning */}
      {deload?.suggestDeload && (
        <aside
          role="alert"
          className="flex flex-col gap-2 p-4 rounded-2xl bg-amber-950/60 border border-amber-500/40 shadow-md shadow-amber-950/20"
        >
          <div className="flex items-center gap-2">
            <span className="text-base" aria-hidden="true">⚠️</span>
            <h3 className="text-xs font-black uppercase tracking-widest text-amber-300">
              Deload Suggested
            </h3>
          </div>
          <p className="text-xs leading-relaxed text-amber-200/90">{deload.reason}</p>
        </aside>
      )}

      {/* Exercise picker */}
      <div className="flex flex-col gap-2">
        <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest px-1">
          Select Exercise
        </span>
        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          {KEY_EXERCISES.map((ex) => (
            <button
              key={ex.slug}
              type="button"
              onClick={() => onSelectExercise(ex.slug)}
              className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold shrink-0 transition-all duration-150 border flex items-center justify-center active:scale-95 ${
                selectedExercise === ex.slug
                  ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-md shadow-amber-500/20 font-black'
                  : 'bg-slate-900/80 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
              }`}
            >
              {ex.label}
            </button>
          ))}
        </div>
      </div>

      {/* PR Milestone tiles */}
      <div className="grid grid-cols-2 gap-3">
        <Card variant="gold" className="p-4 flex flex-col gap-1.5">
          <span className="text-[10px] font-black text-amber-400/70 uppercase tracking-widest">
            Max Load
          </span>
          <div className="flex items-baseline gap-1">
            <span className="text-2xl font-black tabular-nums text-amber-400">{maxLoad}</span>
            <span className="text-xs text-slate-400 font-medium">kg / hand</span>
          </div>
        </Card>

        <Card variant="success" className="p-4 flex flex-col gap-1.5">
          <span className="text-[10px] font-black text-emerald-400/70 uppercase tracking-widest">
            Best Est. 1RM
          </span>
          <div className="flex items-baseline gap-1">
            <span className="text-2xl font-black tabular-nums text-emerald-400">{best1RM}</span>
            <span className="text-xs text-slate-400 font-medium">kg Epley</span>
          </div>
        </Card>
      </div>

      {/* Lift progression chart */}
      <Card className="p-5 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-black text-slate-300 uppercase tracking-widest font-mono">
            Strength Progression
          </h4>
          <span className="text-[11px] font-bold text-slate-500 tabular-nums font-mono">
            {history.length} {history.length === 1 ? 'session' : 'sessions'}
          </span>
        </div>

        {/* Legend */}
        <div className="flex items-center gap-4 text-[11px] font-semibold text-slate-400">
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-amber-400 rounded inline-block" />
            Top Load
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-emerald-400 rounded inline-block border-dashed" style={{ borderTop: '2px dashed #34d399', height: 0 }} />
            Est. 1RM
          </span>
        </div>

        {isLoading ? (
          <div className="h-48 space-y-2">
            <CardSkeleton className="h-full" />
          </div>
        ) : chartData.length === 0 ? (
          <div className="h-48 flex flex-col items-center justify-center text-center gap-2 px-4">
            <span className="text-2xl">🏋️</span>
            <p className="text-xs text-slate-500">No working sets logged for this exercise yet.</p>
          </div>
        ) : (
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 4, right: 8, left: -24, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                <XAxis dataKey="date" stroke="#475569" fontSize={10} tickLine={false} axisLine={false} tick={{ fill: '#64748b' }} />
                <YAxis stroke="#475569" fontSize={10} tickLine={false} axisLine={false} tick={{ fill: '#64748b' }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: '0.75rem',
                    fontSize: '11px',
                    color: '#f8fafc',
                  }}
                  formatter={(val) => [val != null ? `${val} kg` : '–']}
                  labelFormatter={(lbl) => `Date: ${lbl}`}
                />
                <Line
                  type="monotone"
                  dataKey="load"
                  name="Top Load"
                  stroke="#f59e0b"
                  strokeWidth={2.5}
                  dot={{ r: 3, fill: '#f59e0b', strokeWidth: 0 }}
                  activeDot={{ r: 5 }}
                />
                <Line
                  type="monotone"
                  dataKey="est1RM"
                  name="Est. 1RM"
                  stroke="#34d399"
                  strokeWidth={2}
                  strokeDasharray="5 3"
                  dot={{ r: 3, fill: '#34d399', strokeWidth: 0 }}
                  activeDot={{ r: 5 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      {/* Session history log */}
      {history.length > 0 && (
        <div className="flex flex-col gap-2">
          <h4 className="text-[10px] font-black text-slate-500 uppercase tracking-widest px-1 font-mono">
            Session History &amp; PRs
          </h4>
          <div className="flex flex-col gap-2">
            {history
              .slice()
              .reverse()
              .map((point) => (
                <div
                  key={point.sessionId}
                  className={`flex items-center justify-between p-3.5 rounded-xl border text-xs transition-colors ${
                    point.isPR
                      ? 'bg-emerald-950/20 border-emerald-500/20'
                      : 'bg-slate-900/60 border-slate-800/80'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-300 font-mono tabular-nums">{point.date}</span>
                    {point.isPR && (
                      <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300">
                        PR 🏆
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-3 font-mono tabular-nums text-slate-300">
                    <span className="font-bold">
                      {point.topLoad}kg × {point.topReps}
                    </span>
                    <span className="text-slate-500 text-[11px]">~{point.estimated1RM}kg 1RM</span>
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}
    </div>
  );
};
