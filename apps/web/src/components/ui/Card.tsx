import React from 'react';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'default' | 'interactive' | 'gold' | 'success';
}

export const Card: React.FC<CardProps> = ({
  children,
  className = '',
  variant = 'default',
  ...props
}) => {
  const variantStyles = {
    default: 'bg-slate-800/80 border-slate-700/60 shadow-lg shadow-black/20',
    interactive:
      'bg-slate-800/80 border-slate-700/60 hover:border-slate-600 active:scale-[0.99] transition-all duration-150 cursor-pointer shadow-lg shadow-black/20',
    gold: 'bg-gradient-to-br from-amber-500/10 via-slate-800/90 to-slate-900/90 border-amber-500/30 shadow-lg shadow-amber-950/20',
    success: 'bg-emerald-950/20 border-emerald-500/30 shadow-lg shadow-emerald-950/10',
  };

  return (
    <div
      className={`rounded-2xl border backdrop-blur-sm p-4 sm:p-5 transition-colors duration-150 ${variantStyles[variant]} ${className}`}
      {...props}
    >
      {children}
    </div>
  );
};

