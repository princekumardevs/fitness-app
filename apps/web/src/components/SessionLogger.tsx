import {
  exerciseName,
  hybridCue,
  equipmentAdvice,
  gymAdvice,
  gymUnit,
  type GymStation,
  type GymProfile,
  type EquipmentAdvice,
  type EquipmentProfile,
  type PriorWork,
} from '@fitness-app/shared';
import { GymWarmup, WarmupPreview, type LogWarmup } from './WarmupPreview.tsx';
import { ReplacementPreview, type Replace } from './ReplacementPreview.tsx';
import { createPortal } from 'react-dom';
import { exerciseTarget, nextSet, targetDetails, restCue } from '../restPreview.ts';
import { completedWork, summaryLabel, workoutSummary } from '../workoutSummary.ts';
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
import { availableAlternative, suggestExerciseAlternative } from '@fitness-app/shared';
import { ExerciseCard } from './ExerciseCard.tsx';
import { RecordList } from './RecordList.tsx';
import type { workoutRecords } from '../workoutRecords.ts';
import { CopySetDialog, type CopiedSet } from './CopySetDialog.tsx';
import { QuickLogModal } from './QuickLogModal.tsx';
import { SkipBottomSheet, type SkipConfirmData } from './SkipBottomSheet.tsx';
import { Button } from './ui/Button.tsx';
import { Portal } from './ui/Portal.tsx';
import { api } from '../api/client.ts';

interface SessionLoggerProps {
  gymProfile?: GymProfile;
  onReplace?: Replace;
  records?: ReturnType<typeof workoutRecords>;
  session: ISession;
  planDay: IPlanDay;
  sets: ISetLog[];
  lastSetsByExercise: Record<string, PriorWork>;
  profile?: EquipmentProfile;
  historyReady?: boolean;
  onLogWarmup?: LogWarmup;
  progressionByExercise?: Record<string, ProgressionSuggestion>;
  onAddSet: (exerciseSlug: string, advice?: EquipmentAdvice) => void;
  onLogCopy?: (copy: CopiedSet, onQueued: (clientId: string) => void) => Promise<void>;
  onAddParsedSets?: (sets: ParsedSetItem[]) => void;
  onUpdateSet: (clientId: string, updated: Partial<ISetLog>) => void;
  onDeleteSet: (clientId: string) => void;
  onFinishSession: (fatigue?: number, notes?: string) => void | Promise<unknown>;
  onBackToToday: () => void;
  onTriggerTimer: (restSec: number, exercise: string) => void;
  restPreview?: { sessionId: string; exercise: string; container: HTMLElement };
  onSkipRestOfSession?: (data: SkipConfirmData) => void;
  onSkipExercise?: (exerciseSlug: string, data: SkipConfirmData) => void;
  onUnskipExercise?: (exerciseSlug: string) => void;
  onSkipSet?: (clientId: string, data: SkipConfirmData) => void;
  onUnskipSet?: (clientId: string) => void;
  allExercises?: IExercise[];
}

interface ExerciseCardItemProps {
  gym: boolean;
  station?: GymStation;
  replacement?: React.ReactNode;
  advice?: EquipmentAdvice;
  profile?: EquipmentProfile;
  onLogWarmup?: LogWarmup;
  messages?: Map<string, string>;
  item: IPlanDay['items'][0];
  exerciseSets: ISetLog[];
  lastInfo: { sessionDate: string | null; sets: ISetLog[] } | null;
  progression: ProgressionSuggestion | null;
  exerciseEntry?: { status?: ExerciseStatus; skipReason?: SkipReason; skipNote?: string };
  allExercises: IExercise[];
  onAddSet: SessionLoggerProps['onAddSet'];
  onCopySet?: (source: ISetLog) => void;
  onUpdateSet: (clientId: string, updated: Partial<ISetLog>) => void;
  onDeleteSet: (clientId: string) => void;
  onTriggerTimer: SessionLoggerProps['onTriggerTimer'];
  onSkipExercise?: (exerciseSlug: string, data: SkipConfirmData) => void;
  onUnskipExercise?: (exerciseSlug: string) => void;
  onSkipSet?: (clientId: string, data: SkipConfirmData) => void;
  onUnskipSet?: (clientId: string) => void;
}

