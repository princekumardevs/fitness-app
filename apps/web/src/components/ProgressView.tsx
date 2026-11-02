import React from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import type { DeloadRecommendation, ExercisePRs } from '@fitness-app/shared';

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

  // Chart data points
  const chartData = history.map((point) => ({
    date: point.date.slice(5), // MM-DD
    fullDate: point.date,
    load: point.topLoad,
    est1RM: point.estimated1RM,
    reps: point.topReps,
    isPR: point.isPR,
  }));

  return (
    <div className="flex flex-col gap-5 w-full max-w-md mx-auto pb-24">
      {/* Deload Warning Banner (PRD §6) */}
      {deload?.suggestDeload && (
        <aside
          role="alert"
          className="flex flex-col gap-2 p-4 rounded-2xl bg-amber-950/70 border border-amber-500/60 text-amber-200 shadow-md"
        >
          <div className="flex items-center gap-2">
            <span className="text-lg" aria-hidden="true">
              ⚠️
            </span>
            <h3 className="text-xs font-black uppercase tracking-wider text-amber-300">
              Deload Suggested
            </h3>
          </div>
          <p className="text-xs leading-relaxed text-amber-100">{deload.reason}</p>
        </aside>
      )}

      {/* Exercise Picker */}
      <div className="flex flex-col gap-2">
        <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider px-1">
          Select Exercise
        </label>
        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          {KEY_EXERCISES.map((ex) => (
            <button
              key={ex.slug}
              type="button"
              onClick={() => onSelectExercise(ex.slug)}
              className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold shrink-0 transition flex items-center justify-center ${
                selectedExercise === ex.slug
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-slate-800/80 hover:bg-slate-700/80 text-slate-300 border border-slate-700/60'
              }`}
            >
              {ex.label}
            </button>
          ))}
        </div>
      </div>

      {/* PR Milestones Cards */}
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1 p-3.5 rounded-2xl bg-slate-800/80 border border-slate-700/70 shadow-sm">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Max Working Load
          </span>
          <div className="flex items-baseline gap-1">
            <span className="text-2xl font-black text-indigo-400">{maxLoad}kg</span>
            <span className="text-xs text-slate-500 font-medium">per hand/belt</span>
          </div>
        </div>

        <div className="flex flex-col gap-1 p-3.5 rounded-2xl bg-slate-800/80 border border-slate-700/70 shadow-sm">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Best Estimated 1RM
          </span>
          <div className="flex items-baseline gap-1">
            <span className="text-2xl font-black text-emerald-400">{best1RM}kg</span>
            <span className="text-xs text-slate-500 font-medium">Epley formula</span>
          </div>
        </div>
      </div>

      {/* Lift Progression Chart (Recharts) */}
      <div className="flex flex-col gap-3 p-4 rounded-2xl bg-slate-800/80 border border-slate-700/70 shadow-sm">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold text-slate-200 uppercase tracking-wider">
            Strength Progression
          </h4>
          <span className="text-[11px] font-semibold text-slate-400">
            {history.length} {history.length === 1 ? 'session' : 'sessions'}
          </span>
        </div>

        {isLoading ? (
          <div className="h-48 flex items-center justify-center text-xs text-slate-400">
            Loading lift history...
          </div>
        ) : chartData.length === 0 ? (
          <div className="h-48 flex items-center justify-center text-xs text-slate-500 text-center px-4">
            No completed working sets logged for this exercise yet.
          </div>
        ) : (
          <div className="h-56 w-full pt-2">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 5, right: 10, left: -20, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.5} />
                <XAxis dataKey="date" stroke="#94a3b8" fontSize={11} tickLine={false} />
                <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#1e293b',
                    borderColor: '#475569',
                    borderRadius: '0.75rem',
                    fontSize: '11px',
                    color: '#f8fafc',
                  }}
                  formatter={(val) => [val != null ? `${val} kg` : '–']}
                  labelFormatter={(lbl) => `Date: ${lbl}`}
                />
                <Legend
                  wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }}
                  iconType="circle"
                />
                <Line
                  type="monotone"
                  dataKey="load"
                  name="Top Load"
                  stroke="#818cf8"
                  strokeWidth={2.5}
                  dot={{ r: 3, fill: '#818cf8' }}
                  activeDot={{ r: 5 }}
                />
                <Line
                  type="monotone"
                  dataKey="est1RM"
                  name="Est. 1RM"
                  stroke="#34d399"
                  strokeWidth={2}
                  strokeDasharray="4 4"
                  dot={{ r: 3, fill: '#34d399' }}
                  activeDot={{ r: 5 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* PR Milestones Log */}
      {history.length > 0 && (
        <div className="flex flex-col gap-2">
          <h4 className="text-[11px] font-bold text-slate-400 uppercase tracking-wider px-1">
            Session History &amp; PRs
          </h4>
          <div className="flex flex-col gap-2">
            {history
              .slice()
              .reverse()
              .map((point) => (
                <div
                  key={point.sessionId}
                  className="flex items-center justify-between p-3 rounded-xl bg-slate-800/60 border border-slate-700/50 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-200">{point.date}</span>
                    {point.isPR && (
                      <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-emerald-950/80 border border-emerald-500/50 text-emerald-300">
                        PR 🏆
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-3 text-slate-300 font-mono">
                    <span>
                      {point.topLoad}kg × {point.topReps} reps
                    </span>
                    <span className="text-slate-500 font-sans text-[11px]">
                      1RM ~{point.estimated1RM}kg
                    </span>
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}
    </div>
  );
};

