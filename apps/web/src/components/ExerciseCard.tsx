import { exerciseName, gymLoadLabel, isSkill, timed, loadLabel } from '@fitness-app/shared';
import React, { useState, useCallback } from 'react';
import type {
  ISetLog,
  ProgressionSuggestion,
  ExerciseStatus,
  SkipReason,
  ExerciseAlternativeSuggestion,
} from '@fitness-app/shared';
import { SetRow } from './SetRow.tsx';
import { SkipBottomSheet, type SkipConfirmData, REASON_CONFIG } from './SkipBottomSheet.tsx';

interface ExerciseCardProps {
  gymStep?: number | null;
  advice?: string;
  warmup?: React.ReactNode;
  replacement?: React.ReactNode;
  messages?: Map<string, string>;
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
  onCopySet?: (source: ISetLog) => void;
  onUpdateSet: (clientId: string, updated: Partial<ISetLog>) => void;
  onDeleteSet: (clientId: string) => void;
  onSetLogged?: () => void;
  status?: ExerciseStatus;
  skipReason?: SkipReason;
  skipNote?: string;
  onSkipExercise?: (data: SkipConfirmData) => void;
  onUnskipExercise?: () => void;
  onSkipSet?: (clientId: string, data: SkipConfirmData) => void;
  onUnskipSet?: (clientId: string) => void;
  alternativeSuggestion?: ExerciseAlternativeSuggestion | null;
  onSelectAlternative?: (slug: string) => void;
}

interface SetRowItemProps {
  gymStep?: number | null;
  message?: string;
  set: ISetLog;
  onCopySet?: ExerciseCardProps['onCopySet'];
  onUpdateSet: (clientId: string, updated: Partial<ISetLog>) => void;
  onDeleteSet: (clientId: string) => void;
  onSetLogged?: () => void;
  onSkipSet: (set: ISetLog) => void;
  onUnskipSet?: (clientId: string) => void;
}

const SetRowItemComponent: React.FC<SetRowItemProps> = ({
  gymStep,
  message,
  set,
  onCopySet,
  onUpdateSet,
  onDeleteSet,
  onSetLogged,
  onSkipSet,
  onUnskipSet,
}) => {
  const handleUpdate = useCallback(
    (updated: Partial<ISetLog>) => onUpdateSet(set.clientId, updated),
    [onUpdateSet, set.clientId],
  );
  const handleDelete = useCallback(() => onDeleteSet(set.clientId), [onDeleteSet, set.clientId]);
  const handleSkip = useCallback(() => onSkipSet(set), [onSkipSet, set]);
  const handleUnskip = useCallback(() => onUnskipSet?.(set.clientId), [onUnskipSet, set.clientId]);

  return (
    <SetRow
      gymStep={gymStep}
      recordMessage={message}
      set={set}
      onCopy={onCopySet}
      onUpdate={handleUpdate}
      onDelete={handleDelete}
      onLogged={onSetLogged}
      onSkip={handleSkip}
      onUnskip={handleUnskip}
    />
  );
};
SetRowItemComponent.displayName = 'SetRowItem';
const SetRowItem = React.memo(SetRowItemComponent);

