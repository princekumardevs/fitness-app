import React, { useMemo, useState } from 'react';
import type { SessionDetailResponse } from '../api/client.ts';
import type { IPlanDay, ISetLog } from '@fitness-app/shared';
import {
  timed,
  performedPlan,
  exerciseName,
  gymExercise,
  gymLoadLabel,
  loadLabel,
  isHardSet,
  isValidWorkingSet,
  isSkill,
  getTodayDateIST,
} from '@fitness-app/shared';
import { Card, CardSkeleton, Button } from './ui/index.ts';
import { SetRow } from './SetRow.tsx';
import { SkipBottomSheet, type SkipConfirmData, REASON_CONFIG } from './SkipBottomSheet.tsx';

export interface SessionDetailViewProps {
  session: SessionDetailResponse | null;
  planDays: IPlanDay[];
  exercises?: Array<{ slug: string; name: string }>;
  isLoading?: boolean;
  onBack: () => void;
  onDuplicate?: (sessionId: string) => void;
  onEdit?: (sessionId: string) => void;
  onDelete?: (sessionId: string) => void;
  /** Called when the user saves header edits (date, planDayKey, notes, fatigue) */
  onUpdateSession?: (sessionId: string, data: Partial<SessionDetailResponse>) => void;
  /** Called when the user clicks "+ Add Set" for an exercise slug */
  onAddSet?: (exerciseSlug: string) => void;
  /** Called when the user updates a field on a set */
  onUpdateSet?: (setId: string, data: Partial<ISetLog>) => void;
  /** Called when the user deletes a set */
  onDeleteSet?: (setId: string) => void;
  /** Called when the user moves a set up or down — receives (exerciseSlug, newOrderedSetIds) */
  onReorderSets?: (exerciseSlug: string, orderedSetIds: string[]) => void;
  /** Called when the user confirms adding a new exercise to the session */
  onAddExercise?: (exerciseSlug: string) => void;
  /** Called to unskip a session */
  onUndoSkipSession?: (sessionId: string) => void;
  /** Called to skip an exercise */
  onSkipExercise?: (exerciseSlug: string, data: SkipConfirmData) => void;
  /** Called to unskip an exercise */
  onUnskipExercise?: (exerciseSlug: string) => void;
  /** Called to skip a set */
  onSkipSet?: (setId: string, data: SkipConfirmData) => void;
  /** Called to unskip a set */
  onUnskipSet?: (setId: string) => void;
}

