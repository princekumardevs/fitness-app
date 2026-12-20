import { hybridCue } from '@fitness-app/shared';
import React, { useState, useEffect, useCallback } from 'react';
import { useQueries } from '@tanstack/react-query';
import type {
  IPlanDay,
  ISession,
  ISetLog,
  IExercise,
  ProgressionSuggestion,
  ParsedSetItem,
  ExerciseStatus,
  SkipReason,
} from '@fitness-app/shared';
import { suggestExerciseAlternative } from '@fitness-app/shared';
import { ExerciseCard } from './ExerciseCard.tsx';
import { QuickLogModal } from './QuickLogModal.tsx';
import { SkipBottomSheet, type SkipConfirmData } from './SkipBottomSheet.tsx';
import { Button } from './ui/Button.tsx';
import { Portal } from './ui/Portal.tsx';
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
  onFinishSession: (fatigue?: number, notes?: string) => void | Promise<unknown>;
  onBackToToday: () => void;
  onTriggerTimer: (restSec: number) => void;
  onSkipRestOfSession?: (data: SkipConfirmData) => void;
  onSkipExercise?: (exerciseSlug: string, data: SkipConfirmData) => void;
  onUnskipExercise?: (exerciseSlug: string) => void;
  onSkipSet?: (clientId: string, data: SkipConfirmData) => void;
  onUnskipSet?: (clientId: string) => void;
  allExercises?: IExercise[];
}

interface ExerciseCardItemProps {
  item: IPlanDay['items'][0];
  exerciseSets: ISetLog[];
  lastInfo: { sessionDate: string | null; sets: ISetLog[] } | null;
  progression: ProgressionSuggestion | null;
  exerciseEntry?: { status?: ExerciseStatus; skipReason?: SkipReason; skipNote?: string };
  allExercises: IExercise[];
  onAddSet: (exerciseSlug: string) => void;
  onUpdateSet: (clientId: string, updated: Partial<ISetLog>) => void;
  onDeleteSet: (clientId: string) => void;
  onTriggerTimer: (restSec: number) => void;
  onSkipExercise?: (exerciseSlug: string, data: SkipConfirmData) => void;
  onUnskipExercise?: (exerciseSlug: string) => void;
  onSkipSet?: (clientId: string, data: SkipConfirmData) => void;
  onUnskipSet?: (clientId: string) => void;
}

const ExerciseCardItemComponent: React.FC<ExerciseCardItemProps> = ({
  item,
  exerciseSets,
  lastInfo,
  progression,
  exerciseEntry,
  allExercises,
  onAddSet,
  onUpdateSet,
  onDeleteSet,
  onTriggerTimer,
  onSkipExercise,
  onUnskipExercise,
  onSkipSet,
  onUnskipSet,
}) => {
  const isSkipped = exerciseEntry?.status === 'skipped';
  const alternativeSuggestion =
    isSkipped && allExercises.length > 0
      ? suggestExerciseAlternative(item.exercise, exerciseEntry?.skipReason, allExercises)
      : null;

  const handleAdd = useCallback(() => onAddSet(item.exercise), [onAddSet, item.exercise]);
  const handleSkipEx = useCallback(
    (data: SkipConfirmData) => onSkipExercise?.(item.exercise, data),
    [onSkipExercise, item.exercise],
  );
  const handleUnskipEx = useCallback(
    () => onUnskipExercise?.(item.exercise),
    [onUnskipExercise, item.exercise],
  );
  const handleSetLogged = useCallback(
    () => onTriggerTimer(item.restSec),
    [onTriggerTimer, item.restSec],
  );

  const atCap =
    item.rir &&
    item.exercise === 'incline-db-press' &&
    [...exerciseSets, ...(lastInfo?.sets ?? [])].some(
      (s) =>
        !s.isWarmup && s.status !== 'skipped' && s.loadUnit === 'perHand' && (s.load ?? 0) >= 15,
    );
  const target = atCap ? { ...item, repMin: 12, repMax: 20 } : item;
  return (
    <ExerciseCard
      exerciseSlug={item.exercise}
      targetSets={item.sets}
      targetRepMin={target.repMin}
      targetRepMax={target.repMax}
      restSec={item.restSec}
      notes={
        item.rir
          ? [item.notes, item.perSide ? 'Per side' : '', 'RIR ' + item.rir]
              .filter(Boolean)
              .join(' · ') +
            ' · ' +
            hybridCue(target, lastInfo?.sets ?? [])
          : item.notes
      }
      sets={exerciseSets}
      lastSetsInfo={lastInfo}
      progression={progression}
      onAddSet={handleAdd}
      onUpdateSet={onUpdateSet}
      onDeleteSet={onDeleteSet}
      onSetLogged={handleSetLogged}
      status={exerciseEntry?.status ?? 'done'}
      skipReason={exerciseEntry?.skipReason}
      skipNote={exerciseEntry?.skipNote}
      onSkipExercise={handleSkipEx}
      onUnskipExercise={handleUnskipEx}
      onSkipSet={onSkipSet}
      onUnskipSet={onUnskipSet}
      alternativeSuggestion={alternativeSuggestion}
    />
  );
};
ExerciseCardItemComponent.displayName = 'ExerciseCardItem';
const ExerciseCardItem = React.memo(ExerciseCardItemComponent, (prev, next) => {
  const keys = Object.keys(next) as (keyof ExerciseCardItemProps)[];
  return (
    keys.every((key) => key === 'exerciseSets' || prev[key] === next[key]) &&
    prev.exerciseSets.length === next.exerciseSets.length &&
    prev.exerciseSets.every((set, index) => set === next.exerciseSets[index])
  );
});

