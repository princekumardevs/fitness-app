import React from 'react';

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
  const handleDecrement = () => {
    const next = Math.max(min, Math.round((value - step) * 100) / 100);
    onChange(next);
  };

  const handleIncrement = () => {
    const next = Math.round((value + step) * 100) / 100;
    if (max !== undefined && next > max) return;
    onChange(next);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    if (raw === '') {
      onChange(0);
      return;
    }
    const parsed = inputMode === 'numeric' ? parseInt(raw, 10) : parseFloat(raw);
    if (!isNaN(parsed)) {
      onChange(Math.max(min, parsed));
    }
  };

  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      {label && (
        <label htmlFor={id} className="text-xs font-semibold text-slate-300">
          {label} {unit && <span className="text-slate-500 font-normal">({unit})</span>}
        </label>
      )}

      <div className="flex items-center bg-slate-900/90 border border-slate-700/80 rounded-xl overflow-hidden shadow-inner focus-within:border-amber-500/80 transition-colors duration-150">
        <button
          type="button"
          aria-label={label ? `Decrease ${label}` : 'Decrease'}
          onClick={handleDecrement}
          disabled={value <= min}
          className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-300 hover:text-white active:bg-slate-800 disabled:opacity-30 disabled:pointer-events-none transition-colors duration-150 font-black text-lg select-none"
        >
          −
        </button>

        <div className="flex-1 flex items-center justify-center px-1">
          <input
            id={id}
            type="number"
            step={step}
            min={min}
            max={max}
            inputMode={inputMode}
            value={value === 0 ? '' : value}
            placeholder="0"
            onChange={handleInputChange}
            className="w-full text-center bg-transparent font-bold text-slate-100 text-base tabular-nums focus:outline-none select-all py-2 min-h-[44px]"
          />
        </div>

        <button
          type="button"
          aria-label={label ? `Increase ${label}` : 'Increase'}
          onClick={handleIncrement}
          disabled={max !== undefined && value >= max}
          className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-300 hover:text-white active:bg-slate-800 disabled:opacity-30 disabled:pointer-events-none transition-colors duration-150 font-black text-lg select-none"
        >
          +
        </button>
      </div>
    </div>
  );
};

