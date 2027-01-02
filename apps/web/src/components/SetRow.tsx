import { timed, loadLabel, isSkill, gymLoadLabel, gymExercise } from '@fitness-app/shared';
import React, { useState, useEffect, useRef } from 'react';
import type { ISetLog } from '@fitness-app/shared';
import { REASON_CONFIG } from './SkipBottomSheet.tsx';
import { completedWork } from '../workoutSummary.ts';

interface SetRowProps {
  /** Omitted for the original stepper; null keeps an unconfirmed station manual. */
  gymStep?: number | null;
  recordMessage?: string;
  set: ISetLog;
  onUpdate: (updated: Partial<ISetLog>) => void;
  onDelete: () => void;
  onLogged?: () => void;
  onCopy?: (source: ISetLog) => void;
  onSkip?: () => void;
  onUnskip?: () => void;
}

export const RIR_OPTIONS = [0, 1, 2, 3] as const;
export const GYM_RIR_OPTIONS = [...RIR_OPTIONS, 4, 5] as const;

/** Shared input style: surface bg, mono font, 56px, 16px min to prevent iOS zoom */
const setValueStyle: React.CSSProperties = {
  fontFamily: 'var(--font-mono)',
  fontSize: '16px', // ≥16px for iOS, visually matches --text-h3 (1.25rem)
  fontWeight: 600,
  fontVariantNumeric: 'tabular-nums',
  color: 'var(--color-text)',
  background: 'transparent',
  height: '100%',
  width: '100%',
  minWidth: 0,
  textAlign: 'center',
  border: 'none',
  outline: 'none',
};

/** Stepper button (minus/plus) used inside SetRow — 44px width, 56px height */
const StepBtn: React.FC<{
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}> = ({ label, onClick, children }) => (
  <button
    type="button"
    aria-label={label}
    onClick={onClick}
    className="flex items-center justify-center hover:opacity-80 active:scale-90 select-none transition-all duration-150 shrink-0 px-0.5 sm:px-1.5"
    style={{
      width: 'var(--tap-min)',
      minWidth: 'var(--tap-min)',
      height: 'var(--stepper-button)',
      background: 'var(--color-surface-raised)',
      color: 'var(--color-text)',
      fontFamily: 'var(--font-mono)',
      fontSize: label.length >= 5 ? '0.75rem' : 'clamp(0.75rem, 2.5vw, 0.875rem)',
      whiteSpace: 'nowrap',
      paddingInline: label.length >= 5 ? 0 : undefined,
      fontWeight: 700,
      transitionDuration: 'var(--duration-fast)',
      touchAction: 'manipulation',
    }}
  >
    {children}
  </button>
);