// App callbacks close over the current session and canonical IDs. Keep card
// props stable while dispatching taps to the latest committed handlers.
function useCardAction<Args extends unknown[]>(handler: ((...args: Args) => void) | undefined) {
  const latest = React.useRef(handler);
  React.useLayoutEffect(() => {
    latest.current = handler;
  }, [handler]);
  return useCallback((...args: Args) => latest.current?.(...args), []);
}

const noExercises: IExercise[] = [];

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
  allExercises = noExercises,
}) => {
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [showFinishModal, setShowFinishModal] = useState(false);
  const [showSkipSessionSheet, setShowSkipSessionSheet] = useState(false);
  const [showQuickLog, setShowQuickLog] = useState(false);
  const [fatigueRating, setFatigueRating] = useState<number>(3);
  const [sessionNotes, setSessionNotes] = useState(session.notes ?? '');

  const add = useCardAction(onAddSet);
  const update = useCardAction(onUpdateSet);
  const remove = useCardAction(onDeleteSet);
  const trigger = useCardAction(onTriggerTimer);
  const skipExercise = useCardAction(onSkipExercise);
  const unskipExercise = useCardAction(onUnskipExercise);
  const skipSet = useCardAction(onSkipSet);
  const unskipSet = useCardAction(onUnskipSet);

  const setsByExercise = React.useMemo(() => {
    const groups = new Map<string, ISetLog[]>();
    for (const item of planDay.items) groups.set(item.exercise, []);
    for (const set of sets) groups.get(set.exercise)?.push(set);
    return groups;
  }, [planDay.items, sets]);

  const progressionQueries = useQueries({
    queries: planDay.items.map((item) => ({
      queryKey: ['progression', item.exercise],
      queryFn: () => api.getProgression(item.exercise),
      enabled: !planDay.program && !progressionByExercise?.[item.exercise],
      staleTime: 60 * 1000,
    })),
  });

  const targets = React.useMemo(() => planDay.items.map((i) => i.sets), [planDay.items]);
  const total = targets.reduce((a, b) => a + b, 0);
  const done = planDay.items.reduce(
    (n, i, index) =>
      n +
      Math.min(
        targets[index]!,
        (setsByExercise.get(i.exercise) ?? []).filter(
          (s) =>
            !s.deletedAt &&
            !s.isWarmup &&
            s.status !== 'skipped' &&
            s.status !== 'planned' &&
            (i.skill || s.rir != null) &&
            (s.seconds ?? s.reps ?? 0) > 0,
        ).length,
      ),
    0,
  );
  const positionKey = 'workout-position-' + session._id;
  const [position, setPosition] = React.useState(() =>
    Math.max(
      0,
      Math.min(planDay.items.length - 1, Number(sessionStorage.getItem(positionKey)) || 0),
    ),
  );
  const jump = (n: number) => {
    setPosition(n);
    sessionStorage.setItem(positionKey, String(n));
    document.getElementById('exercise-' + n)?.scrollIntoView?.({ block: 'start' });
  };
  useEffect(() => {
    if (
      position &&
      !document.getElementById('exercise-' + position)?.contains(document.activeElement)
    )
      document.getElementById('exercise-' + position)?.scrollIntoView?.({ block: 'start' });
  }, [position]);
  // Live elapsed timer
  useEffect(() => {
    const start = session.startedAt ? new Date(session.startedAt).getTime() : Date.now();
    const updateElapsed = () => {
      setElapsedSeconds(Math.max(0, Math.floor((Date.now() - start) / 1000)));
    };
    updateElapsed();
    const interval = setInterval(updateElapsed, 1000);
    return () => clearInterval(interval);
  }, [session.startedAt]);

  // Keep screen awake during session if supported (DESIGN.md)
  useEffect(() => {
    let wakeLock: WakeLockSentinel | null = null;
    if ('wakeLock' in navigator) {
      navigator.wakeLock
        .request('screen')
        .then((lock) => {
          wakeLock = lock;
        })
        .catch(() => {});
    }
    return () => {
      if (wakeLock) {
        wakeLock.release().catch(() => {});
      }
    };
  }, []);

  const finishing = React.useRef(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const handleConfirmFinish = async () => {
    if (finishing.current) return;
    finishing.current = true;
    setSaving(true);
    setFailed(false);
    try {
      await onFinishSession(fatigueRating, sessionNotes);
      setShowFinishModal(false);
    } catch {
      setFailed(true);
    } finally {
      finishing.current = false;
      setSaving(false);
    }
  };

  const handleSkipSessionConfirm = (data: SkipConfirmData) => {
    if (onSkipRestOfSession) onSkipRestOfSession(data);
    setShowSkipSessionSheet(false);
    setShowFinishModal(false);
  };

  return (
    <div className="flex flex-col gap-3 w-full max-w-xl md:max-w-4xl mx-auto pb-16">
      {/* ── Session top bar (sticky) ───────────────────────────────── */}
      <header
        className="sticky top-0 z-20 flex flex-wrap items-center justify-between pt-safe py-2.5 sm:py-3 px-1 gap-1 sm:gap-2"
        style={{
          background: 'var(--color-background)',
          borderBottom: '1px solid var(--color-border)',
        }}
      >
        {/* Back */}
        <button
          type="button"
          aria-label="Back to Today"
          onClick={onBackToToday}
          className="flex items-center gap-1 min-w-[44px] justify-center font-semibold hover:opacity-70 active:scale-95 transition-all shrink-0 px-2 sm:px-3"
          style={{
            minHeight: 'var(--tap-min)',
            color: 'var(--color-muted)',
            fontSize: 'var(--text-sm)',
            transitionDuration: 'var(--duration-fast)',
          }}
        >
          <span className="text-base">←</span>
          <span className="hidden xs:inline">Today</span>
        </button>

        {/* Plan day + elapsed */}
        <div className="flex flex-col items-center flex-1 min-w-0 px-1 text-center">
          <span
            className="font-semibold tracking-[0.08em] uppercase max-w-full"
            style={{
              fontSize: 'var(--text-overline)',
              color: 'var(--color-muted)',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {Math.floor(elapsedSeconds / 60)}:{String(elapsedSeconds % 60).padStart(2, '0')} ·{' '}
            {done}/{total} sets
          </span>
          <h2
            className="font-semibold tracking-tight max-w-full"
            style={{ fontSize: 'clamp(0.95rem, 3.5vw, 1.25rem)', color: 'var(--color-text)' }}
          >
            {planDay.name}
          </h2>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {onSkipRestOfSession && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowSkipSessionSheet(true)}
              aria-label="Skip rest of workout"
              className="text-xs px-2 sm:px-3"
            >
              <span className="hidden sm:inline">Skip Rest</span>
              <span className="sm:hidden">Skip</span>
            </Button>
          )}
          <Button
            variant="primary"
            size="sm"
            onClick={() => setShowFinishModal(true)}
            className="px-3 sm:px-4"
          >
            Finish
          </Button>
        </div>
        <div className="flex w-full items-center justify-between text-sm">
          <button className="px-2" disabled={!position} onClick={() => jump(position - 1)}>
            ‹ Previous
          </button>
          <span>
            Exercise {position + 1} of {planDay.items.length}
          </span>
          <button
            className="px-2"
            disabled={position + 1 >= planDay.items.length}
            onClick={() => jump(position + 1)}
          >
            Next ›
          </button>
        </div>
      </header>

      {/* ── Quick Log ─────────────────────────────────────────────── */}
      <div className="px-1">
        <button
          type="button"
          onClick={() => setShowQuickLog(true)}
          className="w-full font-semibold hover:opacity-80 active:opacity-60 transition-opacity"
          style={{
            minHeight: 'var(--control-height)',
            border: '1px solid var(--color-border)',
            borderRadius: 'var(--radius-md)',
            background: 'var(--color-surface)',
            color: 'var(--color-text)',
            fontSize: 'var(--text-sm)',
            transitionDuration: 'var(--duration-fast)',
          }}
        >
          Quick Log with AI
        </button>
      </div>

      {/* ── Exercise cards ────────────────────────────────────────── */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {planDay.items.map((item, idx) => {
          const exerciseSets = setsByExercise.get(item.exercise)!;
          const lastInfo = lastSetsByExercise[item.exercise] ?? null;
          const progression = planDay.program
            ? null
            : (progressionByExercise?.[item.exercise] ?? progressionQueries[idx]?.data ?? null);
          const exerciseEntry = session.exercises?.find((e) => e.exercise === item.exercise);

          return (
            <div
              key={item.exercise}
              id={'exercise-' + idx}
              className="scroll-mt-32 min-w-0"
              onFocusCapture={() => {
                sessionStorage.setItem(positionKey, String(idx));
                setPosition(idx);
              }}
            >
              <ExerciseCardItem
                item={item}
                exerciseSets={exerciseSets}
                lastInfo={lastInfo}
                progression={progression}
                exerciseEntry={exerciseEntry}
                allExercises={allExercises}
                onAddSet={add}
                onUpdateSet={update}
                onDeleteSet={remove}
                onTriggerTimer={trigger}
                onSkipExercise={onSkipExercise && skipExercise}
                onUnskipExercise={onUnskipExercise && unskipExercise}
                onSkipSet={onSkipSet && skipSet}
                onUnskipSet={onUnskipSet && unskipSet}
              />
            </div>
          );
        })}
      </div>

      {/* ── Finish session modal ───────────────────────────────────── */}
      {showFinishModal && (
        <Portal onEscape={() => !saving && setShowFinishModal(false)} trapFocus lockScroll>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="finish-modal-title"
            className="fixed inset-0 z-60 flex items-center justify-center p-4"
            style={{ background: 'rgba(0,0,0,0.6)' }}
            onClick={(e) => {
              if (!saving && e.target === e.currentTarget) setShowFinishModal(false);
            }}
          >
            <div
              className="w-full max-w-sm max-h-[90dvh] overflow-y-auto flex flex-col gap-5 pb-safe"
              style={{
                background: 'var(--color-surface-raised)',
                border: '1px solid var(--color-border)',
                borderRadius: 'var(--radius-lg)',
                padding: 'var(--space-6)',
              }}
            >
              <h3
                id="finish-modal-title"
                className="text-center font-semibold"
                style={{ fontSize: 'var(--text-h3)', color: 'var(--color-text)' }}
              >
                Complete Workout
              </h3>

              <div
                className="rounded-md p-3"
                style={{
                  background: 'var(--color-surface)',
                  border: '1px solid var(--color-border)',
                }}
              >
                <p className="text-xs font-mono uppercase tracking-wide text-muted">
                  Session recap
                </p>
                <p className="font-semibold mt-1" style={{ color: 'var(--color-text)' }}>
                  {done} of {total} planned sets logged
                </p>
                <p className="text-sm text-muted mt-1">
                  Duration {Math.floor(elapsedSeconds / 60)}:
                  {String(elapsedSeconds % 60).padStart(2, '0')}
                </p>
              </div>

              {done < total && (
                <p role="status" className="text-sm text-muted">
                  You can finish now and leave remaining sets incomplete.
                </p>
              )}
              <div className="flex flex-col gap-2">
                <label
                  className="font-semibold"
                  style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text)' }}
                >
                  Fatigue (1 = fresh, 5 = wiped out)
                </label>
                <div className="flex items-center gap-2">
                  {[1, 2, 3, 4, 5].map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setFatigueRating(lvl)}
                      aria-pressed={fatigueRating === lvl}
                      className="flex-1 flex items-center justify-center font-semibold active:scale-[0.98] transition-[transform,background,color]"
                      style={{
                        minHeight: 'var(--control-height)',
                        background:
                          fatigueRating === lvl ? 'var(--color-primary)' : 'var(--color-surface)',
                        color:
                          fatigueRating === lvl ? 'var(--color-on-primary)' : 'var(--color-text)',
                        border: '1px solid var(--color-border)',
                        borderRadius: 'var(--radius-md)',
                        fontFamily: 'var(--font-mono)',
                        fontSize: 'var(--text-h3)',
                        transitionDuration: 'var(--duration-fast)',
                      }}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>
              </div>

              {/* Session notes */}
              <div className="flex flex-col gap-1">
                <label
                  className="font-semibold"
                  style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text)' }}
                >
                  Session Notes
                </label>
                <textarea
                  value={sessionNotes}
                  onChange={(e) => setSessionNotes(e.target.value)}
                  placeholder="How did the session feel? Any PRs or tweaks?"
                  rows={3}
                  className="resize-none"
                  style={{
                    padding: 'var(--space-3) var(--space-4)',
                    background: 'var(--color-surface)',
                    border: '1px solid var(--color-border)',
                    borderRadius: 'var(--radius-md)',
                    color: 'var(--color-text)',
                    fontSize: '16px',
                    lineHeight: 1.5,
                  }}
                />
              </div>

              {/* Divider */}
              <div style={{ height: '1px', background: 'var(--color-border)' }} />

              {/* Actions */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-3">
                  <Button
                    variant="secondary"
                    size="md"
                    fullWidth
                    disabled={saving}
                    onClick={() => setShowFinishModal(false)}
                  >
                    Continue
                  </Button>
                  {failed && (
                    <p role="alert">
                      Couldn’t save on this device. Check storage and retry Save &amp; Finish.
                    </p>
                  )}
                  <Button
                    variant="primary"
                    size="md"
                    fullWidth
                    disabled={saving}
                    onClick={handleConfirmFinish}
                  >
                    Save &amp; Finish
                  </Button>
                </div>
                {onSkipRestOfSession && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowFinishModal(false);
                      setShowSkipSessionSheet(true);
                    }}
                    className="w-full font-semibold hover:opacity-70 active:opacity-50 transition-opacity"
                    style={{
                      minHeight: 'var(--tap-min)',
                      color: 'var(--color-muted)',
                      fontSize: 'var(--text-sm)',
                      transitionDuration: 'var(--duration-fast)',
                    }}
                  >
                    Or skip rest of workout instead
                  </button>
                )}
              </div>
            </div>
          </div>
        </Portal>
      )}

      {/* ── Skip session sheet ─────────────────────────────────────── */}
      <SkipBottomSheet
        isOpen={showSkipSessionSheet}
        onClose={() => setShowSkipSessionSheet(false)}
        level="session"
        title={`${planDay.key} – ${planDay.name}`}
        onConfirm={handleSkipSessionConfirm}
      />

      {/* ── Quick Log Modal ────────────────────────────────────────── */}
      <QuickLogModal
        isOpen={showQuickLog}
        onClose={() => setShowQuickLog(false)}
        onConfirmSets={(parsedSets) => {
          if (onAddParsedSets) onAddParsedSets(parsedSets);
        }}
      />
    </div>
  );
};