function formatDateFull(dateStr?: string): string {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  if (parts.length < 3) return dateStr;
  const year = parseInt(parts[0] ?? '2026', 10);
  const month = parseInt(parts[1] ?? '1', 10) - 1;
  const day = parseInt(parts[2] ?? '1', 10);
  const d = new Date(year, month, day);
  return d.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function getFatigueLabel(level?: number): string {
  switch (level) {
    case 1:
      return 'Fresh & energized';
    case 2:
      return 'Light fatigue';
    case 3:
      return 'Moderate';
    case 4:
      return 'High fatigue';
    case 5:
      return 'Exhausted';
    default:
      return 'Not recorded';
  }
}

const FATIGUE_LEVELS = [1, 2, 3, 4, 5] as const;

// ─── Header Edit Form ────────────────────────────────────────────────────────

interface HeaderEditFormProps {
  session: SessionDetailResponse;
  planDays: IPlanDay[];
  onSave: (data: {
    date: string;
    planDayKey: string;
    notes: string;
    fatigue: number | undefined;
  }) => void;
  onCancel: () => void;
}

const HeaderEditForm: React.FC<HeaderEditFormProps> = ({ session, planDays, onSave, onCancel }) => {
  const today = getTodayDateIST();
  const [date, setDate] = useState(session.date ?? '');
  const [planDayKey, setPlanDayKey] = useState(session.planDayKey ?? '');
  const [notes, setNotes] = useState(session.notes ?? '');
  const [fatigue, setFatigue] = useState<number | undefined>(session.fatigue);
  const [error, setError] = useState('');

  const handleSave = () => {
    if (date > today) {
      setError('Session date cannot be in the future');
      return;
    }
    setError('');
    onSave({ date, planDayKey, notes, fatigue });
  };

  return (
    <div className="flex flex-col gap-3.5">
      {error && (
        <div
          className="p-2.5 rounded-md font-semibold text-xs leading-relaxed"
          style={{
            background: 'var(--color-surface)',
            border: '1px solid var(--color-danger)',
            color: 'var(--color-danger)',
          }}
        >
          {error}
        </div>
      )}

      {/* Date */}
      <div className="flex flex-col gap-1">
        <label
          htmlFor="edit-session-date"
          className="text-xs font-semibold text-[var(--color-muted)]"
        >
          Workout Date
        </label>
        <input
          id="edit-session-date"
          type="date"
          value={date}
          onChange={(e) => {
            setDate(e.target.value);
            setError('');
          }}
          className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-md px-3 py-2 text-[var(--color-text)] font-semibold min-h-[44px] focus:outline-none text-sm"
        />
      </div>

      {/* Plan Day chips */}
      <div className="flex flex-col gap-1">
        <span className="text-xs font-semibold text-[var(--color-muted)]">Plan Day</span>
        <div className="flex flex-wrap gap-2">
          {planDays.map((pd) => (
            <button
              key={pd.key}
              type="button"
              onClick={() => setPlanDayKey(pd.key)}
              className={`px-3 py-1.5 rounded-md text-xs font-bold min-h-[44px] border transition-all duration-150 ${
                planDayKey === pd.key
                  ? 'bg-[var(--color-primary)] border-[var(--color-primary)] text-[var(--color-on-primary)]'
                  : 'bg-[var(--color-surface)] border-[var(--color-border)] text-[var(--color-muted)] hover:opacity-80'
              }`}
            >
              {pd.key} · {pd.name}
            </button>
          ))}
        </div>
      </div>

      {/* Fatigue */}
      <div className="flex flex-col gap-1">
        <span className="text-xs font-semibold text-[var(--color-muted)]">Fatigue (1–5)</span>
        <div className="flex gap-2">
          {FATIGUE_LEVELS.map((lvl) => (
            <button
              key={lvl}
              type="button"
              aria-label={String(lvl)}
              onClick={() => setFatigue(fatigue === lvl ? undefined : lvl)}
              className={`flex-1 py-2 text-xs font-bold font-mono rounded-md min-h-[44px] border transition-all duration-150 ${
                fatigue === lvl
                  ? 'bg-[var(--color-primary)] text-[var(--color-on-primary)] border-[var(--color-primary)]'
                  : 'bg-[var(--color-surface)] text-[var(--color-muted)] border-[var(--color-border)] hover:opacity-80'
              }`}
            >
              {lvl}
            </button>
          ))}
        </div>
      </div>

      {/* Notes */}
      <div className="flex flex-col gap-1">
        <label
          htmlFor="edit-session-notes"
          className="text-xs font-semibold text-[var(--color-muted)]"
        >
          Notes
        </label>
        <textarea
          id="edit-session-notes"
          rows={2}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Workout notes..."
          className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-md p-3 text-[var(--color-text)] font-sans font-medium text-xs placeholder-[var(--color-muted)] focus:outline-none resize-none"
          style={{ fontFamily: 'var(--font-text)' }}
        />
      </div>

      {/* Actions */}
      <div
        className="flex items-center justify-end gap-2.5 pt-1 border-t"
        style={{ borderColor: 'var(--color-border)' }}
      >
        <Button variant="ghost" size="sm" onClick={onCancel} className="min-h-[44px]">
          Cancel
        </Button>
        <Button variant="primary" size="sm" onClick={handleSave} className="min-h-[44px]">
          Save Changes
        </Button>
      </div>
    </div>
  );
};

// ─── Add Exercise Picker ─────────────────────────────────────────────────────

interface AddExercisePickerProps {
  exercises: Array<{ slug: string; name: string }>;
  usedSlugs: Set<string>;
  onConfirm: (slug: string) => void;
  onCancel: () => void;
}

const AddExercisePicker: React.FC<AddExercisePickerProps> = ({
  exercises,
  usedSlugs,
  onConfirm,
  onCancel,
}) => {
  const available = exercises.filter((ex) => !usedSlugs.has(ex.slug));
  const [selected, setSelected] = useState(available[0]?.slug ?? '');

  return (
    <div className="flex flex-col gap-3 pt-2">
      <div className="flex flex-col gap-1">
        <label
          htmlFor="add-exercise-select"
          className="text-xs font-semibold"
          style={{ color: 'var(--color-muted)' }}
        >
          Select exercise to add
        </label>
        <select
          id="add-exercise-select"
          value={selected}
          onChange={(e) => setSelected(e.target.value)}
          className="rounded-md px-3 py-2 font-semibold min-h-[44px] focus:outline-none text-sm"
          style={{
            background: 'var(--color-surface)',
            border: '1px solid var(--color-border)',
            color: 'var(--color-text)',
          }}
        >
          {available.map((ex) => (
            <option key={ex.slug} value={ex.slug}>
              {ex.name}
            </option>
          ))}
          {available.length === 0 && (
            <option value="" disabled>
              All exercises already added
            </option>
          )}
        </select>
      </div>
      <div className="flex gap-2 justify-end">
        <Button variant="ghost" size="sm" onClick={onCancel} className="min-h-[44px]">
          Cancel
        </Button>
        <Button
          variant="primary"
          size="sm"
          aria-label="Confirm add exercise"
          disabled={!selected}
          onClick={() => {
            if (selected) onConfirm(selected);
          }}
          className="min-h-[44px]"
        >
          + Add to Session
        </Button>
      </div>
    </div>
  );
};

// ─── Main Component ───────────────────────────────────────────────────────────

export const SessionDetailView: React.FC<SessionDetailViewProps> = ({
  session,
  planDays,
  exercises = [],
  isLoading = false,
  onBack,
  onDuplicate,
  onEdit,
  onDelete,
  onUpdateSession,
  onAddSet,
  onUpdateSet,
  onDeleteSet,
  onReorderSets,
  onAddExercise,
  onUndoSkipSession,
  onSkipExercise,
  onUnskipExercise,
  onSkipSet,
  onUnskipSet,
}) => {
  const [template, setTemplate] = useState(false);
  const [isEditingHeader, setIsEditingHeader] = useState(false);
  const [showAddExercise, setShowAddExercise] = useState(false);
  const [skipTarget, setSkipTarget] = useState<{
    level: 'exercise' | 'set';
    id: string;
    title: string;
  } | null>(null);

  // Plan day name lookup
  const planDayName = useMemo(() => {
    if (!session) return '';
    const match = planDays.find((p) => p.key === session.planDayKey);
    return session.prescription?.name ?? match?.name ?? session.planDayKey;
  }, [session, planDays]);

  // Exercise name lookup
  const exerciseNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const ex of exercises) {
      map.set(ex.slug, ex.name);
    }
    return map;
  }, [exercises]);

  // Group current sets by exercise slug (excluding soft-deleted)
  const [expanded, setExpanded] = useState(false);
  const groupedSets = useMemo(() => {
    if (!session?.sets) return [];
    const map = new Map<string, ISetLog[]>();
    for (const s of session.sets) {
      if (s.deletedAt) continue;
      let list = map.get(s.exercise);
      if (!list) {
        list = [];
        map.set(s.exercise, list);
      }
      list.push(s);
    }
    const order = new Map(performedPlan(session)?.items.map((i, n) => [i.exercise, n]));
    return Array.from(map.entries())
      .sort(([a], [b]) => (order.get(a) ?? Infinity) - (order.get(b) ?? Infinity))
      .map(([exerciseSlug, sets]) => ({
        exerciseSlug,
        sets: sets.sort((a, b) => (a.order ?? a.setIndex) - (b.order ?? b.setIndex)),
      }));
  }, [session]);

  // Comparison metrics vs previous session of same plan day
  const comparison = useMemo(() => {
    if (
      !session?.previousSession ||
      session.status === 'skipped' ||
      session.status === 'planned' ||
      (!session.finishedAt && session.status !== 'completed') ||
      session.previousSession.status === 'skipped' ||
      session.previousSession.status === 'planned' ||
      (!session.previousSession.finishedAt && session.previousSession.status !== 'completed')
    )
      return null;
    const prev = session.previousSession;

    const currentHardSets = session.sets.filter(isHardSet);
    const prevHardSets = (prev.sets ?? []).filter(isHardSet);
    const hardSetsDiff = currentHardSets.length - prevHardSets.length;

    const units = new Set(
      [...currentHardSets, ...prevHardSets].filter((s) => s.load).map((s) => s.loadUnit),
    );
    const volume = (sets: ISetLog[]) =>
      sets.reduce((sum, s) => sum + (s.load ?? 0) * (s.reps ?? 0), 0);
    const sameMovements =
      session.prescription?.program !== 'gym' ||
      (currentHardSets.every((a) => prevHardSets.some((b) => a.exercise === b.exercise)) &&
        prevHardSets.every((a) => currentHardSets.some((b) => a.exercise === b.exercise)));
    const volumeDiff =
      !sameMovements || units.size > 1 || Array.from(units).some((u) => !u)
        ? null
        : Math.round(volume(currentHardSets) - volume(prevHardSets));
    const volumeUnit = units.has('perHand') ? 'kg / hand' : 'kg total';

    let currentDuration: number | null = null;
    if (session.startedAt && session.finishedAt) {
      currentDuration = Math.round(
        (new Date(session.finishedAt).getTime() - new Date(session.startedAt).getTime()) / 60000,
      );
    }

    let prevDuration: number | null = null;
    if (prev.startedAt && prev.finishedAt) {
      prevDuration = Math.round(
        (new Date(prev.finishedAt).getTime() - new Date(prev.startedAt).getTime()) / 60000,
      );
    }

    const durationDiff =
      currentDuration != null && prevDuration != null ? currentDuration - prevDuration : null;

    const fatigueDiff =
      session.fatigue != null && prev.fatigue != null ? session.fatigue - prev.fatigue : null;

    const exerciseDeltas = groupedSets.map((grp) => {
      const curTopSet = grp.sets
        .filter((s) => isValidWorkingSet(s) && !isSkill(s.exercise) && (s.load ?? 0) > 0)
        .sort((a, b) => (b.load ?? 0) - (a.load ?? 0))[0];

      const prevSetsForEx = (prev.sets ?? []).filter(
        (s) =>
          s.exercise === grp.exerciseSlug &&
          s.loadUnit === curTopSet?.loadUnit &&
          isValidWorkingSet(s) &&
          !isSkill(s.exercise) &&
          (s.load ?? 0) > 0,
      );
      const prevTopSet = prevSetsForEx.sort((a, b) => (b.load ?? 0) - (a.load ?? 0))[0];

      let deltaText = '';
      if (curTopSet && prevTopSet) {
        const loadDiff = (curTopSet.load ?? 0) - (prevTopSet.load ?? 0);
        if (loadDiff > 0) deltaText = `+${loadDiff}kg top load`;
        else if (loadDiff < 0) deltaText = `${loadDiff}kg top load`;
        else {
          const repsDiff = (curTopSet.reps ?? 0) - (prevTopSet.reps ?? 0);
          if (repsDiff > 0) deltaText = `+${repsDiff} reps at same load`;
          else if (repsDiff < 0) deltaText = `${repsDiff} reps`;
          else deltaText = 'Matched prior session';
        }
      } else if (curTopSet && !prevTopSet) {
        deltaText = 'New exercise added';
      }

      return {
        exerciseSlug: grp.exerciseSlug,
        exerciseName: exerciseNameMap.get(grp.exerciseSlug) ?? grp.exerciseSlug,
        deltaText,
        curTopSet,
        prevTopSet,
      };
    });

    return {
      prevDate: formatDateFull(prev.date),
      currentHardSetsCount: currentHardSets.length,
      prevHardSetsCount: prevHardSets.length,
      hardSetsDiff,
      volumeDiff,
      volumeUnit,
      durationDiff,
      fatigueDiff,
      exerciseDeltas,
    };
  }, [session, groupedSets, exerciseNameMap]);

  if (isLoading) {
    return (
      <div className="flex flex-col gap-3 w-full max-w-xl mx-auto">
        <CardSkeleton className="h-20" />
        <CardSkeleton className="h-36" />
        <CardSkeleton className="h-48" />
        <CardSkeleton className="h-64" />
      </div>
    );
  }

  if (!session) {
    return (
      <div className="flex flex-col items-center justify-center p-8 text-center gap-4 max-w-md mx-auto pt-12">
        <h2 className="text-lg font-bold" style={{ color: 'var(--color-text)' }}>
          Workout session not found
        </h2>
        <Button variant="ghost" onClick={onBack} className="min-h-[44px]">
          ← Back to History
        </Button>
      </div>
    );
  }

  const durationMin =
    session.startedAt && session.finishedAt
      ? Math.round(
          (new Date(session.finishedAt).getTime() - new Date(session.startedAt).getTime()) / 60000,
        )
      : null;

  const usedSlugs = new Set(groupedSets.map((g) => g.exerciseSlug));
  const performed = performedPlan(session);
  for (const change of session.replacements?.changes ?? []) {
    if (change.item && !performed?.items.some((i) => i.exercise === change.item!.exercise))
      usedSlugs.add(change.item.exercise);
  }
  const choices =
    performed?.items.flatMap((item, index) => {
      const original = session.prescription?.items[index];
      if (!original || original.exercise === item.exercise) return [];
      usedSlugs.add(original.exercise);
      return [{ item, original }];
    }) ?? [];

  const handleHeaderSave = (data: {
    date: string;
    planDayKey: string;
    notes: string;
    fatigue: number | undefined;
  }) => {
    if (session._id && onUpdateSession) {
      onUpdateSession(session._id, {
        date: data.date,
        planDayKey: data.planDayKey,
        notes: data.notes,
        fatigue: data.fatigue,
      });
    }
    setIsEditingHeader(false);
  };

  return (
    <div className="flex flex-col gap-3 w-full max-w-xl mx-auto">
      {/* Top Navigation Bar */}
      <header
        className="flex items-center justify-between gap-3 border-b pb-3"
        style={{ borderColor: 'var(--color-border)' }}
      >
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to History"
          className="text-xs font-bold min-h-[44px] px-2.5 rounded-md hover:opacity-70 transition-opacity flex items-center gap-1.5 active:scale-95"
          style={{ color: 'var(--color-muted)', transitionDuration: 'var(--duration-fast)' }}
        >
          <span className="text-sm">←</span>
          <span>History</span>
        </button>

        <div className="flex items-center gap-2">
          {session.editedAt && (
            <span
              className="px-2 py-0.5 rounded-sm font-semibold uppercase tracking-[0.08em]"
              style={{
                fontSize: 'var(--text-overline)',
                background: 'var(--color-surface-raised)',
                border: '1px solid var(--color-border)',
                color: 'var(--color-muted)',
              }}
            >
              Edited
            </span>
          )}
          {durationMin != null && durationMin > 0 && (
            <span
              className="px-2 py-0.5 rounded-sm font-semibold tabular-nums"
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: 'var(--text-sm)',
                background: 'var(--color-surface-raised)',
                border: '1px solid var(--color-border)',
                color: 'var(--color-text)',
              }}
            >
              {durationMin}m
            </span>
          )}
        </div>
      </header>

      {/* Main Session Title Card */}
      <Card className="flex flex-col gap-3 p-4 sm:p-5">
        {durationMin != null &&
          (durationMin > 240 || durationMin < 0 || session.sets.length > durationMin * 2) && (
            <p role="alert">
              Review duration · {durationMin} min · {session.sets.length}{' '}
              {session.sets.length === 1 ? 'set' : 'sets'}
            </p>
          )}
        {isEditingHeader && onDelete && session._id && (
          <Button variant="danger" onClick={() => onDelete(session._id!)}>
            Delete
          </Button>
        )}
        {isEditingHeader ? (
          <HeaderEditForm
            session={session}
            planDays={planDays}
            onSave={handleHeaderSave}
            onCancel={() => setIsEditingHeader(false)}
          />
        ) : (
          <>
            <div className="flex items-start justify-between gap-2">
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-2">
                  <span
                    className="px-2 py-0.5 rounded-sm font-semibold uppercase"
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: 'var(--text-overline)',
                      background: 'var(--color-surface-raised)',
                      border: '1px solid var(--color-border)',
                      color: 'var(--color-text)',
                    }}
                  >
                    {session.planDayKey}
                  </span>
                  <h1
                    className="text-lg sm:text-xl font-bold tracking-tight"
                    style={{ color: 'var(--color-text)' }}
                  >
                    {planDayName}
                  </h1>
                </div>
                <span className="text-xs" style={{ color: 'var(--color-muted)' }}>
                  {formatDateFull(session.date)}
                </span>
              </div>
            </div>

            {/* Skipped Session Banner */}
            {session.status === 'skipped' && (
              <div
                data-testid="session-detail-skip-banner"
                className="flex items-center justify-between gap-3 p-3 rounded-md"
                style={{
                  background: 'var(--color-surface-raised)',
                  border: '1px dashed var(--color-border)',
                  color: 'var(--color-text)',
                }}
              >
                <div className="flex items-center gap-2">
                  <div className="flex flex-col">
                    <span className="text-xs font-semibold">
                      Workout Skipped:{' '}
                      {session.skipReason
                        ? (REASON_CONFIG[session.skipReason]?.label ?? session.skipReason)
                        : 'Skipped'}
                    </span>
                    {session.skipNote && (
                      <span className="text-[11px] italic" style={{ color: 'var(--color-muted)' }}>
                        &ldquo;{session.skipNote}&rdquo;
                      </span>
                    )}
                    {session.bodyArea && (
                      <span
                        className="text-[11px] font-semibold"
                        style={{ color: 'var(--color-danger)' }}
                      >
                        Body area: {session.bodyArea} (Severity {session.severity}/5)
                      </span>
                    )}
                  </div>
                </div>

                {onUndoSkipSession && session._id && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => onUndoSkipSession(session._id!)}
                  >
                    Undo Skip for this day
                  </Button>
                )}
              </div>
            )}

            {/* Action Buttons: Duplicate / Edit / Delete */}
            <div
              className="flex flex-wrap sm:flex-nowrap gap-2 pt-2 border-t"
              style={{ borderColor: 'var(--color-border)' }}
            >
              {onDuplicate && session._id && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setTemplate(true)}
                  className="flex-1 min-w-[90px] text-xs font-bold min-h-[44px]"
                >
                  Use as template
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  if (session._id) onEdit?.(session._id);
                  setIsEditingHeader(true);
                }}
                className="flex-1 min-w-[90px] text-xs font-bold min-h-[44px]"
              >
                Edit Workout
              </Button>
              {template && (
                <div className="w-full">
                  Start today with these exercises? Prior values are suggestions only.
                  <Button
                    onClick={() => {
                      setTemplate(false);
                      onDuplicate?.(session._id!);
                    }}
                  >
                    Create workout
                  </Button>
                  <Button onClick={() => setTemplate(false)}>Cancel</Button>
                </div>
              )}
            </div>
          </>
        )}
      </Card>

      {/* Fatigue & Notes Card (read-only when not editing) */}
      {!isEditingHeader && (
        <Card className="flex flex-col gap-3 p-4">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold" style={{ color: 'var(--color-muted)' }}>
              Fatigue Level
            </span>
            <span className="font-bold" style={{ color: 'var(--color-text)' }}>
              {session.fatigue != null ? `${session.fatigue} / 5` : '—'}
              {session.fatigue != null && (
                <span className="font-normal ml-1.5" style={{ color: 'var(--color-muted)' }}>
                  ({getFatigueLabel(session.fatigue)})
                </span>
              )}
            </span>
          </div>

          {session.notes && (
            <div
              className="pt-2 border-t flex flex-col gap-1"
              style={{ borderColor: 'var(--color-border)' }}
            >
              <span
                className="text-[11px] font-semibold uppercase tracking-wider"
                style={{ color: 'var(--color-muted)' }}
              >
                Notes
              </span>
              <p
                className="text-xs sm:text-sm italic p-2.5 rounded-md"
                style={{
                  color: 'var(--color-text)',
                  background: 'var(--color-surface-raised)',
                  border: '1px solid var(--color-border)',
                }}
              >
                &ldquo;{session.notes}&rdquo;
              </p>
            </div>
          )}
        </Card>
      )}

      {/* Comparison Panel with Previous Session of the Same Plan Day */}
      {session.status !== 'skipped' &&
        session.status !== 'planned' &&
        (session.finishedAt || session.status === 'completed') && (
          <div data-testid="comparison-panel" className="flex flex-col gap-2.5">
            <h2
              className="font-semibold uppercase tracking-[0.08em] px-1"
              style={{ fontSize: 'var(--text-overline)', color: 'var(--color-muted)' }}
            >
              Comparison with Previous {session.prescription?.name ?? session.planDayKey}
            </h2>

            {comparison ? (
              <Card className="flex flex-col gap-3.5 p-4">
                {/* Header: Previous Session Date */}
                <div className="flex items-center justify-between text-xs">
                  <span style={{ color: 'var(--color-muted)' }}>Compared to last workout:</span>
                  <span className="font-semibold" style={{ color: 'var(--color-text)' }}>
                    {comparison.prevDate}
                  </span>
                </div>

                {/* Quick Metrics Comparison Grid */}
                <div
                  className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2"
                  style={{ borderTop: '1px solid var(--color-border)' }}
                >
                  {/* Hard Sets */}
                  <div
                    className="p-2.5 rounded-md flex flex-col gap-0.5"
                    style={{
                      background: 'var(--color-surface-raised)',
                      border: '1px solid var(--color-border)',
                    }}
                  >
                    <span
                      className="uppercase font-semibold tracking-[0.08em]"
                      style={{ fontSize: 'var(--text-overline)', color: 'var(--color-muted)' }}
                    >
                      Hard Sets
                    </span>
                    <div className="flex items-baseline gap-1 font-mono tabular-nums">
                      <span
                        className="text-sm font-semibold"
                        style={{ color: 'var(--color-text)' }}
                      >
                        {comparison.currentHardSetsCount}
                      </span>
                      <span
                        className="text-xs font-semibold"
                        style={{ color: 'var(--color-muted)' }}
                      >
                        (
                        {comparison.hardSetsDiff >= 0
                          ? `+${comparison.hardSetsDiff}`
                          : comparison.hardSetsDiff}
                        )
                      </span>
                    </div>
                  </div>

                  {/* Volume Delta */}
                  <div
                    className="p-2.5 rounded-md flex flex-col gap-0.5"
                    style={{
                      background: 'var(--color-surface-raised)',
                      border: '1px solid var(--color-border)',
                    }}
                  >
                    <span
                      className="uppercase font-semibold tracking-[0.08em]"
                      style={{ fontSize: 'var(--text-overline)', color: 'var(--color-muted)' }}
                    >
                      Vol Delta
                    </span>
                    <span
                      className="text-sm font-semibold font-mono tabular-nums"
                      style={{ color: 'var(--color-text)' }}
                    >
                      {comparison.volumeDiff == null
                        ? 'Mixed units'
                        : (comparison.volumeDiff >= 0 ? '+' : '') +
                          comparison.volumeDiff +
                          comparison.volumeUnit}
                    </span>
                  </div>

                  {/* Duration Delta */}
                  <div
                    className="p-2.5 rounded-md flex flex-col gap-0.5"
                    style={{
                      background: 'var(--color-surface-raised)',
                      border: '1px solid var(--color-border)',
                    }}
                  >
                    <span
                      className="uppercase font-semibold tracking-[0.08em]"
                      style={{ fontSize: 'var(--text-overline)', color: 'var(--color-muted)' }}
                    >
                      Duration
                    </span>
                    <span
                      className="text-sm font-semibold font-mono tabular-nums"
                      style={{ color: 'var(--color-text)' }}
                    >
                      {comparison.durationDiff != null
                        ? comparison.durationDiff >= 0
                          ? `+${comparison.durationDiff}m`
                          : `${comparison.durationDiff}m`
                        : '—'}
                    </span>
                  </div>

                  {/* Fatigue Delta */}
                  <div
                    className="p-2.5 rounded-md flex flex-col gap-0.5"
                    style={{
                      background: 'var(--color-surface-raised)',
                      border: '1px solid var(--color-border)',
                    }}
                  >
                    <span
                      className="uppercase font-semibold tracking-[0.08em]"
                      style={{ fontSize: 'var(--text-overline)', color: 'var(--color-muted)' }}
                    >
                      Fatigue
                    </span>
                    <span
                      className="text-sm font-semibold font-mono tabular-nums"
                      style={{ color: 'var(--color-text)' }}
                    >
                      {comparison.fatigueDiff != null
                        ? comparison.fatigueDiff >= 0
                          ? `+${comparison.fatigueDiff}`
                          : `${comparison.fatigueDiff}`
                        : '—'}
                    </span>
                  </div>
                </div>

                {/* Exercise-by-Exercise Progression Callouts */}
                {comparison.exerciseDeltas.some((d) => d.deltaText) && (
                  <div
                    className="flex flex-col gap-1.5 pt-2 border-t"
                    style={{ borderColor: 'var(--color-border)' }}
                  >
                    <span
                      className="text-[11px] font-semibold uppercase tracking-wider"
                      style={{ color: 'var(--color-muted)' }}
                    >
                      Exercise Progression
                    </span>
                    <div className="flex flex-col gap-1.5">
                      {comparison.exerciseDeltas
                        .filter((d) => d.deltaText)
                        .map((d) => (
                          <div
                            key={d.exerciseSlug}
                            className="flex items-center justify-between text-xs py-1 px-2.5 rounded-md"
                            style={{
                              background: 'var(--color-surface-raised)',
                              border: '1px solid var(--color-border)',
                            }}
                          >
                            <span className="font-semibold" style={{ color: 'var(--color-text)' }}>
                              {d.exerciseName}
                            </span>
                            <span style={{ color: 'var(--color-text)', fontWeight: 700 }}>
                              {d.deltaText}
                            </span>
                          </div>
                        ))}
                    </div>
                  </div>
                )}
              </Card>
            ) : (
              <Card className="p-4 text-center text-xs" style={{ color: 'var(--color-muted)' }}>
                First session of this plan day — no previous workout to compare.
              </Card>
            )}
          </div>
        )}

      {/* Exercises & Sets Detail — with inline edit CRUD */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between px-1">
          <h2
            className="font-semibold uppercase tracking-[0.08em]"
            style={{ fontSize: 'var(--text-overline)', color: 'var(--color-muted)' }}
          >
            Exercises &amp; Sets
          </h2>
          {isEditingHeader && onAddExercise && exercises.length > 0 && (
            <button
              type="button"
              onClick={() => setShowAddExercise(!showAddExercise)}
              className="font-semibold hover:opacity-70 transition-opacity"
              style={{
                minHeight: 'var(--tap-min)',
                fontSize: 'var(--text-sm)',
                color: 'var(--color-text)',
                transitionDuration: 'var(--duration-fast)',
              }}
            >
              + Add Exercise
            </button>
          )}
        </div>

        {/* Add Exercise Picker */}
        {isEditingHeader && showAddExercise && onAddExercise && (
          <Card className="p-4">
            <AddExercisePicker
              exercises={exercises}
              usedSlugs={usedSlugs}
              onConfirm={(slug) => {
                onAddExercise(slug);
                setShowAddExercise(false);
              }}
              onCancel={() => setShowAddExercise(false)}
            />
          </Card>
        )}

        {choices.map(({ item, original }) => (
          <p key={item.exercise} className="text-sm text-muted">
            {exerciseName(item.exercise)} · {item.sets} × {item.repMin}–{item.repMax} · replaced{' '}
            {exerciseName(original.exercise)} ({original.sets} × {original.repMin}–{original.repMax}
            )
          </p>
        ))}
        {!isEditingHeader && (
          <button
            className="text-sm font-semibold text-left"
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? 'Collapse all' : 'Expand all'}
          </button>
        )}
        {groupedSets.map(({ exerciseSlug, sets }) => {
          const name = exerciseNameMap.get(exerciseSlug) ?? exerciseSlug;
          const exerciseEntry = session.exercises?.find((e) => e.exercise === exerciseSlug);
          const isExSkipped = exerciseEntry?.status === 'skipped';
          const exReasonConfig = exerciseEntry?.skipReason
            ? REASON_CONFIG[exerciseEntry.skipReason]
            : null;

          return (
            <Card
              key={exerciseSlug}
              data-testid={`session-detail-exercise-${exerciseSlug}`}
              className="flex flex-col gap-2.5 p-4"
              style={{
                opacity: isExSkipped ? 0.8 : 1,
                borderStyle: isExSkipped ? 'dashed' : 'solid',
              }}
            >
              <div className="flex flex-wrap gap-2 items-center justify-between">
                <div className="flex flex-wrap items-center gap-2">
                  <h3
                    className="font-semibold"
                    style={{ fontSize: 'var(--text-h3)', color: 'var(--color-text)' }}
                  >
                    {name}
                  </h3>
                  {isExSkipped && (
                    <span
                      className="font-semibold px-2 py-0.5 rounded-sm flex items-center gap-1"
                      style={{
                        fontSize: 'var(--text-overline)',
                        border: '1px dashed var(--color-border)',
                        color: 'var(--color-muted)',
                      }}
                    >
                      Skipped ({exReasonConfig?.label ?? exerciseEntry?.skipReason ?? 'Skipped'})
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <span
                    className="font-semibold tabular-nums"
                    style={{ fontSize: 'var(--text-sm)', color: 'var(--color-muted)' }}
                  >
                    {sets.length} {sets.length === 1 ? 'set' : 'sets'}
                  </span>

                  {!isEditingHeader
                    ? null
                    : isExSkipped
                      ? onUnskipExercise && (
                          <button
                            type="button"
                            onClick={() => onUnskipExercise(exerciseSlug)}
                            className="px-2.5 py-1 rounded-md font-semibold border hover:opacity-80 active:opacity-60 transition-opacity"
                            style={{
                              minHeight: '36px',
                              fontSize: 'var(--text-sm)',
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
                            onClick={() =>
                              setSkipTarget({
                                level: 'exercise',
                                id: exerciseSlug,
                                title: name,
                              })
                            }
                            className="px-2 py-1 font-semibold hover:opacity-80 active:opacity-60 transition-opacity"
                            style={{
                              minHeight: '36px',
                              fontSize: 'var(--text-sm)',
                              color: 'var(--color-muted)',
                              transitionDuration: 'var(--duration-fast)',
                            }}
                          >
                            Skip
                          </button>
                        )}
                </div>
              </div>

              {/* Sets list */}
              {isEditingHeader && (onUpdateSet || onDeleteSet || onAddSet || onReorderSets) ? (
                // Editable set rows using the existing SetRow component
                <div className="flex flex-col gap-2.5 pt-1">
                  {sets.map((s, idx) => (
                    <div key={s.clientId || s._id || idx} className="relative">
                      {/* Up/down reorder buttons */}
                      {onReorderSets && (
                        <div className="absolute -left-1 top-1/2 -translate-y-1/2 flex flex-col gap-0.5 z-10">
                          {idx > 0 && (
                            <button
                              type="button"
                              aria-label="Move set up"
                              onClick={() => {
                                const newOrder = [...sets];
                                const temp = newOrder[idx - 1];
                                newOrder[idx - 1] = newOrder[idx]!;
                                newOrder[idx] = temp!;
                                onReorderSets(
                                  exerciseSlug,
                                  newOrder.map((x) => x._id ?? '').filter(Boolean),
                                );
                              }}
                              className="w-5 h-5 flex items-center justify-center rounded text-[9px] hover:opacity-80 transition-opacity"
                              style={{
                                background: 'var(--color-surface-raised)',
                                border: '1px solid var(--color-border)',
                                color: 'var(--color-muted)',
                              }}
                            >
                              ↑
                            </button>
                          )}
                          {idx < sets.length - 1 && (
                            <button
                              type="button"
                              aria-label="Move set down"
                              onClick={() => {
                                const newOrder = [...sets];
                                const temp = newOrder[idx + 1];
                                newOrder[idx + 1] = newOrder[idx]!;
                                newOrder[idx] = temp!;
                                onReorderSets(
                                  exerciseSlug,
                                  newOrder.map((x) => x._id ?? '').filter(Boolean),
                                );
                              }}
                              className="w-5 h-5 flex items-center justify-center rounded text-[9px] hover:opacity-80 transition-opacity"
                              style={{
                                background: 'var(--color-surface-raised)',
                                border: '1px solid var(--color-border)',
                                color: 'var(--color-muted)',
                              }}
                            >
                              ↓
                            </button>
                          )}
                        </div>
                      )}
                      <div className={onReorderSets ? 'pl-6' : ''}>
                        <SetRow
                          gymStep={session.prescription?.program === 'gym' ? null : undefined}
                          set={s}
                          onUpdate={(updated) => {
                            const id = s._id ?? s.clientId;
                            if (id && onUpdateSet) onUpdateSet(id, updated);
                          }}
                          onDelete={() => {
                            const id = s._id ?? s.clientId;
                            if (id && onDeleteSet) onDeleteSet(id);
                          }}
                          onSkip={
                            onSkipSet && s._id
                              ? () =>
                                  setSkipTarget({
                                    level: 'set',
                                    id: s._id!,
                                    title: `${name} – Set ${s.setIndex}`,
                                  })
                              : undefined
                          }
                          onUnskip={onUnskipSet && s._id ? () => onUnskipSet(s._id!) : undefined}
                        />
                      </div>
                    </div>
                  ))}
                  {/* Add Set button */}
                  {onAddSet && (
                    <button
                      type="button"
                      onClick={() => onAddSet(exerciseSlug)}
                      className="w-full py-2.5 rounded-md border border-dashed font-semibold transition-opacity min-h-[44px] active:scale-[0.98]"
                      style={{
                        fontSize: 'var(--text-sm)',
                        borderColor: 'var(--color-border)',
                        color: 'var(--color-muted)',
                        transitionDuration: 'var(--duration-fast)',
                      }}
                    >
                      + Add Set
                    </button>
                  )}
                </div>
              ) : (
                <details open={expanded}>
                  <summary className="min-h-11 cursor-pointer">View sets</summary>
                  <div className="flex flex-col gap-1.5 pt-1">
                    {sets.map((s, idx) => {
                      const setNum = s.setIndex || idx + 1;
                      const gym = session.prescription?.program === 'gym';
                      const loadStr =
                        gym && s.load != null
                          ? `${s.load} ${gymLoadLabel(s.exercise)}`
                          : timed(s.exercise)
                            ? ''
                            : s.load != null
                              ? s.load === 0
                                ? 'BW'
                                : s.exercise === 'weighted-pull-up'
                                  ? '+' + s.load + ' kg'
                                  : s.load + ' ' + loadLabel(s.exercise, s.loadUnit)
                              : '—';
                      const repsStr = timed(s.exercise)
                        ? (s.seconds ?? '—') + ' s'
                        : (s.reps ?? '—') +
                          (gym && gymExercise(s.exercise)?.perSide ? ' reps per side ' : ' reps ') +
                          (s.assistance ?? '');
                      const rirStr = s.rir != null ? `RIR ${s.rir}` : '—';

                      return (
                        <div
                          key={s._id ?? s.clientId ?? idx}
                          className="flex flex-wrap gap-2 items-center justify-between py-2"
                          style={{ borderTop: '1px solid var(--color-border)' }}
                        >
                          {/* Set Number & Warmup pill */}
                          <div className="flex items-center gap-2">
                            <span
                              className="font-semibold tabular-nums min-w-[20px]"
                              style={{
                                fontFamily: 'var(--font-mono)',
                                fontSize: 'var(--text-sm)',
                                color: 'var(--color-muted)',
                              }}
                            >
                              #{setNum}
                            </span>
                            {s.isWarmup && (
                              <span
                                className="font-semibold uppercase tracking-[0.08em] px-1.5 py-0.5 rounded-sm"
                                style={{
                                  fontSize: 'var(--text-overline)',
                                  border: '1px solid var(--color-border)',
                                  color: 'var(--color-muted)',
                                }}
                              >
                                Warm-up
                              </span>
                            )}
                          </div>

                          {/* Load, Reps, RIR */}
                          <div
                            className="flex flex-wrap items-center gap-x-3 gap-y-1 font-semibold tabular-nums"
                            style={{
                              fontFamily: 'var(--font-mono)',
                              fontSize: 'var(--text-sm)',
                            }}
                          >
                            <span>{loadStr}</span>
                            <span>{repsStr}</span>
                            <span
                              style={{ color: 'var(--color-muted)', fontSize: 'var(--text-xs)' }}
                            >
                              {rirStr}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </details>
              )}
            </Card>
          );
        })}
      </div>

      {/* Skip Bottom Sheet for Exercise or Set */}
      <SkipBottomSheet
        isOpen={Boolean(skipTarget)}
        onClose={() => setSkipTarget(null)}
        level={skipTarget?.level ?? 'exercise'}
        title={skipTarget?.title}
        onConfirm={(data) => {
          if (!skipTarget) return;
          if (skipTarget.level === 'exercise' && onSkipExercise) {
            onSkipExercise(skipTarget.id, data);
          } else if (skipTarget.level === 'set' && onSkipSet) {
            onSkipSet(skipTarget.id, data);
          }
          setSkipTarget(null);
        }}
      />
    </div>
  );
};