const SetRowComponent: React.FC<SetRowProps> = ({
  gymStep,
  recordMessage,
  set,
  onUpdate,
  onDelete,
  onLogged,
  onCopy,
  onSkip,
  onUnskip,
}) => {
  const hold = timed(set.exercise);
  const gym = gymStep !== undefined;
  const step = gym ? gymStep : 2.5;
  const amount = hold ? set.seconds : set.reps;
  const max = hold ? 3600 : 100;
  const amountPatch = (n?: number) => (hold ? { seconds: n } : { reps: n });
  const [invalid, setInvalid] = useState('');
  const isCompleted = set.isWarmup || isSkill(set.exercise) ? !!amount : set.rir != null;
  const isSkipped = set.status === 'skipped';
  const reasonConfig = set.skipReason ? REASON_CONFIG[set.skipReason] : null;

  // Local state to prevent re-rendering parents on each keystroke
  const [localLoad, setLocalLoad] = useState<string>(() =>
    set.load !== undefined ? String(set.load) : '',
  );
  const [localReps, setLocalReps] = useState<string>(() =>
    amount !== undefined ? String(amount) : '',
  );

  const isEditingLoadRef = useRef(false);
  const isEditingRepsRef = useRef(false);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!isEditingLoadRef.current) {
      setLocalLoad(set.load !== undefined ? String(set.load) : '');
    }
  }, [set.load]);

  useEffect(() => {
    if (!isEditingRepsRef.current) {
      setLocalReps(amount !== undefined ? String(amount) : '');
    }
  }, [amount]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    };
  }, []);

  const triggerDebouncedUpdate = (updated: Partial<ISetLog>) => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => {
      onUpdate(updated);
    }, 350);
  };

  const parseLoad = (raw: string) => {
    const value = parseFloat(raw);
    return Number.isFinite(value) ? Math.max(0, value) : undefined;
  };
  const parseReps = (raw: string) => {
    const value = Number(raw);
    return Number.isFinite(value) && value > 0 ? value : undefined;
  };

  const handleLoadInput = (raw: string) => {
    if (raw && (!Number.isFinite(+raw) || +raw < 0 || +raw > 200)) {
      setInvalid('Enter 0–200 kg');
      return;
    }
    setInvalid('');
    setLocalLoad(raw);
    triggerDebouncedUpdate({ load: parseLoad(raw) });
  };
  const handleRepsInput = (raw: string) => {
    if (raw && (!Number.isInteger(+raw) || +raw < 1 || +raw > max)) {
      setInvalid('Enter 1–' + max + (hold ? ' seconds' : ' reps'));
      return;
    }
    setInvalid('');
    setLocalReps(raw);
    triggerDebouncedUpdate(amountPatch(parseReps(raw)));
  };
  const handleLoadBlur = () => {
    isEditingLoadRef.current = false;
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    const load = parseLoad(localLoad);
    setLocalLoad(String(load ?? ''));
    if (load !== set.load) onUpdate({ load });
  };
  const handleRepsBlur = () => {
    isEditingRepsRef.current = false;
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    const reps = parseReps(localReps);
    setLocalReps(String(reps ?? ''));
    if (reps !== amount) onUpdate(amountPatch(reps));
  };
  const handleStepLoad = (delta: number) => {
    // Blur can enqueue a draft before the parent has reflected it in `set`.
    const base = gym ? parseLoad(localLoad) : set.load;
    const load = parseLoad(Math.min(200, (base ?? 0) + delta).toFixed(10));
    setLocalLoad(String(load));
    if (load !== base) onUpdate({ load });
  };
  const handleStepReps = (delta: number) => {
    const base = gym ? parseReps(localReps) : amount;
    const reps = Math.min(max, Math.max(1, (base ?? 0) + delta));
    setLocalReps(String(reps));
    if (reps !== base) onUpdate(amountPatch(reps));
  };

  const handleRirSelect = (rir: number) => {
    const nextRir = set.rir === rir ? undefined : rir;
    onUpdate({ rir: nextRir });
    if (nextRir !== undefined && onLogged) onLogged();
  };

  /* ── Skipped state ──────────────────────────────────────────────── */
  if (isSkipped) {
    return (
      <div
        data-testid={`set-row-${set.clientId ?? set.setIndex}`}
        className="flex items-center justify-between gap-3 px-4 py-3"
        style={{
          border: '1px dashed var(--color-border)',
          borderRadius: 'var(--radius-md)',
          background: 'var(--color-surface)',
          opacity: 0.8,
        }}
      >
        {/* Set number circle — dashed, muted */}
        <div className="flex items-center gap-3 min-w-0">
          <span
            className="shrink-0 w-7 h-7 rounded-full flex items-center justify-center text-sm font-semibold"
            style={{
              border: '1px dashed var(--color-border)',
              color: 'var(--color-muted)',
              fontFamily: 'var(--font-mono)',
            }}
          >
            {set.setIndex}
          </span>
          <div className="flex flex-col min-w-0">
            <span
              className="text-sm font-semibold truncate"
              style={{ color: 'var(--color-muted)' }}
            >
              Skipped ({reasonConfig?.label ?? set.skipReason ?? 'Skipped'})
            </span>
            {set.skipNote && (
              <span className="text-xs truncate max-w-xs" style={{ color: 'var(--color-muted)' }}>
                {set.skipNote}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onUnskip && (
            <button
              type="button"
              onClick={onUnskip}
              aria-label="Undo set skip"
              className="text-sm font-semibold px-3 hover:opacity-70 active:opacity-50 transition-opacity"
              style={{
                minHeight: 'var(--tap-min)',
                color: 'var(--color-text)',
                transitionDuration: 'var(--duration-fast)',
              }}
            >
              Undo
            </button>
          )}
          <button
            type="button"
            onClick={onDelete}
            aria-label="Delete set"
            className="flex items-center justify-center hover:opacity-70 active:opacity-50 transition-opacity"
            style={{
              minHeight: 'var(--tap-min)',
              minWidth: 'var(--tap-min)',
              color: 'var(--color-muted)',
              transitionDuration: 'var(--duration-fast)',
            }}
          >
            ✕
          </button>
        </div>
      </div>
    );
  }

  const canCopy =
    onCopy &&
    (set.loadUnit === 'total' || set.loadUnit === 'perHand') &&
    completedWork({ skill: isSkill(set.exercise) }, set) &&
    (amount ?? 0) > 0;
  /* ── Normal / active / done state ──────────────────────────────── */
  const rowBg = isCompleted ? 'var(--color-surface)' : 'var(--color-surface)';
  const rowBorder = isCompleted ? '1px solid var(--color-border)' : '1px solid var(--color-border)';

  return (
    <div
      id={'set-' + set.clientId}
      tabIndex={-1}
      data-testid={`set-row-${set.clientId ?? set.setIndex}`}
      className="set-row flex flex-col gap-2 sm:gap-2.5 p-2 sm:p-3 transition-all duration-150"
      style={{
        background: rowBg,
        border: rowBorder,
        borderRadius: 'var(--radius-md)',
        transitionDuration: 'var(--duration-fast)',
      }}
    >
      {/* Top row: Set number badge, warmup badge, skip & delete */}
      <div className="flex items-center justify-between flex-wrap">
        <div className="flex items-center gap-2">
          {/* Done circle / pending circle / active circle per DESIGN.md state language */}
          <span
            className="w-7 h-7 rounded-full flex items-center justify-center text-sm font-semibold shrink-0 transition-[background,border,color]"
            style={{
              border: isCompleted ? 'none' : '1px solid var(--color-border)',
              background: isCompleted ? 'var(--color-primary)' : 'transparent',
              color: isCompleted ? 'var(--color-on-primary)' : 'var(--color-muted)',
              fontFamily: 'var(--font-mono)',
              transitionDuration: 'var(--duration-fast)',
            }}
            aria-label={isCompleted ? `Set ${set.setIndex} done` : `Set ${set.setIndex} pending`}
          >
            {isCompleted ? (
              /* Check mark SVG */
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                <path
                  d="M2 6l3 3 5-5"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            ) : (
              set.setIndex
            )}
          </span>

          {/* Warm-up badge — outlined "W" per DESIGN.md */}
          {set.isWarmup && (
            <span
              className="text-xs font-semibold px-2 py-0.5"
              style={{
                border: '1px solid var(--color-border)',
                borderRadius: 'var(--radius-sm)',
                color: 'var(--color-muted)',
                fontSize: 'var(--text-overline)',
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
              }}
            >
              W
            </span>
          )}

          {/* Warmup toggle */}
          <button
            type="button"
            aria-label={set.isWarmup ? 'Set as working' : 'Set as warmup'}
            onClick={() => onUpdate({ isWarmup: !set.isWarmup })}
            className="text-xs font-semibold px-1 min-w-11 hover:opacity-70 active:opacity-50 transition-opacity"
            style={{
              minHeight: 'var(--tap-min)',
              color: 'var(--color-muted)',
              transitionDuration: 'var(--duration-fast)',
            }}
          >
            {set.isWarmup ? 'Warmup' : 'Working'}
          </button>
        </div>

        <div className="flex items-center gap-1">
          {canCopy && (
            <button
              type="button"
              id={'copy-' + set.clientId}
              className="min-w-11 text-sm font-semibold disabled:opacity-50"
              aria-label="Copy set"
              aria-haspopup="dialog"
              disabled={!!invalid || !parseReps(localReps)}
              onClick={() =>
                onCopy({
                  ...set,
                  load: hold ? set.load : parseLoad(localLoad),
                  ...amountPatch(parseReps(localReps)),
                })
              }
            >
              Copy
            </button>
          )}
          {onSkip && (
            <button
              type="button"
              onClick={onSkip}
              aria-label="Skip set"
              className="min-w-[44px] text-sm font-semibold px-2 hover:opacity-70 active:opacity-50 transition-opacity"
              style={{
                minHeight: 'var(--tap-min)',
                color: 'var(--color-muted)',
                transitionDuration: 'var(--duration-fast)',
              }}
            >
              Skip
            </button>
          )}
          <button
            type="button"
            onClick={onDelete}
            aria-label="Delete set"
            className="flex items-center justify-center hover:opacity-70 active:opacity-50 transition-opacity"
            style={{
              minHeight: 'var(--tap-min)',
              minWidth: 'var(--tap-min)',
              color: 'var(--color-muted)',
              transitionDuration: 'var(--duration-fast)',
            }}
          >
            ✕
          </button>
        </div>
      </div>

      {invalid && <p role="alert">{invalid}</p>}
      {recordMessage && !invalid && (
        <p className="text-sm font-semibold break-words" data-testid="set-record">
          {recordMessage}
        </p>
      )}
      {isSkill(set.exercise) && (
        <input
          aria-label="Assistance"
          placeholder="Assistance (optional)"
          className="w-full p-2 bg-surface-raised"
          maxLength={80}
          defaultValue={set.assistance}
          onBlur={(e) => {
            if (e.target.value !== (set.assistance ?? '')) onUpdate({ assistance: e.target.value });
          }}
        />
      )}
      {/* Load & Reps steppers row */}
      <div
        className={`set-steppers grid grid-cols-2 gap-2 sm:gap-3 ${gym ? 'items-end' : ''} ${gym && step ? 'gym-steppers' : ''}`}
      >
        {!hold && (
          <div className="flex flex-col gap-1">
            <label
              className="font-semibold tracking-[0.08em] uppercase"
              style={{ fontSize: 'var(--text-overline)', color: 'var(--color-muted)' }}
            >
              {gym ? gymLoadLabel(set.exercise) : loadLabel(set.exercise, set.loadUnit)}
            </label>
            <div
              className="flex items-stretch overflow-hidden"
              style={{
                height: 'var(--stepper-button)',
                border: '1px solid var(--color-border)',
                borderRadius: 'var(--radius-md)',
                background: 'var(--color-surface)',
              }}
            >
              {step && (
                <StepBtn label={`-${step}`} onClick={() => handleStepLoad(-step)}>
                  {String(step).length > 4 ? '−' : `−${step}`}
                </StepBtn>
              )}
              <input
                type="number"
                min={0}
                max={200}
                step="any"
                inputMode="decimal"
                value={localLoad}
                aria-label="Load (kg)"
                onFocus={() => {
                  isEditingLoadRef.current = true;
                }}
                onChange={(e) => handleLoadInput(e.target.value)}
                onBlur={handleLoadBlur}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                }}
                placeholder="—"
                style={setValueStyle}
              />
              {step && (
                <StepBtn label={`+${step}`} onClick={() => handleStepLoad(step)}>
                  {String(step).length > 4 ? '+' : `+${step}`}
                </StepBtn>
              )}
            </div>
          </div>
        )}
        <div className="flex flex-col gap-1">
          <label
            className="font-semibold tracking-[0.08em] uppercase"
            style={{ fontSize: 'var(--text-overline)', color: 'var(--color-muted)' }}
          >
            {hold
              ? 'Seconds'
              : gym && gymExercise(set.exercise)?.perSide
                ? 'Reps per side'
                : 'Reps'}
          </label>
          <div
            className="flex items-stretch overflow-hidden"
            style={{
              height: 'var(--stepper-button)',
              border: '1px solid var(--color-border)',
              borderRadius: 'var(--radius-md)',
              background: 'var(--color-surface)',
            }}
          >
            <StepBtn label="-1" onClick={() => handleStepReps(-1)}>
              −1
            </StepBtn>
            <input
              type="number"
              inputMode="numeric"
              value={localReps}
              aria-label={
                hold
                  ? 'Seconds'
                  : gym && gymExercise(set.exercise)?.perSide
                    ? 'Reps per side'
                    : 'Reps'
              }
              min={1}
              max={max}
              onFocus={() => {
                isEditingRepsRef.current = true;
              }}
              onChange={(e) => handleRepsInput(e.target.value)}
              onBlur={handleRepsBlur}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur();
              }}
              placeholder="—"
              style={setValueStyle}
            />
            <StepBtn label="+1" onClick={() => handleStepReps(1)}>
              +1
            </StepBtn>
          </div>
        </div>
      </div>

      {/* RIR chips row */}
      <div className="flex flex-col gap-1">
        <label
          className="font-semibold tracking-[0.08em] uppercase"
          style={{ fontSize: 'var(--text-overline)', color: 'var(--color-muted)' }}
        >
          {set.isWarmup ? 'RIR · Optional for warm-ups' : 'RIR · Tap to confirm set'}
        </label>
        <div
          className={gym ? 'gym-rir grid grid-cols-6 gap-1' : 'flex items-center gap-1.5 sm:gap-2'}
        >
          {(gym ? GYM_RIR_OPTIONS : RIR_OPTIONS)
            .filter((rir) => set.exercise !== 'assisted-pistol-squat' || rir >= 3)
            .map((rir) => {
              const isSelected = set.rir === rir;
              const label = !gym && rir === 3 ? '3+' : String(rir);
              return (
                <button
                  key={rir}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={(e) => {
                    handleRirSelect(rir);
                    if (set.rir !== rir && onLogged) {
                      // On narrow screens the load and reps stack above the rating.
                      // Keep both in reach when the dock appears, with RIR taking priority.
                      e.currentTarget.closest('.set-row')?.scrollIntoView?.({ block: 'nearest' });
                      e.currentTarget.scrollIntoView?.({ block: 'nearest' });
                    }
                  }}
                  className="flex-1 min-w-0 flex items-center justify-center font-semibold select-none active:scale-95 transition-all duration-150"
                  style={{
                    minHeight: 'var(--tap-min)',
                    height: 'var(--tap-min)',
                    scrollMarginBottom: 'max(0px, 216px - var(--dock-clearance))',
                    borderRadius: 'var(--radius-md)',
                    background: isSelected ? 'var(--color-primary)' : 'var(--color-surface)',
                    color: isSelected ? 'var(--color-on-primary)' : 'var(--color-muted)',
                    border: isSelected
                      ? '1px solid var(--color-primary)'
                      : '1px solid var(--color-border)',
                    fontFamily: 'var(--font-mono)',
                    fontSize: 'clamp(0.95rem, 3.2vw, 1.25rem)',
                    transitionDuration: 'var(--duration-fast)',
                    touchAction: 'manipulation',
                  }}
                >
                  {label}
                </button>
              );
            })}
        </div>
      </div>
    </div>
  );
};

SetRowComponent.displayName = 'SetRow';
export const SetRow = React.memo(SetRowComponent);
