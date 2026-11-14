import React, { useMemo, useState } from 'react';
import type { SessionDetailResponse } from '../api/client.ts';
import type { IPlanDay, ISetLog } from '@fitness-app/shared';
import { getTodayDateIST } from '@fitness-app/shared';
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
        <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 font-semibold text-xs">
          {error}
        </div>
      )}

      {/* Date */}
      <div className="flex flex-col gap-1">
        <label htmlFor="edit-session-date" className="text-xs font-semibold text-slate-400">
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
          className="bg-slate-950 border border-slate-700/80 rounded-xl px-3 py-2 text-slate-100 font-semibold min-h-[44px] focus:outline-none focus:border-amber-500 text-sm"
        />
      </div>

      {/* Plan Day chips */}
      <div className="flex flex-col gap-1">
        <span className="text-xs font-semibold text-slate-400">Plan Day</span>
        <div className="flex flex-wrap gap-2">
          {planDays.map((pd) => (
            <button
              key={pd.key}
              type="button"
              onClick={() => setPlanDayKey(pd.key)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold min-h-[44px] border transition-all duration-150 ${
                planDayKey === pd.key
                  ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                  : 'bg-slate-800 border-slate-700/60 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {pd.key} · {pd.name}
            </button>
          ))}
        </div>
      </div>

      {/* Fatigue */}
      <div className="flex flex-col gap-1">
        <span className="text-xs font-semibold text-slate-400">Fatigue (1–5)</span>
        <div className="flex gap-2">
          {FATIGUE_LEVELS.map((lvl) => (
            <button
              key={lvl}
              type="button"
              aria-label={String(lvl)}
              onClick={() => setFatigue(fatigue === lvl ? undefined : lvl)}
              className={`flex-1 py-2 text-xs font-black rounded-xl min-h-[44px] border transition-all duration-150 ${
                fatigue === lvl
                  ? 'bg-amber-500 text-slate-950 border-transparent shadow-md'
                  : 'bg-slate-800 text-slate-300 border-slate-700/60 hover:bg-slate-700'
              }`}
            >
              {lvl}
            </button>
          ))}
        </div>
      </div>

      {/* Notes */}
      <div className="flex flex-col gap-1">
        <label htmlFor="edit-session-notes" className="text-xs font-semibold text-slate-400">
          Notes
        </label>
        <textarea
          id="edit-session-notes"
          rows={2}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Workout notes..."
          className="bg-slate-950 border border-slate-700/80 rounded-xl p-3 text-slate-100 font-medium text-xs placeholder-slate-500 focus:outline-none focus:border-amber-500 resize-none"
        />
      </div>

      {/* Actions */}
      <div className="flex items-center justify-end gap-2.5 pt-1 border-t border-slate-800">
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
        <label htmlFor="add-exercise-select" className="text-xs font-semibold text-slate-400">
          Select exercise to add
        </label>
        <select
          id="add-exercise-select"
          value={selected}
          onChange={(e) => setSelected(e.target.value)}
          className="bg-slate-950 border border-slate-700/80 rounded-xl px-3 py-2 text-slate-100 font-semibold min-h-[44px] focus:outline-none focus:border-amber-500 text-sm"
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
    return match?.name ?? session.planDayKey;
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
    return Array.from(map.entries()).map(([exerciseSlug, sets]) => ({
      exerciseSlug,
      sets: sets.sort((a, b) => (a.order ?? a.setIndex) - (b.order ?? b.setIndex)),
    }));
  }, [session?.sets]);

  // Comparison metrics vs previous session of same plan day
  const comparison = useMemo(() => {
    if (!session || !session.previousSession) return null;
    const prev = session.previousSession;

    const currentHardSets = session.sets.filter((s) => !s.isWarmup && s.rir != null && s.rir <= 2);
    const prevHardSets = (prev.sets ?? []).filter(
      (s) => !s.isWarmup && s.rir != null && s.rir <= 2,
    );
    const hardSetsDiff = currentHardSets.length - prevHardSets.length;

    const currentVolume = currentHardSets.reduce((sum, s) => {
      const multiplier = s.loadUnit === 'perHand' ? 2 : 1;
      return sum + (s.load ?? 0) * (s.reps ?? 0) * multiplier;
    }, 0);

    const prevVolume = prevHardSets.reduce((sum, s) => {
      const multiplier = s.loadUnit === 'perHand' ? 2 : 1;
      return sum + (s.load ?? 0) * (s.reps ?? 0) * multiplier;
    }, 0);

    const volumeDiff = Math.round(currentVolume - prevVolume);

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
        .filter((s) => !s.isWarmup && (s.load ?? 0) > 0)
        .sort((a, b) => (b.load ?? 0) - (a.load ?? 0))[0];

      const prevSetsForEx = (prev.sets ?? []).filter(
        (s) => s.exercise === grp.exerciseSlug && !s.isWarmup && (s.load ?? 0) > 0,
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
      durationDiff,
      fatigueDiff,
      exerciseDeltas,
    };
  }, [session, groupedSets, exerciseNameMap]);

  if (isLoading) {
    return (
      <div className="flex flex-col gap-5 w-full max-w-md md:max-w-2xl mx-auto pb-28 pt-2 px-3 sm:px-4">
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
        <div className="text-3xl">⚠️</div>
        <h2 className="text-lg font-bold text-slate-100">Workout session not found</h2>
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
        notes: data.notes || undefined,
        fatigue: data.fatigue,
      });
    }
    setIsEditingHeader(false);
  };

  return (
    <div className="flex flex-col gap-5 w-full max-w-md md:max-w-2xl mx-auto pb-28 pt-2 px-3 sm:px-4">
      {/* Top Navigation Bar */}
      <header className="flex items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to History"
          className="text-xs font-bold text-slate-400 hover:text-slate-100 min-h-[44px] px-2.5 rounded-xl hover:bg-slate-800/80 transition-colors flex items-center gap-1.5 active:scale-95"
        >
          <span className="text-sm">←</span>
          <span>History</span>
        </button>

        <div className="flex items-center gap-2">
          {session.editedAt && (
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-700/80 text-slate-300 border border-slate-600/60">
              Edited
            </span>
          )}
          {durationMin != null && durationMin > 0 && (
            <span className="text-xs font-black text-amber-400/90 tabular-nums bg-amber-400/10 border border-amber-400/30 px-2.5 py-0.5 rounded-full">
              {durationMin}m
            </span>
          )}
        </div>
      </header>

      {/* Main Session Title Card */}
      <Card className="flex flex-col gap-3 p-4 sm:p-5 bg-slate-850 border-slate-700/80">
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
                  <span className="text-xs font-black px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-400 border border-amber-500/40">
                    {session.planDayKey}
                  </span>
                  <h1 className="text-lg sm:text-xl font-black text-slate-100 tracking-tight">
                    {planDayName}
                  </h1>
                </div>
                <span className="text-xs text-slate-400 font-medium">
                  {formatDateFull(session.date)}
                </span>
              </div>
            </div>

            {/* Skipped Session Banner */}
            {session.status === 'skipped' && (
              <div
                data-testid="session-detail-skip-banner"
                className="flex items-center justify-between gap-3 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200"
              >
                <div className="flex items-center gap-2">
                  <span className="text-lg">⏸️</span>
                  <div className="flex flex-col">
                    <span className="text-xs font-black">
                      Workout Skipped:{' '}
                      {session.skipReason
                        ? (REASON_CONFIG[session.skipReason]?.label ?? session.skipReason)
                        : 'Skipped'}
                    </span>
                    {session.skipNote && (
                      <span className="text-[11px] text-slate-400 italic">
                        &ldquo;{session.skipNote}&rdquo;
                      </span>
                    )}
                    {session.bodyArea && (
                      <span className="text-[11px] text-rose-300 font-semibold">
                        Body area: {session.bodyArea} (Severity {session.severity}/5)
                      </span>
                    )}
                  </div>
                </div>

                {onUndoSkipSession && session._id && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => onUndoSkipSession(session._id!)}
                    className="text-xs font-bold border border-amber-500/40 text-amber-300 hover:bg-amber-500/20 min-h-[36px]"
                  >
                    Undo Skip
                  </Button>
                )}
              </div>
            )}

            {/* Action Buttons: Duplicate / Edit / Delete */}
            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-700/60">
              {onDuplicate && session._id && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onDuplicate(session._id!)}
                  className="text-xs font-bold text-slate-300 hover:text-amber-300 border border-slate-700/80 hover:bg-slate-800 min-h-[44px]"
                >
                  Duplicate
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  // If no external onEdit handler, go into inline edit mode.
                  // If external onEdit is provided (e.g. navigate to edit page),
                  // call it but also allow inline header editing.
                  if (onEdit && session._id) {
                    onEdit(session._id);
                  } else {
                    setIsEditingHeader(true);
                  }
                }}
                className="text-xs font-bold text-slate-300 hover:text-white border border-slate-700/80 hover:bg-slate-800 min-h-[44px]"
              >
                Edit Workout
              </Button>
              {onDelete && session._id && (
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => onDelete(session._id!)}
                  className="text-xs font-bold min-h-[44px]"
                >
                  Delete
                </Button>
              )}
            </div>
          </>
        )}
      </Card>

      {/* Fatigue & Notes Card (read-only when not editing) */}
      {!isEditingHeader && (
        <Card className="flex flex-col gap-3 p-4 bg-slate-900/90 border-slate-800">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-400">Fatigue Level</span>
            <span className="font-bold text-slate-200">
              {session.fatigue != null ? `${session.fatigue} / 5` : '—'}
              {session.fatigue != null && (
                <span className="text-slate-400 font-normal ml-1.5">
                  ({getFatigueLabel(session.fatigue)})
                </span>
              )}
            </span>
          </div>

          {session.notes && (
            <div className="pt-2 border-t border-slate-800/80 flex flex-col gap-1">
              <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                Notes
              </span>
              <p className="text-xs sm:text-sm text-slate-300 italic bg-slate-800/60 p-2.5 rounded-xl border border-slate-700/50">
                &ldquo;{session.notes}&rdquo;
              </p>
            </div>
          )}
        </Card>
      )}

      {/* Comparison Panel with Previous Session of the Same Plan Day */}
      <div data-testid="comparison-panel" className="flex flex-col gap-2.5">
        <h2 className="text-xs font-black text-amber-400 uppercase tracking-wider px-1">
          Comparison with Previous {session.planDayKey}
        </h2>

        {comparison ? (
          <Card className="flex flex-col gap-3.5 p-4 bg-slate-900/95 border-amber-500/30">
            {/* Header: Previous Session Date */}
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400 font-medium">Compared to last workout:</span>
              <span className="font-bold text-slate-200">{comparison.prevDate}</span>
            </div>

            {/* Quick Metrics Comparison Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 border-t border-slate-800">
              {/* Hard Sets */}
              <div className="bg-slate-800/70 p-2.5 rounded-xl border border-slate-700/50 flex flex-col gap-0.5">
                <span className="text-[10px] text-slate-400 uppercase font-semibold">
                  Hard Sets
                </span>
                <div className="flex items-baseline gap-1">
                  <span className="text-sm font-black text-slate-100">
                    {comparison.currentHardSetsCount}
                  </span>
                  <span
                    className={`text-[11px] font-bold ${
                      comparison.hardSetsDiff > 0
                        ? 'text-emerald-400'
                        : comparison.hardSetsDiff < 0
                          ? 'text-rose-400'
                          : 'text-slate-400'
                    }`}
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
              <div className="bg-slate-800/70 p-2.5 rounded-xl border border-slate-700/50 flex flex-col gap-0.5">
                <span className="text-[10px] text-slate-400 uppercase font-semibold">
                  Vol Delta
                </span>
                <span
                  className={`text-sm font-black ${
                    comparison.volumeDiff > 0
                      ? 'text-emerald-400'
                      : comparison.volumeDiff < 0
                        ? 'text-rose-400'
                        : 'text-slate-400'
                  }`}
                >
                  {comparison.volumeDiff >= 0
                    ? `+${comparison.volumeDiff}kg`
                    : `${comparison.volumeDiff}kg`}
                </span>
              </div>

              {/* Duration Delta */}
              <div className="bg-slate-800/70 p-2.5 rounded-xl border border-slate-700/50 flex flex-col gap-0.5">
                <span className="text-[10px] text-slate-400 uppercase font-semibold">Duration</span>
                <span className="text-sm font-black text-slate-200">
                  {comparison.durationDiff != null
                    ? comparison.durationDiff >= 0
                      ? `+${comparison.durationDiff}m`
                      : `${comparison.durationDiff}m`
                    : '—'}
                </span>
              </div>

              {/* Fatigue Delta */}
              <div className="bg-slate-800/70 p-2.5 rounded-xl border border-slate-700/50 flex flex-col gap-0.5">
                <span className="text-[10px] text-slate-400 uppercase font-semibold">Fatigue</span>
                <span className="text-sm font-black text-slate-200">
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
              <div className="flex flex-col gap-1.5 pt-2 border-t border-slate-800">
                <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                  Exercise Progression
                </span>
                <div className="flex flex-col gap-1.5">
                  {comparison.exerciseDeltas
                    .filter((d) => d.deltaText)
                    .map((d) => (
                      <div
                        key={d.exerciseSlug}
                        className="flex items-center justify-between text-xs py-1 px-2.5 bg-slate-850 rounded-lg border border-slate-750"
                      >
                        <span className="font-semibold text-slate-300">{d.exerciseName}</span>
                        <span
                          className={`font-bold ${
                            d.deltaText.startsWith('+') ? 'text-emerald-400' : 'text-amber-300'
                          }`}
                        >
                          {d.deltaText}
                        </span>
                      </div>
                    ))}
                </div>
              </div>
            )}
          </Card>
        ) : (
          <Card className="p-4 bg-slate-900/60 border-slate-800 text-center text-xs text-slate-400">
            First session of this plan day — no previous workout to compare.
          </Card>
        )}
      </div>

      {/* Exercises & Sets Detail — with inline edit CRUD */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-xs font-black text-slate-300 uppercase tracking-wider">
            Exercises &amp; Sets
          </h2>
          {onAddExercise && exercises.length > 0 && (
            <button
              type="button"
              onClick={() => setShowAddExercise(!showAddExercise)}
              className="text-xs font-bold text-amber-400 hover:text-amber-300 min-h-[44px] px-2 rounded-xl hover:bg-slate-800/60 transition-colors"
            >
              + Add Exercise
            </button>
          )}
        </div>

        {/* Add Exercise Picker */}
        {showAddExercise && onAddExercise && (
          <Card className="p-4 bg-slate-900/90 border-slate-700/80">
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
              className={`flex flex-col gap-2.5 p-4 border-slate-700/80 ${
                isExSkipped ? 'bg-slate-900/60 opacity-85' : 'bg-slate-850'
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm sm:text-base font-black text-slate-100">{name}</h3>
                  {isExSkipped && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-800 text-amber-300 border border-amber-500/30">
                      {exReasonConfig?.icon ?? '⏸️'} Skipped (
                      {exReasonConfig?.label ?? exerciseEntry?.skipReason ?? 'Skipped'})
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-400 font-semibold">
                    {sets.length} {sets.length === 1 ? 'set' : 'sets'}
                  </span>

                  {isExSkipped
                    ? onUnskipExercise && (
                        <button
                          type="button"
                          onClick={() => onUnskipExercise(exerciseSlug)}
                          className="text-xs px-2.5 py-1 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold min-h-[36px]"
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
                          className="text-xs px-2 py-1 text-slate-400 hover:text-amber-300 min-h-[36px] font-bold"
                        >
                          Skip
                        </button>
                      )}
                </div>
              </div>

              {/* Sets list */}
              {onUpdateSet || onDeleteSet || onAddSet || onReorderSets ? (
                // Editable set rows using the existing SetRow component
                <div className="flex flex-col gap-2.5 pt-1">
                  {sets.map((s, idx) => (
                    <div key={s._id ?? s.clientId ?? idx} className="relative">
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
                              className="w-5 h-5 flex items-center justify-center rounded bg-slate-800/60 text-slate-500 hover:text-white text-[9px] hover:bg-slate-700"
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
                              className="w-5 h-5 flex items-center justify-center rounded bg-slate-800/60 text-slate-500 hover:text-white text-[9px] hover:bg-slate-700"
                            >
                              ↓
                            </button>
                          )}
                        </div>
                      )}
                      <div className={onReorderSets ? 'pl-6' : ''}>
                        <SetRow
                          set={s}
                          onUpdate={(updated) => {
                            const id = s._id;
                            if (id && onUpdateSet) onUpdateSet(id, updated);
                          }}
                          onDelete={() => {
                            const id = s._id;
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
                      className="w-full py-2.5 rounded-xl border border-dashed border-slate-700/60 text-xs font-bold text-slate-400 hover:text-amber-300 hover:border-amber-500/40 transition-all min-h-[44px] active:scale-[0.98]"
                    >
                      + Add Set
                    </button>
                  )}
                </div>
              ) : (
                // Read-only set rows (view-only mode — no edit callbacks)
                <div className="flex flex-col gap-1.5 pt-1">
                  {sets.map((s, idx) => {
                    const setNum = s.setIndex || idx + 1;
                    const unitLabel = s.loadUnit === 'perHand' ? ' / hand' : '';
                    const loadStr = s.load != null ? `${s.load}kg${unitLabel}` : '—';
                    const repsStr = s.reps != null ? `${s.reps} reps` : '—';
                    const rirStr = s.rir != null ? `RIR ${s.rir}` : '—';

                    return (
                      <div
                        key={s._id ?? s.clientId ?? idx}
                        className={`flex items-center justify-between p-2.5 rounded-xl border transition-colors ${
                          s.isWarmup
                            ? 'bg-slate-800/40 border-slate-750 text-slate-400'
                            : 'bg-slate-800/80 border-slate-700/60 text-slate-200'
                        }`}
                      >
                        {/* Set Number & Warmup pill */}
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-black tabular-nums text-slate-400 min-w-[20px]">
                            #{setNum}
                          </span>
                          {s.isWarmup && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-amber-400/10 text-amber-300 border border-amber-400/30">
                              Warm-up
                            </span>
                          )}
                        </div>

                        {/* Load, Reps, RIR */}
                        <div className="flex items-center gap-3 text-xs sm:text-sm font-bold tabular-nums">
                          <span>{loadStr}</span>
                          <span className="text-slate-500">•</span>
                          <span>{repsStr}</span>
                          <span className="text-slate-500">•</span>
                          <span className="text-slate-400 text-xs">{rirStr}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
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
