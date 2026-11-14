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

const ExerciseCardComponent: React.FC<ExerciseCardProps> = ({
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
    const sameLoad = setsToShow.every((s) => s.load === setsToShow[0]?.load);
    const rirStr = setsToShow[0]?.rir !== undefined ? ` @ RIR ${setsToShow[0].rir}` : '';

    if (sameLoad) {
      const loadVal = setsToShow[0]?.load;
      const loadStr =
        loadVal !== undefined && loadVal > 0 ? `${loadVal}kg` : loadVal === 0 ? 'BW' : '';
      const repsSummary = setsToShow.map((s) => s.reps ?? '-').join(', ');
      lastSessionSummary = loadStr
        ? `${loadStr} × ${repsSummary}${rirStr}`
        : `${repsSummary} reps${rirStr}`;
    } else {
      lastSessionSummary =
        setsToShow
          .map((s) => {
            const lStr =
              s.load !== undefined && s.load > 0 ? `${s.load}kg` : s.load === 0 ? 'BW' : '';
            return lStr ? `${lStr} × ${s.reps ?? '-'}` : `${s.reps ?? '-'}`;
          })
          .join(', ') + rirStr;
    }
  }

  return (
    <article className="flex flex-col gap-3.5 p-4 sm:p-5 rounded-2xl bg-slate-800/80 border border-slate-700/60 shadow-lg shadow-black/10 backdrop-blur-sm transition-all duration-150">
      {/* Exercise Card Header */}
      <div className="flex flex-col gap-1.5 border-b border-slate-700/60 pb-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base sm:text-lg font-black text-slate-100 capitalize tracking-tight">
            {title}
          </h3>
          <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-slate-900/90 text-amber-400 border border-amber-500/20 tabular-nums">
            ⏱ {restSec}s rest
          </span>
        </div>

        <div className="flex items-center justify-between text-xs text-slate-400">
          <span className="font-medium">
            Target: <strong className="text-slate-200">{targetSets} sets</strong> × {targetRepMin}–
            {targetRepMax} reps
          </span>
        </div>

        {/* Last session numbers */}
        <div className="flex items-center justify-between text-xs text-slate-300 bg-slate-900/80 px-3 py-2 rounded-xl border border-slate-700/70 mt-1">
          <div className="flex items-center gap-2">
            <span className="font-black text-amber-400 uppercase text-[10px] tracking-wider">
              Last
            </span>
            <span className="tabular-nums font-medium">{lastSessionSummary}</span>
          </div>
          {lastSetsInfo?.sessionDate && (
            <span className="text-[11px] text-slate-400 font-medium tabular-nums">
              {lastSetsInfo.sessionDate}
            </span>
          )}
        </div>

        {/* Progression Guidance Banner */}
        {progression && (
          <div
            role="status"
            className={`flex flex-col gap-1 p-3 rounded-xl text-xs border mt-1.5 transition-colors duration-150 ${
              progression.action === 'increase_load'
                ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-200'
                : progression.action === 'non_load_progression'
                  ? 'bg-amber-950/40 border-amber-500/40 text-amber-200'
                  : progression.action === 'initial'
                    ? 'bg-slate-900/90 border-slate-700/70 text-slate-200'
                    : 'bg-amber-950/30 border-amber-500/30 text-amber-200'
            }`}
          >
            <div className="flex items-center gap-1.5 font-black text-xs">
              {progression.action === 'non_load_progression' ? (
                <span>💡 Variation / Intensity Technique</span>
              ) : progression.action === 'initial' ? (
                <span>
                  🎯 First session — Target: {targetRepMin}–{targetRepMax} reps
                </span>
              ) : (
                <span>
                  🎯 Target:{' '}
                  {progression.suggestedLoad !== undefined
                    ? `${progression.suggestedLoad}kg × `
                    : ''}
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
      <div className="flex flex-col gap-2.5">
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
        className="w-full min-h-[44px] py-2.5 px-3 rounded-xl border border-dashed border-slate-600 hover:border-amber-400/80 active:border-amber-500 text-xs font-bold text-slate-300 hover:text-amber-300 active:bg-amber-500/10 transition-all duration-150 flex items-center justify-center gap-1.5 select-none active:scale-[0.99]"
      >
        <span className="text-base leading-none text-amber-400 font-bold">+</span>
        <span>Add Set</span>
      </button>
    </article>
  );
};

ExerciseCardComponent.displayName = 'ExerciseCard';
export const ExerciseCard = React.memo(ExerciseCardComponent);
