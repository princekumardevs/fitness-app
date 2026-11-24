import React, { useState, useEffect, useRef } from 'react';
import type { ISetLog } from '@fitness-app/shared';
import { REASON_CONFIG } from './SkipBottomSheet.tsx';

interface SetRowProps {
  set: ISetLog;
  onUpdate: (updated: Partial<ISetLog>) => void;
  onDelete: () => void;
  onLogged?: () => void;
  onSkip?: () => void;
  onUnskip?: () => void;
}

const RIR_OPTIONS = [0, 1, 2, 3] as const;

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

/** Stepper button (minus/plus) used inside SetRow — responsive 34-48px width, 56px height */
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
      width: 'clamp(34px, 9vw, 48px)',
      minWidth: 'clamp(34px, 9vw, 48px)',
      height: 'var(--stepper-button)',
      background: 'var(--color-surface-raised)',
      color: 'var(--color-text)',
      fontFamily: 'var(--font-mono)',
      fontSize: 'clamp(0.75rem, 2.5vw, 0.875rem)',
      fontWeight: 700,
      transitionDuration: 'var(--duration-fast)',
      touchAction: 'manipulation',
    }}
  >
    {children}
  </button>
);

const SetRowComponent: React.FC<SetRowProps> = ({
  set,
  onUpdate,
  onDelete,
  onLogged,
  onSkip,
  onUnskip,
}) => {
  const isCompleted = set.rir !== undefined;
  const isSkipped = set.status === 'skipped';
  const reasonConfig = set.skipReason ? REASON_CONFIG[set.skipReason] : null;

  // Local state to prevent re-rendering parents on each keystroke
  const [localLoad, setLocalLoad] = useState<string>(() =>
    set.load !== undefined ? String(set.load) : '',
  );
  const [localReps, setLocalReps] = useState<string>(() =>
    set.reps !== undefined ? String(set.reps) : '',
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
      setLocalReps(set.reps !== undefined ? String(set.reps) : '');
    }
  }, [set.reps]);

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

  const handleLoadFocus = () => {
    isEditingLoadRef.current = true;
  };

  const handleLoadInput = (valStr: string) => {
    setLocalLoad(valStr);
    const parsed = parseFloat(valStr);
    if (!isNaN(parsed)) triggerDebouncedUpdate({ load: Math.max(0, Math.round(parsed * 10) / 10) });
  };

  const handleLoadBlur = () => {
    isEditingLoadRef.current = false;
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    const parsed = parseFloat(localLoad);
    const finalVal = isNaN(parsed) ? 0 : Math.max(0, Math.round(parsed * 10) / 10);
    setLocalLoad(String(finalVal));
    if (finalVal !== set.load) onUpdate({ load: finalVal });
  };

  const handleStepLoad = (delta: number) => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    const base = set.load ?? 0;
    const next = Math.max(0, Math.round((base + delta) * 10) / 10);
    setLocalLoad(String(next));
    onUpdate({ load: next });
  };

  const handleRepsFocus = () => {
    isEditingRepsRef.current = true;
  };

  const handleRepsInput = (valStr: string) => {
    setLocalReps(valStr);
    const parsed = parseInt(valStr, 10);
    if (!isNaN(parsed)) triggerDebouncedUpdate({ reps: Math.max(0, Math.floor(parsed)) });
  };

  const handleRepsBlur = () => {
    isEditingRepsRef.current = false;
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    const parsed = parseInt(localReps, 10);
    const finalVal = isNaN(parsed) ? 0 : Math.max(0, Math.floor(parsed));
    setLocalReps(String(finalVal));
    if (finalVal !== set.reps) onUpdate({ reps: finalVal });
  };

  const handleStepReps = (delta: number) => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    const base = set.reps ?? 0;
    const next = Math.max(0, Math.floor(base + delta));
    setLocalReps(String(next));
    onUpdate({ reps: next });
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

  /* ── Normal / active / done state ──────────────────────────────── */
  const rowBg = isCompleted ? 'var(--color-surface)' : 'var(--color-surface)';
  const rowBorder = isCompleted ? '1px solid var(--color-border)' : '1px solid var(--color-border)';

  return (
    <div
      data-testid={`set-row-${set.clientId ?? set.setIndex}`}
      className="flex flex-col gap-2 sm:gap-2.5 p-2 sm:p-3 transition-all duration-150"
      style={{
        background: rowBg,
        border: rowBorder,
        borderRadius: 'var(--radius-md)',
        transitionDuration: 'var(--duration-fast)',
      }}
    >
      {/* Top row: Set number badge, warmup badge, skip & delete */}
      <div className="flex items-center justify-between">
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
            className="text-xs font-semibold px-3 hover:opacity-70 active:opacity-50 transition-opacity"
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
          {onSkip && (
            <button
              type="button"
              onClick={onSkip}
              aria-label="Skip set"
              className="text-sm font-semibold px-2 hover:opacity-70 active:opacity-50 transition-opacity"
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

      {/* Load & Reps steppers row */}
      <div className="grid grid-cols-2 gap-2 sm:gap-3">
        {/* Load (kg) */}
        <div className="flex flex-col gap-1">
          <label
            className="font-semibold tracking-[0.08em] uppercase"
            style={{ fontSize: 'var(--text-overline)', color: 'var(--color-muted)' }}
          >
            Load (kg)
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
            <StepBtn label="-2.5" onClick={() => handleStepLoad(-2.5)}>
              −2.5
            </StepBtn>
            <input
              type="number"
              step="0.5"
              inputMode="decimal"
              value={localLoad}
              onFocus={handleLoadFocus}
              onChange={(e) => handleLoadInput(e.target.value)}
              onBlur={handleLoadBlur}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleLoadBlur();
              }}
              placeholder="0"
              style={setValueStyle}
            />
            <StepBtn label="+2.5" onClick={() => handleStepLoad(2.5)}>
              +2.5
            </StepBtn>
          </div>
        </div>

        {/* Reps */}
        <div className="flex flex-col gap-1">
          <label
            className="font-semibold tracking-[0.08em] uppercase"
            style={{ fontSize: 'var(--text-overline)', color: 'var(--color-muted)' }}
          >
            Reps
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
              onFocus={handleRepsFocus}
              onChange={(e) => handleRepsInput(e.target.value)}
              onBlur={handleRepsBlur}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleRepsBlur();
              }}
              placeholder="0"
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
          RIR
        </label>
        <div className="flex items-center gap-1.5 sm:gap-2">
          {RIR_OPTIONS.map((rir) => {
            const isSelected = set.rir === rir;
            const label = rir === 3 ? '3+' : String(rir);
            return (
              <button
                key={rir}
                type="button"
                aria-pressed={isSelected}
                onClick={() => handleRirSelect(rir)}
                className="flex-1 min-w-0 flex items-center justify-center font-semibold select-none active:scale-95 transition-all duration-150"
                style={{
                  minHeight: 'var(--tap-min)',
                  height: 'var(--tap-min)',
                  borderRadius: 'var(--radius-full)',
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