const ExerciseCardComponent: React.FC<ExerciseCardProps> = ({
  advice,
  gymStep,
  warmup,
  replacement,
  messages,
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
  onCopySet,
  onUpdateSet,
  onDeleteSet,
  onSetLogged,
  status = 'done',
  skipReason,
  skipNote,
  onSkipExercise,
  onUnskipExercise,
  onSkipSet,
  onUnskipSet,
  alternativeSuggestion,
  onSelectAlternative,
}) => {
  const [showExerciseSkipSheet, setShowExerciseSkipSheet] = useState(false);
  const [targetSetForSkip, setTargetSetForSkip] = useState<ISetLog | null>(null);

  const title = exerciseName(exerciseSlug);
  const isExerciseSkipped = status === 'skipped';
  const reasonConfig = skipReason ? REASON_CONFIG[skipReason] : null;

  // Format last session's numbers: e.g. "12.5kg × 15, 14, 13 @ RIR 1"
  let lastSessionSummary = 'No prior session';
  const setsToShow = lastSetsInfo?.sets.filter((s) => !s.isWarmup) ?? [];
  if (setsToShow.length > 0) {
    const sameLoad = setsToShow.every(
      (s) => s.load === setsToShow[0]?.load && s.loadUnit === setsToShow[0]?.loadUnit,
    );
    const rirStr =
      gymStep !== undefined && setsToShow.some((s) => s.rir != null)
        ? ` · RIR ${setsToShow.map((s) => s.rir ?? '—').join(', ')}`
        : setsToShow[0]?.rir !== undefined
          ? ` @ RIR ${setsToShow[0].rir}`
          : '';

    if (sameLoad) {
      const loadVal = setsToShow[0]?.load;
      const loadStr =
        loadVal != null && (loadVal > 0 || gymStep !== undefined)
          ? `${loadVal}kg`
          : loadVal === 0
            ? 'BW'
            : '';
      const repsSummary = setsToShow.map((s) => s.reps ?? '-').join(', ');
      lastSessionSummary = loadStr
        ? `${loadStr} × ${repsSummary}${rirStr}`
        : `${repsSummary} reps${rirStr}`;
      if (loadVal)
        lastSessionSummary +=
          ' · ' +
          (gymStep !== undefined
            ? gymLoadLabel(exerciseSlug)
            : loadLabel(exerciseSlug, setsToShow[0]?.loadUnit ?? '').replace(/^kg /, ''));
    } else {
      lastSessionSummary =
        setsToShow
          .map((s) => {
            const lStr =
              s.load != null && (s.load > 0 || gymStep !== undefined)
                ? `${s.load} ${gymStep !== undefined ? gymLoadLabel(exerciseSlug) : loadLabel(exerciseSlug, s.loadUnit)}`
                : s.load === 0
                  ? 'BW'
                  : '';
            return lStr ? `${lStr} × ${s.reps ?? '-'}` : `${s.reps ?? '-'}`;
          })
          .join(', ') + rirStr;
    }
  }

  if (setsToShow.length) {
    if (isSkill(exerciseSlug))
      lastSessionSummary = setsToShow
        .map(
          (s) =>
            (timed(exerciseSlug) ? (s.seconds ?? '—') + 's' : (s.reps ?? '—') + ' reps') +
            ' ' +
            (s.assistance ?? ''),
        )
        .join(', ');
  }
  const handleExerciseSkipConfirm = (data: SkipConfirmData) => {
    if (onSkipExercise) {
      onSkipExercise(data);
    }
    setShowExerciseSkipSheet(false);
  };

  const handleSetSkipConfirm = (data: SkipConfirmData) => {
    if (targetSetForSkip && onSkipSet) {
      onSkipSet(targetSetForSkip.clientId, data);
    }
    setTargetSetForSkip(null);
  };

  return (
    <article
      data-testid={`exercise-card-${exerciseSlug}`}
      className="flex flex-col gap-3 p-3 sm:p-4 rounded-lg border transition-[transform,opacity]"
      style={{
        background: 'var(--color-surface)',
        borderColor: isExerciseSkipped ? 'var(--color-border)' : 'var(--color-border)',
        borderStyle: isExerciseSkipped ? 'dashed' : 'solid',
        opacity: isExerciseSkipped ? 0.8 : 1,
        transitionDuration: 'var(--duration-fast)',
      }}
    >
      {/* Exercise Card Header */}
      <div
        className="flex flex-col gap-1.5 pb-3"
        style={{ borderBottom: '1px solid var(--color-border)' }}
      >
        <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <h3
              className="font-semibold tracking-tight text-lg leading-tight"
              style={{ color: 'var(--color-text)' }}
            >
              {title}
            </h3>
            {isExerciseSkipped && (
              <span
                className="inline-flex items-center gap-1 font-semibold px-2 py-0.5 rounded-sm shrink-0"
                style={{
                  border: '1px dashed var(--color-border)',
                  color: 'var(--color-muted)',
                  fontSize: 'var(--text-overline)',
                  letterSpacing: '0.08em',
                  textTransform: 'uppercase',
                }}
              >
                <span>Skipped ({reasonConfig?.label ?? skipReason ?? 'Skipped'})</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span
              className="font-semibold px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-sm tabular-nums text-xs sm:text-sm"
              style={{
                fontFamily: 'var(--font-mono)',
                color: 'var(--color-muted)',
                background: 'var(--color-surface-raised)',
                border: '1px solid var(--color-border)',
              }}
            >
              {restSec}s rest
            </span>

            {isExerciseSkipped
              ? onUnskipExercise && (
                  <button
                    type="button"
                    onClick={onUnskipExercise}
                    aria-label={`Undo skip for ${title}`}
                    className="min-h-[var(--tap-min)] px-2.5 sm:px-3 py-1 font-semibold rounded-md border hover:opacity-80 active:scale-95 transition-all text-xs sm:text-sm"
                    style={{
                      background: 'var(--color-surface-raised)',
                      borderColor: 'var(--color-border)',
                      color: 'var(--color-text)',
                      transitionDuration: 'var(--duration-fast)',
                    }}
                  >
                    Undo
                  </button>
                )
              : onSkipExercise && (
                  <button
                    type="button"
                    onClick={() => setShowExerciseSkipSheet(true)}
                    aria-label={`Skip ${title}`}
                    className="min-h-[var(--tap-min)] px-2 sm:px-2.5 py-1 font-semibold rounded-md hover:opacity-80 active:scale-95 transition-all text-xs sm:text-sm"
                    style={{
                      color: 'var(--color-muted)',
                      transitionDuration: 'var(--duration-fast)',
                    }}
                  >
                    Skip
                  </button>
                )}
          </div>
        </div>

        {/* Skipped Note display */}
        {isExerciseSkipped && skipNote && (
          <p
            className="italic px-2.5 py-1 rounded-md"
            style={{
              fontSize: 'var(--text-sm)',
              color: 'var(--color-muted)',
              background: 'var(--color-surface-raised)',
              border: '1px solid var(--color-border)',
            }}
          >
            Note: &ldquo;{skipNote}&rdquo;
          </p>
        )}

        {/* Target sets & reps */}
        <div
          className="flex items-center justify-between"
          style={{ fontSize: 'var(--text-sm)', color: 'var(--color-muted)' }}
        >
          <span>
            Target:{' '}
            <strong style={{ color: 'var(--color-text)', fontWeight: 600 }}>
              {targetSets} sets
            </strong>{' '}
            × {targetRepMin}–{targetRepMax} {timed(exerciseSlug) ? 'seconds' : 'reps'}
          </span>
        </div>

        {/* Last session numbers */}
        <div
          className="flex flex-wrap gap-1 items-center justify-between py-1"
          style={{
            fontSize: 'var(--text-sm)',
            color: 'var(--color-text)',
          }}
        >
          <div className="flex items-center gap-2">
            <span
              className="font-semibold uppercase tracking-wider"
              style={{ fontSize: 'var(--text-overline)', color: 'var(--color-muted)' }}
            >
              Last
            </span>
            <span className="tabular-nums" style={{ fontFamily: 'var(--font-mono)' }}>
              {lastSessionSummary}
            </span>
          </div>
          {lastSetsInfo?.sessionDate && (
            <span
              className="tabular-nums"
              style={{
                fontSize: 'var(--text-sm)',
                color: 'var(--color-muted)',
                fontFamily: 'var(--font-mono)',
              }}
            >
              {lastSetsInfo.sessionDate}
            </span>
          )}
        </div>

        {/* Alternative Exercise Suggestion */}
        {isExerciseSkipped && alternativeSuggestion && (
          <div
            role="region"
            aria-label="Suggested alternatives"
            className="flex flex-col gap-2 p-3 rounded-md mt-2"
            style={{
              background: 'var(--color-surface-raised)',
              border: '1px solid var(--color-border)',
              color: 'var(--color-text)',
            }}
          >
            <div
              className="flex items-center gap-1.5 font-semibold"
              style={{ fontSize: 'var(--text-sm)' }}
            >
              <span>{alternativeSuggestion.message}</span>
            </div>
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {alternativeSuggestion.suggestedExercises.map((alt) =>
                onSelectAlternative ? (
                  <button
                    key={alt.slug}
                    type="button"
                    onClick={() => onSelectAlternative?.(alt.slug)}
                    className="min-h-[var(--tap-min)] px-3 py-1 rounded-md border font-semibold transition-opacity flex items-center gap-1.5 active:scale-98"
                    style={{
                      fontSize: 'var(--text-sm)',
                      background: 'var(--color-surface)',
                      borderColor: 'var(--color-border)',
                      color: 'var(--color-text)',
                      transitionDuration: 'var(--duration-fast)',
                    }}
                  >
                    <span className="capitalize">{alt.name}</span>
                  </button>
                ) : (
                  <span key={alt.slug} className="text-sm font-semibold">
                    {alt.name}
                  </span>
                ),
              )}
            </div>
          </div>
        )}

        {/* Suggestion line */}
        {replacement}
        {advice && !isExerciseSkipped && (
          <p className="text-sm rounded-md bg-surface-raised p-2">
            <strong>Suggested: </strong>
            {advice}
          </p>
        )}
        {progression && !isExerciseSkipped && (
          <div
            role="status"
            className="flex flex-col gap-1 p-2 rounded-md"
            style={{
              fontSize: 'var(--text-sm)',
              background: 'var(--color-surface-raised)',
              border: '1px solid var(--color-border)',
              color: 'var(--color-text)',
            }}
          >
            <div
              className="flex items-center gap-1.5 font-semibold"
              style={{ fontSize: 'var(--text-sm)' }}
            >
              {progression.action === 'non_load_progression' ? (
                <span>Variation / Intensity Technique</span>
              ) : progression.action === 'initial' ? (
                <span>First session</span>
              ) : (
                <span>
                  Target:{' '}
                  {progression.suggestedLoad !== undefined
                    ? `${progression.suggestedLoad}kg × `
                    : ''}
                  {progression.suggestedRepsMin === progression.suggestedRepsMax
                    ? `${progression.suggestedRepsMin} reps`
                    : `${progression.suggestedRepsMin}–${progression.suggestedRepsMax} reps`}
                </span>
              )}
            </div>
            <p
              className="leading-relaxed"
              style={{ fontSize: 'var(--text-sm)', color: 'var(--color-muted)' }}
            >
              {progression.reason}
            </p>
          </div>
        )}

        {notes && (
          <p
            className="italic mt-0.5 break-words"
            style={{ fontSize: 'var(--text-sm)', color: 'var(--color-muted)' }}
          >
            {notes}
          </p>
        )}
      </div>

      {/* Set rows */}
      {!isExerciseSkipped && (
        <>
          {warmup}
          <div className="flex flex-col gap-2.5">
            {sets.map((set) => (
              <SetRowItem
                gymStep={gymStep}
                message={messages?.get(set.clientId)}
                key={set.clientId}
                set={set}
                onCopySet={onCopySet}
                onUpdateSet={onUpdateSet}
                onDeleteSet={onDeleteSet}
                onSetLogged={onSetLogged}
                onSkipSet={setTargetSetForSkip}
                onUnskipSet={onUnskipSet}
              />
            ))}
          </div>

          {/* Add Set Button */}
          <button
            type="button"
            onClick={onAddSet}
            className="w-full min-h-[var(--tap-min)] py-2.5 px-3 rounded-md border font-semibold transition-opacity flex items-center justify-center gap-1.5 select-none active:scale-[0.99]"
            style={{
              fontSize: 'var(--text-sm)',
              background: 'var(--color-primary)',
              borderColor: 'var(--color-primary)',
              color: 'var(--color-on-primary)',
              transitionDuration: 'var(--duration-fast)',
            }}
          >
            <span className="font-bold text-base leading-none">+</span>
            <span>Add Set</span>
          </button>
        </>
      )}

      {/* Exercise Level Skip Bottom Sheet */}
      <SkipBottomSheet
        isOpen={showExerciseSkipSheet}
        onClose={() => setShowExerciseSkipSheet(false)}
        level="exercise"
        title={title}
        onConfirm={handleExerciseSkipConfirm}
      />

      {/* Set Level Skip Bottom Sheet */}
      <SkipBottomSheet
        isOpen={Boolean(targetSetForSkip)}
        onClose={() => setTargetSetForSkip(null)}
        level="set"
        title={`${title} – Set ${targetSetForSkip?.setIndex ?? ''}`}
        onConfirm={handleSetSkipConfirm}
      />
    </article>
  );
};

ExerciseCardComponent.displayName = 'ExerciseCard';
export const ExerciseCard = React.memo(ExerciseCardComponent);
