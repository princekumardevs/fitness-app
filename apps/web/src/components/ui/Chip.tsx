import React from 'react';

export interface ChipProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean;
  variant?: 'default' | 'gold' | 'success' | 'warmup';
}

export const Chip: React.FC<ChipProps> = ({
  children,
  active = false,
  variant = 'default',
  className = '',
  ...props
}) => {
  const getVariantStyles = () => {
    if (active) {
      switch (variant) {
        case 'gold':
        case 'default':
          return 'bg-amber-500 text-slate-950 font-black border-amber-400 shadow-md shadow-amber-500/20';
        case 'success':
          return 'bg-emerald-500 text-white font-black border-emerald-400 shadow-md shadow-emerald-500/20';
        case 'warmup':
          return 'bg-amber-400 text-slate-950 font-black border-amber-300';
      }
    }

    return 'bg-slate-800/90 text-slate-400 hover:text-slate-100 hover:bg-slate-700/80 border-slate-700/60 font-medium';
  };

  return (
    <button
      type="button"
      className={`min-h-[44px] min-w-[44px] px-3.5 py-2 rounded-xl text-xs sm:text-sm border transition-all duration-150 inline-flex items-center justify-center select-none active:scale-95 ${getVariantStyles()} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
};

