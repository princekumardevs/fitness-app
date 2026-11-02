import React, { useState, useEffect } from 'react';
import { useQueries } from '@tanstack/react-query';
import type { IPlanDay, ISession, ISetLog, ProgressionSuggestion, ParsedSetItem } from '@fitness-app/shared';
import { ExerciseCard } from './ExerciseCard.tsx';
import { QuickLogModal } from './QuickLogModal.tsx';
import { api } from '../api/client.ts';

interface SessionLoggerProps {
  session: ISession;
  planDay: IPlanDay;
  sets: ISetLog[];
  lastSetsByExercise: Record<string, { sessionDate: string | null; sets: ISetLog[] }>;
  progressionByExercise?: Record<string, ProgressionSuggestion>;
  onAddSet: (exerciseSlug: string) => void;
  onAddParsedSets?: (sets: ParsedSetItem[]) => void;
  onUpdateSet: (clientId: string, updated: Partial<ISetLog>) => void;
  onDeleteSet: (clientId: string) => void;
  onFinishSession: (fatigue?: number, notes?: string) => void;
  onBackToToday: () => void;
  onTriggerTimer: (restSec: number) => void;
}

export const SessionLogger: React.FC<SessionLoggerProps> = ({
  session,
  planDay,
  sets,
  lastSetsByExercise,
  progressionByExercise,
  onAddSet,
  onAddParsedSets,
  onUpdateSet,
  onDeleteSet,
  onFinishSession,
  onBackToToday,
  onTriggerTimer,
}) => {
  const [elapsedMinutes, setElapsedMinutes] = useState(0);
  const [showFinishModal, setShowFinishModal] = useState(false);
  const [showQuickLog, setShowQuickLog] = useState(false);
  const [fatigueRating, setFatigueRating] = useState<number>(3);
  const [sessionNotes, setSessionNotes] = useState(session.notes ?? '');

  // Fetch progression guidance for each exercise in this workout
  const progressionQueries = useQueries({
    queries: planDay.items.map((item) => ({
      queryKey: ['progression', item.exercise],
      queryFn: () => api.getProgression(item.exercise),
      staleTime: 60 * 1000,
    })),
  });

  // Live session elapsed timer
  useEffect(() => {
    const start = session.startedAt ? new Date(session.startedAt).getTime() : Date.now();
    const updateElapsed = () => {
      const now = Date.now();
      const mins = Math.max(0, Math.floor((now - start) / 60000));
      setElapsedMinutes(mins);
    };

    updateElapsed();
    const interval = setInterval(updateElapsed, 30000);
    return () => clearInterval(interval);
  }, [session.startedAt]);

  const handleConfirmFinish = () => {
    onFinishSession(fatigueRating, sessionNotes);
    setShowFinishModal(false);
  };

  return (
    <div className="flex flex-col gap-6 w-full max-w-md mx-auto pb-24">
      {/* Session Top Bar */}
      <header className="flex items-center justify-between bg-slate-900/90 backdrop-blur sticky top-0 py-3 z-10 border-b border-slate-800">
        <button
          type="button"
          onClick={onBackToToday}
          className="text-xs font-semibold text-slate-400 hover:text-slate-200 min-h-[44px] px-2 flex items-center gap-1"
        >
          <span>←</span>
          <span>Today</span>
        </button>

        <div className="flex flex-col items-center">
          <span className="text-xs font-bold text-indigo-400 uppercase tracking-wider">
            {planDay.key} • {elapsedMinutes}m
          </span>
          <h2 className="text-sm font-bold text-slate-100">{planDay.name}</h2>
        </div>

        <button
          type="button"
          onClick={() => setShowFinishModal(true)}
          className="min-h-[44px] px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white text-xs font-bold rounded-lg transition shadow-sm"
        >
          Finish
        </button>
      </header>

      {/* Quick Log Action Bar */}
      <div className="flex items-center justify-between px-1">
        <button
          type="button"
          onClick={() => setShowQuickLog(true)}
          className="w-full min-h-[44px] py-2 px-3 bg-slate-800/90 hover:bg-slate-700/80 border border-slate-700/80 rounded-xl text-xs font-bold text-indigo-300 hover:text-indigo-200 transition flex items-center justify-center gap-2 shadow-sm"
        >
          <span>⚡</span>
          <span>Quick Log with AI</span>
        </button>
      </div>

      {/* Exercise Cards */}
      <div className="flex flex-col gap-4">
        {planDay.items.map((item, idx) => {
          const exerciseSets = sets.filter((s) => s.exercise === item.exercise);
          const lastInfo = lastSetsByExercise[item.exercise] ?? null;
          const progression =
            progressionByExercise?.[item.exercise] ??
            progressionQueries[idx]?.data ??
            null;

          return (
            <ExerciseCard
              key={item.exercise}
              exerciseSlug={item.exercise}
              targetSets={item.sets}
              targetRepMin={item.repMin}
              targetRepMax={item.repMax}
              restSec={item.restSec}
              notes={item.notes}
              sets={exerciseSets}
              lastSetsInfo={lastInfo}
              progression={progression}
              onAddSet={() => onAddSet(item.exercise)}
              onUpdateSet={onUpdateSet}
              onDeleteSet={onDeleteSet}
              onSetLogged={() => onTriggerTimer(item.restSec)}
            />
          );
        })}
      </div>

      {/* Finish Session Modal */}
      {showFinishModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4"
        >
          <div className="bg-slate-800 border border-slate-700 rounded-2xl p-6 w-full max-w-sm flex flex-col gap-5 shadow-2xl">
            <h3 className="text-lg font-bold text-slate-100 text-center">Complete Workout 🎉</h3>

            {/* Fatigue Rating (1-5) */}
            <div className="flex flex-col gap-2">
              <label className="text-xs font-semibold text-slate-300">
                Fatigue Rating (1 = fresh, 5 = wiped out)
              </label>
              <div className="flex items-center gap-2">
                {[1, 2, 3, 4, 5].map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setFatigueRating(lvl)}
                    className={`flex-1 min-h-[44px] py-2 rounded-xl text-sm font-bold transition ${
                      fatigueRating === lvl
                        ? 'bg-indigo-600 text-white shadow-md'
                        : 'bg-slate-700/70 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>

            {/* Session Notes */}
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-300">Session Notes</label>
              <textarea
                value={sessionNotes}
                onChange={(e) => setSessionNotes(e.target.value)}
                placeholder="How did the session feel? Any PRs or tweaks?"
                rows={3}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl p-3 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500 resize-none"
              />
            </div>

            {/* Actions */}
            <div className="flex items-center gap-3 mt-1">
              <button
                type="button"
                onClick={() => setShowFinishModal(false)}
                className="flex-1 min-h-[44px] py-2.5 rounded-xl bg-slate-700/80 hover:bg-slate-700 text-slate-300 text-xs font-bold transition"
              >
                Continue Workout
              </button>
              <button
                type="button"
                onClick={handleConfirmFinish}
                className="flex-1 min-h-[44px] py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white text-xs font-bold transition shadow-lg shadow-emerald-600/30"
              >
                Save & Finish
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Quick Log Modal */}
      <QuickLogModal
        isOpen={showQuickLog}
        onClose={() => setShowQuickLog(false)}
        onConfirmSets={(parsedSets) => {
          if (onAddParsedSets) {
            onAddParsedSets(parsedSets);
          }
        }}
      />
    </div>
  );
};
