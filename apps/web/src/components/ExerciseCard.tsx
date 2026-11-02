import React from 'react';
import type { ISetLog, ProgressionSuggestion } from '@fitness-app/shared';
import { SetRow } from './SetRow.tsx';

interface ExerciseCardProps {
  exerciseSlug: string;
  targetSets: number;
  targetRepMin: number;
  targetRepMax: number;
  restSec: number;
  notes?: string;
  sets: ISetLog[];
  lastSetsInfo?: { sessionDate: string | null; sets: ISetLog[] } | null;
  progression?: ProgressionSuggestion | null;
  onAddSet: () => void;
  onUpdateSet: (clientId: string, updated: Partial<ISetLog>) => void;
  onDeleteSet: (clientId: string) => void;
  onSetLogged?: () => void;
}

export const ExerciseCard: React.FC<ExerciseCardProps> = ({
  exerciseSlug,
  targetSets,
  targetRepMin,
  targetRepMax,
  restSec,
  notes,
  sets,
  lastSetsInfo,
  progression,
  onAddSet,
  onUpdateSet,
  onDeleteSet,
  onSetLogged,
}) => {
  const title = exerciseSlug.replace(/-/g, ' ');

  // Format last session's numbers: e.g. "12.5kg × 15, 14, 13 @ RIR 1"
  let lastSessionSummary = 'No prior session';
  if (lastSetsInfo && lastSetsInfo.sets.length > 0) {
    const workingSets = lastSetsInfo.sets.filter((s) => !s.isWarmup);
    const setsToShow = workingSets.length > 0 ? workingSets : lastSetsInfo.sets;
    const repsSummary = setsToShow.map((s) => s.reps ?? '-').join(', ');
    const loadStr = setsToShow[0]?.load !== undefined ? `${setsToShow[0].load}kg` : '';
    const rirStr = setsToShow[0]?.rir !== undefined ? ` @ RIR ${setsToShow[0].rir}` : '';
    lastSessionSummary = `${loadStr} × ${repsSummary}${rirStr}`;
  }

  return (
    <article className="flex flex-col gap-3 p-4 rounded-2xl bg-slate-800/80 border border-slate-700/70 shadow-sm">
      {/* Exercise Card Header */}
      <div className="flex flex-col gap-1 border-b border-slate-700/60 pb-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-100 capitalize">{title}</h3>
          <span className="text-xs font-semibold px-2 py-0.5 rounded bg-slate-700 text-slate-300">
            {restSec}s rest
          </span>
        </div>

        <div className="flex items-center justify-between text-xs text-slate-400">
          <span>
            Target: {targetSets} sets × {targetRepMin}–{targetRepMax} reps
          </span>
        </div>

        {/* Last session numbers */}
        <div className="flex items-center gap-1.5 text-xs text-indigo-300/90 bg-indigo-950/40 px-2.5 py-1.5 rounded-lg border border-indigo-500/20 mt-1">
          <span className="font-bold text-indigo-400">Last:</span>
          <span>{lastSessionSummary}</span>
        </div>

        {/* Progression Guidance Banner */}
        {progression && (
          <div
            role="status"
            className={`flex flex-col gap-1 p-2.5 rounded-lg text-xs border mt-1.5 ${
              progression.action === 'increase_load'
                ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-200'
                : progression.action === 'non_load_progression'
                ? 'bg-amber-950/50 border-amber-500/40 text-amber-200'
                : progression.action === 'initial'
                ? 'bg-sky-950/50 border-sky-500/40 text-sky-200'
                : 'bg-indigo-950/50 border-indigo-500/40 text-indigo-200'
            }`}
          >
            <div className="flex items-center gap-1.5 font-bold">
              {progression.action === 'non_load_progression' ? (
                <span>💡 Variation / Intensity Technique</span>
              ) : progression.action === 'initial' ? (
                <span>🎯 First session — Target: {targetRepMin}–{targetRepMax} reps</span>
              ) : (
                <span>
                  🎯 Target:{' '}
                  {progression.suggestedLoad !== undefined ? `${progression.suggestedLoad}kg × ` : ''}
                  {progression.suggestedRepsMin === progression.suggestedRepsMax
                    ? `${progression.suggestedRepsMin} reps`
                    : `${progression.suggestedRepsMin}–${progression.suggestedRepsMax} reps`}
                </span>
              )}
            </div>
            <p className="text-[11px] leading-relaxed opacity-90">{progression.reason}</p>
          </div>
        )}

        {notes && <p className="text-xs text-slate-400 italic mt-0.5">{notes}</p>}
      </div>

      {/* Set rows */}
      <div className="flex flex-col gap-2">
        {sets.map((set) => (
          <SetRow
            key={set.clientId}
            set={set}
            onUpdate={(updated) => onUpdateSet(set.clientId, updated)}
            onDelete={() => onDeleteSet(set.clientId)}
            onLogged={onSetLogged}
          />
        ))}
      </div>

      {/* Add Set Button */}
      <button
        type="button"
        onClick={onAddSet}
        className="w-full min-h-[44px] py-2.5 px-3 rounded-xl border border-dashed border-slate-600 hover:border-indigo-400 text-xs font-bold text-slate-300 hover:text-indigo-300 active:bg-slate-700/40 transition flex items-center justify-center gap-1.5"
      >
        <span className="text-base leading-none">+</span>
        <span>Add Set</span>
      </button>
    </article>
  );
};
