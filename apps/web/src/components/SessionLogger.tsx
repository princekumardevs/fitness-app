import React, { useState, useEffect } from 'react';
import { useQueries } from '@tanstack/react-query';
import type {
  IPlanDay,
  ISession,
  ISetLog,
  IExercise,
  ProgressionSuggestion,
  ParsedSetItem,
} from '@fitness-app/shared';
import { suggestExerciseAlternative } from '@fitness-app/shared';
import { ExerciseCard } from './ExerciseCard.tsx';
import { QuickLogModal } from './QuickLogModal.tsx';
import { SkipBottomSheet, type SkipConfirmData } from './SkipBottomSheet.tsx';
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
  onSkipRestOfSession?: (data: SkipConfirmData) => void;
  onSkipExercise?: (exerciseSlug: string, data: SkipConfirmData) => void;
  onUnskipExercise?: (exerciseSlug: string) => void;
  onSkipSet?: (clientId: string, data: SkipConfirmData) => void;
  onUnskipSet?: (clientId: string) => void;
  allExercises?: IExercise[];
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
  onSkipRestOfSession,
  onSkipExercise,
  onUnskipExercise,
  onSkipSet,
  onUnskipSet,
  allExercises = [],
}) => {
  const [elapsedMinutes, setElapsedMinutes] = useState(0);
  const [showFinishModal, setShowFinishModal] = useState(false);
  const [showSkipSessionSheet, setShowSkipSessionSheet] = useState(false);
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

  const handleSkipSessionConfirm = (data: SkipConfirmData) => {
    if (onSkipRestOfSession) {
      onSkipRestOfSession(data);
    }
    setShowSkipSessionSheet(false);
    setShowFinishModal(false);
  };

  return (
    <div className="flex flex-col gap-6 w-full max-w-md md:max-w-4xl mx-auto pb-28">
      {/* Session Top Bar */}
      <header className="flex items-center justify-between bg-slate-900/95 backdrop-blur-md sticky top-0 pt-safe py-3.5 z-20 border-b border-slate-800/80 px-1">
        <button
          type="button"
          onClick={onBackToToday}
          className="text-xs font-bold text-slate-400 hover:text-slate-100 min-h-[44px] px-3 rounded-xl hover:bg-slate-800/80 transition-colors duration-150 flex items-center gap-1.5 active:scale-95"
        >
          <span className="text-sm">←</span>
          <span>Today</span>
        </button>

        <div className="flex flex-col items-center">
          <span className="text-[11px] font-black text-amber-400 uppercase tracking-wider tabular-nums flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
            {planDay.key} • {elapsedMinutes}m
          </span>
          <h2 className="text-sm sm:text-base font-black text-slate-100 tracking-tight">
            {planDay.name}
          </h2>
        </div>

        <div className="flex items-center gap-2">
          {onSkipRestOfSession && (
            <button
              type="button"
              onClick={() => setShowSkipSessionSheet(true)}
              aria-label="Skip rest of workout"
              className="min-h-[44px] px-3 py-2 bg-slate-800 hover:bg-slate-750 text-slate-300 text-xs font-bold rounded-xl border border-slate-750 transition-colors active:scale-95"
            >
              Skip Rest
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowFinishModal(true)}
            className="min-h-[44px] px-4 py-2 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white text-xs font-black rounded-xl transition-all duration-150 shadow-md shadow-emerald-600/20 active:scale-95"
          >
            Finish
          </button>
        </div>
      </header>

      {/* Quick Log Action Bar */}
      <div className="flex items-center justify-between px-1">
        <button
          type="button"
          onClick={() => setShowQuickLog(true)}
          className="w-full min-h-[44px] py-2.5 px-4 bg-slate-800/90 hover:bg-slate-700/80 active:bg-slate-800 border border-amber-500/30 rounded-2xl text-xs font-bold text-amber-300 hover:text-amber-200 transition-all duration-150 flex items-center justify-center gap-2 shadow-lg shadow-black/20 active:scale-[0.99]"
        >
          <span className="text-base text-amber-400">✨</span>
          <span>Quick Log with AI (Gemini)</span>
        </button>
      </div>

      {/* Exercise Cards: 1 col on mobile, 2 cols on tablet/desktop */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {planDay.items.map((item, idx) => {
          const exerciseSets = sets.filter((s) => s.exercise === item.exercise);
          const lastInfo = lastSetsByExercise[item.exercise] ?? null;
          const progression =
            progressionByExercise?.[item.exercise] ?? progressionQueries[idx]?.data ?? null;

          const exerciseEntry = session.exercises?.find((e) => e.exercise === item.exercise);
          const isSkipped = exerciseEntry?.status === 'skipped';
          const alternativeSuggestion =
            isSkipped && allExercises.length > 0
              ? suggestExerciseAlternative(item.exercise, exerciseEntry?.skipReason, allExercises)
              : null;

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
              status={exerciseEntry?.status ?? 'done'}
              skipReason={exerciseEntry?.skipReason}
              skipNote={exerciseEntry?.skipNote}
              onSkipExercise={(data) => onSkipExercise?.(item.exercise, data)}
              onUnskipExercise={() => onUnskipExercise?.(item.exercise)}
              onSkipSet={onSkipSet}
              onUnskipSet={onUnskipSet}
              alternativeSuggestion={alternativeSuggestion}
            />
          );
        })}
      </div>

      {/* Finish Session Modal */}
      {showFinishModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 bg-slate-950/80 backdrop-blur-md z-50 flex items-center justify-center p-4 animate-fadeIn"
        >
          <div className="bg-slate-850 border border-slate-700/80 rounded-2xl p-6 w-full max-w-sm flex flex-col gap-5 shadow-2xl shadow-black">
            <h3 className="text-lg font-black text-slate-100 text-center tracking-tight">
              Complete Workout 🎉
            </h3>

            {/* Fatigue Rating (1-5) */}
            <div className="flex flex-col gap-2">
              <label className="text-xs font-bold text-slate-300">
                Fatigue Rating (1 = fresh, 5 = wiped out)
              </label>
              <div className="flex items-center gap-2">
                {[1, 2, 3, 4, 5].map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setFatigueRating(lvl)}
                    className={`flex-1 min-h-[44px] py-2 rounded-xl text-sm font-black tabular-nums transition-all duration-150 active:scale-95 ${
                      fatigueRating === lvl
                        ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700 border border-slate-700/60'
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>

            {/* Session Notes */}
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-bold text-slate-300">Session Notes</label>
              <textarea
                value={sessionNotes}
                onChange={(e) => setSessionNotes(e.target.value)}
                placeholder="How did the session feel? Any PRs or tweaks?"
                rows={3}
                className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl p-3 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-500 resize-none transition-colors"
              />
            </div>

            {/* Actions */}
            <div className="flex flex-col gap-2 mt-1">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setShowFinishModal(false)}
                  className="flex-1 min-h-[44px] py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold transition border border-slate-700/60 active:scale-95"
                >
                  Continue
                </button>
                <button
                  type="button"
                  onClick={handleConfirmFinish}
                  className="flex-1 min-h-[44px] py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white text-xs font-black transition shadow-lg shadow-emerald-600/30 active:scale-95"
                >
                  Save & Finish
                </button>
              </div>

              {onSkipRestOfSession && (
                <button
                  type="button"
                  onClick={() => {
                    setShowFinishModal(false);
                    setShowSkipSessionSheet(true);
                  }}
                  className="w-full min-h-[44px] py-2 text-xs font-bold text-amber-400 hover:text-amber-300 transition-colors"
                >
                  Or skip rest of workout instead
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Skip Rest of Session Sheet */}
      <SkipBottomSheet
        isOpen={showSkipSessionSheet}
        onClose={() => setShowSkipSessionSheet(false)}
        level="session"
        title={`${planDay.key} – ${planDay.name}`}
        onConfirm={handleSkipSessionConfirm}
      />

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