const ExerciseCardItemComponent: React.FC<ExerciseCardItemProps> = ({
  gym,
  station,
  replacement,
  advice,
  profile,
  onLogWarmup,
  messages,
  item,
  exerciseSets,
  lastInfo,
  progression,
  exerciseEntry,
  allExercises,
  onAddSet,
  onCopySet,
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
    !gym && isSkipped && exerciseEntry.skipReason === 'equipment' && allExercises.length > 0
      ? suggestExerciseAlternative(
          item.exercise,
          exerciseEntry.skipReason,
          profile
            ? allExercises.filter(
                ({ slug }) => slug === item.exercise || availableAlternative(slug, profile),
              )
            : allExercises,
        )
      : null;

  const handleAdd = useCallback(
    () => (advice ? onAddSet(item.exercise, advice) : onAddSet(item.exercise)),
    [onAddSet, item.exercise, advice],
  );
  const handleSkipEx = useCallback(
    (data: SkipConfirmData) => onSkipExercise?.(item.exercise, data),
    [onSkipExercise, item.exercise],
  );
  const handleUnskipEx = useCallback(
    () => onUnskipExercise?.(item.exercise),
    [onUnskipExercise, item.exercise],
  );
  const handleSetLogged = useCallback(
    () => onTriggerTimer(item.restSec, item.exercise),
    [onTriggerTimer, item.restSec, item.exercise],
  );

  const target = exerciseTarget(item, exerciseSets, lastInfo?.sets ?? [], gym);
  const warmups = exerciseSets.filter((s) => s.isWarmup && !s.deletedAt).length;
  return (
    <ExerciseCard
      gymStep={gym ? (station?.increment ?? null) : undefined}
      replacement={replacement}
      messages={messages}
      exerciseSlug={item.exercise}
      targetSets={item.sets}
      targetRepMin={advice?.repMin ?? target.repMin}
      targetRepMax={advice?.repMax ?? target.repMax}
      advice={advice?.message}
      warmup={
        gym
          ? onLogWarmup &&
            !exerciseSets.some((s) => !s.deletedAt && !s.isWarmup) && (
              <GymWarmup key={warmups} slug={item.exercise} count={warmups} onLog={onLogWarmup} />
            )
          : profile &&
            advice &&
            onLogWarmup && (
              <WarmupPreview
                slug={item.exercise}
                profile={profile}
                advice={advice}
                sets={exerciseSets}
                onLog={onLogWarmup}
              />
            )
      }
      restSec={item.restSec}
      notes={
        gym
          ? [
              `Target RIR ${item.rir}`,
              item.perSide
                ? `Do both sides, log once. Rest ${item.restSec}s before repeating the same side.`
                : '',
              station?.note,
            ]
              .filter(Boolean)
              .join(' · ')
          : item.rir
            ? [
                item.notes,
                item.perSide ? 'Per side' : '',
                'RIR ' + item.rir,
                advice ? '' : hybridCue(target, lastInfo?.sets ?? []),
              ]
                .filter(Boolean)
                .join(' · ')
            : item.notes
      }
      sets={exerciseSets}
      lastSetsInfo={lastInfo}
      progression={progression}
      onAddSet={handleAdd}
      onCopySet={onCopySet}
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

function RestPreview({
  gym,
  advice,
  next,
  date,
  history,
  onReview,
}: {
  gym: boolean;
  advice?: EquipmentAdvice;
  next: NonNullable<ReturnType<typeof nextSet>>;
  date: string;
  history: SessionLoggerProps['lastSetsByExercise'];
  onReview: (index?: number) => void;
}) {
  if (next.kind !== 'set') {
    return (
      <button
        type="button"
        className="w-full text-sm font-semibold"
        onClick={() => onReview(next.kind === 'remaining' ? next.index : undefined)}
      >
        {next.kind === 'remaining' ? 'Review remaining sets' : 'Review workout'}
      </button>
    );
  }
  const { item, number, rows } = next;
  const prior = history[item.exercise];
  const previousSets = prior?.sessionDate && prior.sessionDate < date ? prior.sets : [];
  const cue = restCue(item, number, rows, advice, previousSets, gym);
  const details = targetDetails(item, number, rows, previousSets, advice, gym);
  return (
    <details className="text-sm">
      <summary>
        <span>
          Next: {exerciseName(item.exercise)} · Set {number} of {item.sets}
        </span>
      </summary>
      <div className="pb-2">
        <p>
          {details.range}
          {item.rir && !item.skill && ` · RIR ${item.rir}`}
        </p>
        {details.suggestion && <p>Suggested: {details.suggestion}</p>}
        {details.result && <p className="text-muted">Last time: {details.result}</p>}
        {cue && <p className="mt-1">Coach: {cue}</p>}
      </div>
    </details>
  );
}

export const SessionLogger: React.FC<SessionLoggerProps> = ({
  gymProfile,
  onReplace,
  profile,
  historyReady,
  onLogWarmup,
  records,
  session,
  planDay,
  sets,
  lastSetsByExercise,
  progressionByExercise,
  onAddSet,
  onLogCopy,
  onAddParsedSets,
  onUpdateSet,
  onDeleteSet,
  onFinishSession,
  onBackToToday,
  onTriggerTimer,
  restPreview,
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
  const [copySource, setCopySource] = useState<ISetLog | null>(null);
  const [fatigueRating, setFatigueRating] = useState<number>(3);
  const [sessionNotes, setSessionNotes] = useState(session.notes ?? '');
  const gym = planDay.program === 'gym';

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

  const advice = React.useMemo(() => {
    const byExercise = new Map<string, EquipmentAdvice>();
    if (!profile && !gym) return byExercise;
    for (const item of planDay.items) {
      const rows = setsByExercise.get(item.exercise)!;
      const previous = lastSetsByExercise[item.exercise];
      const prior =
        historyReady && previous?.sessionDate && previous.sessionDate < session.date
          ? previous
          : undefined;
      const target = exerciseTarget(item, rows, prior?.sets ?? [], gym);
      const result = gym
        ? gymAdvice(target, gymProfile?.[item.exercise], prior, rows)
        : profile && equipmentAdvice(target, planDay.program === 'hybrid', profile, prior, rows);
      if (result) byExercise.set(item.exercise, result);
    }
    return byExercise;
  }, [
    gym,
    gymProfile,
    historyReady,
    lastSetsByExercise,
    planDay,
    profile,
    session.date,
    setsByExercise,
  ]);

  const copyItem =
    copySource && planDay.items.find((item) => item.exercise === copySource.exercise);
  const canCopy =
    copyItem &&
    copySource &&
    copySource.sessionId === session._id &&
    !session.finishedAt &&
    !session.deletedAt &&
    !session.exercises?.some((e) => e.exercise === copyItem.exercise && e.status === 'skipped') &&
    setsByExercise
      .get(copyItem.exercise)
      ?.some((row) => row.clientId === copySource.clientId && completedWork(copyItem, row));

  const restingExercise =
    restPreview?.sessionId === session._id ? restPreview?.exercise : undefined;
  const next = React.useMemo(
    () =>
      restingExercise ? nextSet(restingExercise, session, planDay.items, setsByExercise) : null,
    [restingExercise, session, planDay.items, setsByExercise],
  );

  const progressionQueries = useQueries({
    queries: planDay.items.map((item) => ({
      queryKey: ['progression', item.exercise],
      queryFn: () => api.getProgression(item.exercise),
      enabled: !planDay.program && !profile && !progressionByExercise?.[item.exercise],
      staleTime: 60 * 1000,
    })),
  });

  const targets = React.useMemo(
    () => planDay.items.map(({ exercise, sets, skill }) => ({ exercise, sets, skill })),
    [planDay.items],
  );
  const summary = React.useMemo(() => workoutSummary(targets, sets), [targets, sets]);
  const { done, total } = summary;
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
      {restPreview &&
        next &&
        createPortal(
          <RestPreview
            gym={gym}
            advice={next.kind === 'set' ? advice.get(next.item.exercise) : undefined}
            next={next}
            date={session.date}
            history={lastSetsByExercise}
            onReview={(index) => {
              if (index == null) setShowFinishModal(true);
              else {
                jump(index);
                document.getElementById('exercise-' + index)?.focus({ preventScroll: true });
              }
            }}
          />,
          restPreview.container,
        )}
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
      {gym && session.replacementAccess?.enabled === false && (
        <p className="text-sm text-muted">
          Replacements need a server with transaction support. You can still log this workout.
        </p>
      )}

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
          const previous = lastSetsByExercise[item.exercise];
          const lastInfo =
            gym &&
            (!previous?.sessionDate ||
              previous.sessionDate >= session.date ||
              !historyReady ||
              previous.sets.some(
                (s) =>
                  !s.isWarmup &&
                  (s.exercise !== item.exercise ||
                    s.loadUnit !== gymUnit(item.exercise) ||
                    s.assistance),
              ))
              ? null
              : (previous ?? null);
          const progression =
            planDay.program || profile
              ? null
              : (progressionByExercise?.[item.exercise] ?? progressionQueries[idx]?.data ?? null);
          const exerciseEntry = session.exercises?.find((e) => e.exercise === item.exercise);

          return (
            <div
              key={item.exercise}
              id={'exercise-' + idx}
              tabIndex={-1}
              className="scroll-mt-32 min-w-0"
              onFocusCapture={() => {
                sessionStorage.setItem(positionKey, String(idx));
                setPosition(idx);
              }}
            >
              <ExerciseCardItem
                gym={gym}
                station={gym ? gymProfile?.[item.exercise] : undefined}
                replacement={
                  onReplace && session.replacementAccess?.enabled ? (
                    <ReplacementPreview
                      session={session}
                      index={idx}
                      profile={profile}
                      gymProfile={gymProfile}
                      sets={sets}
                      onReplace={onReplace}
                    />
                  ) : undefined
                }
                profile={profile}
                advice={advice.get(item.exercise)}
                onLogWarmup={
                  !session.finishedAt &&
                  !session.deletedAt &&
                  session.status !== 'skipped' &&
                  session.status !== 'completed'
                    ? onLogWarmup
                    : undefined
                }
                messages={records?.inline.get(item.exercise)}
                item={item}
                exerciseSets={exerciseSets}
                lastInfo={lastInfo}
                progression={progression}
                exerciseEntry={exerciseEntry}
                allExercises={allExercises}
                onAddSet={add}
                onCopySet={onLogCopy && setCopySource}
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

      {canCopy && onLogCopy && (
        <CopySetDialog
          gym={gym}
          source={copySource}
          perSide={copyItem.perSide}
          onCancel={() => {
            setCopySource(null);
            document.getElementById('copy-' + copySource.clientId)?.focus({ preventScroll: true });
          }}
          onConfirm={(copy) =>
            onLogCopy(copy, (clientId) => {
              setCopySource(null);
              trigger(copyItem.restSec, copyItem.exercise);
              requestAnimationFrame(() => {
                const row = document.getElementById('set-' + clientId);
                row?.focus({ preventScroll: true });
                row?.scrollIntoView?.({ block: 'nearest' });
              });
            })
          }
        />
      )}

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
                  {summaryLabel(summary)}
                </p>
                <p className="text-sm text-muted mt-1">
                  Planned strength sets need RIR. Skills count without it. Extra sets count only
                  toward logged sets.
                </p>
                <p className="text-sm text-muted mt-1">
                  Duration {Math.floor(elapsedSeconds / 60)}:
                  {String(elapsedSeconds % 60).padStart(2, '0')}
                </p>
                <RecordList records={records?.recap} />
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
        gymSlugs={gym ? planDay.items.map((item) => item.exercise) : undefined}
        unavailable={session.replacements?.changes
          .flatMap((c) => [c.original, ...(c.item ? [c.item.exercise] : [])])
          .filter((slug) => !setsByExercise.has(slug))}
        isOpen={showQuickLog}
        onClose={() => setShowQuickLog(false)}
        onConfirmSets={(parsedSets) => {
          if (onAddParsedSets) onAddParsedSets(parsedSets);
        }}
      />
    </div>
  );
};
