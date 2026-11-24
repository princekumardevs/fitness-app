import React, { useRef, useCallback, useEffect } from 'react';

export interface StepperProps {
  id?: string;
  label?: string;
  value: number;
  step?: number;
  min?: number;
  max?: number;
  unit?: string;
  onChange: (val: number) => void;
  className?: string;
  inputMode?: 'decimal' | 'numeric';
}

/**
 * Load stepper — DESIGN.md spec:
 * - Minus / plus buttons: 56px × 56px, surface-raised background, radius-md
 * - Value display: 56px tall, JetBrains Mono 20px (data typography)
 * - Step 2.5 for loads, tap number to type, long-press to repeat
 * - inputmode="decimal" for load, "numeric" for reps
 */
export const Stepper: React.FC<StepperProps> = ({
  id,
  label,
  value,
  step = 1,
  min = 0,
  max,
  unit,
  onChange,
  className = '',
  inputMode = 'decimal',
}) => {
  const longPressRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const valueRef = useRef(value);
  valueRef.current = value;

  const clamp = useCallback(
    (v: number) => {
      const rounded = Math.round(v * 100) / 100;
      const clamped = Math.max(min, rounded);
      return max !== undefined ? Math.min(max, clamped) : clamped;
    },
    [min, max],
  );

  const decrement = useCallback(() => {
    const next = clamp(valueRef.current - step);
    valueRef.current = next;
    onChange(next);
  }, [step, clamp, onChange]);

  const increment = useCallback(() => {
    const next = clamp(valueRef.current + step);
    valueRef.current = next;
    onChange(next);
  }, [step, clamp, onChange]);

  const startLongPress = (action: () => void) => {
    action();
    if (longPressRef.current) clearInterval(longPressRef.current);
    longPressRef.current = setInterval(action, 150);
  };

  const stopLongPress = () => {
    if (longPressRef.current) {
      clearInterval(longPressRef.current);
      longPressRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      if (longPressRef.current) {
        clearInterval(longPressRef.current);
        longPressRef.current = null;
      }
    };
  }, []);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    if (raw === '') {
      onChange(min);
      return;
    }
    const parsed = inputMode === 'numeric' ? parseInt(raw, 10) : parseFloat(raw);
    if (!isNaN(parsed)) onChange(clamp(parsed));
  };

  const displayValue =
    value === 0 ? '' : inputMode === 'decimal' ? value.toFixed(1) : String(value);

  return (
    <div className={`flex flex-col gap-[var(--space-1)] ${className}`}>
      {label && (
        <label htmlFor={id} className="text-sm font-semibold text-[var(--color-text)]">
          {label}
          {unit && <span className="font-normal text-[var(--color-muted)] ml-1">({unit})</span>}
        </label>
      )}

      <div
        className="flex items-stretch rounded-md border border-[var(--color-border)] overflow-hidden"
        style={{ height: 'var(--stepper-button)' }}
      >
        {/* Minus */}
        <button
          type="button"
          aria-label={label ? `Decrease ${label}` : 'Decrease'}
          onPointerDown={() => startLongPress(decrement)}
          onPointerUp={stopLongPress}
          onPointerLeave={stopLongPress}
          onPointerCancel={stopLongPress}
          disabled={value <= min}
          className="flex items-center justify-center bg-[var(--color-surface-raised)] text-[var(--color-text)] text-xl font-bold
            disabled:opacity-50 disabled:pointer-events-none
            hover:opacity-80 active:opacity-60
            transition-opacity focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
          style={{
            width: 'var(--stepper-button)',
            minWidth: 'var(--stepper-button)',
            transitionDuration: 'var(--duration-fast)',
            touchAction: 'manipulation',
          }}
        >
          −
        </button>

        {/* Value input – mono data typography */}
        <input
          id={id}
          type="number"
          step={step}
          min={min}
          max={max}
          inputMode={inputMode}
          value={displayValue}
          placeholder="0"
          onChange={handleInputChange}
          className="flex-1 text-center bg-[var(--color-surface)] text-[var(--color-text)] focus:outline-none select-all"
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: 'var(--text-h3)' /* 1.25rem = data token */,
            fontWeight: 600,
            fontVariantNumeric: 'tabular-nums',
          }}
        />

        {/* Plus */}
        <button
          type="button"
          aria-label={label ? `Increase ${label}` : 'Increase'}
          onPointerDown={() => startLongPress(increment)}
          onPointerUp={stopLongPress}
          onPointerLeave={stopLongPress}
          onPointerCancel={stopLongPress}
          disabled={max !== undefined && value >= max}
          className="flex items-center justify-center bg-[var(--color-surface-raised)] text-[var(--color-text)] text-xl font-bold
            disabled:opacity-50 disabled:pointer-events-none
            hover:opacity-80 active:opacity-60
            transition-opacity focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
          style={{
            width: 'var(--stepper-button)',
            minWidth: 'var(--stepper-button)',
            transitionDuration: 'var(--duration-fast)',
            touchAction: 'manipulation',
          }}
        >
          +
        </button>
      </div>
    </div>
  );
};
