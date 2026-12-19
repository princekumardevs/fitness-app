import React from 'react';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** primary – filled primary/on-primary | secondary – surface + 1px border | ghost – text only | danger – danger text on secondary */
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  fullWidth?: boolean;
  isLoading?: boolean;
  icon?: React.ReactNode;
}

export const Button: React.FC<ButtonProps> = ({
  children,
  variant = 'secondary',
  size = 'md',
  fullWidth = false,
  isLoading = false,
  icon,
  className = '',
  disabled,
  ...props
}) => {
  // Base: 48px control height, radius-md, label font (1rem 600), all interactive states
  const base =
    'relative inline-flex items-center justify-center font-semibold select-none ' +
    'rounded-md transition-all duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)] ' +
    'disabled:opacity-50 disabled:pointer-events-none active:scale-[0.97]';

  // Durations: hover/press = fast (120ms), via CSS var
  const variantStyles: Record<string, string> = {
    primary:
      'bg-[var(--color-primary)] text-[var(--color-on-primary)] ' +
      'hover:opacity-90 active:opacity-80',
    secondary:
      'bg-[var(--color-surface)] text-[var(--color-text)] border border-[var(--color-border)] ' +
      'hover:bg-[var(--color-surface-raised)] active:opacity-80',
    ghost:
      'bg-transparent text-[var(--color-text)] ' +
      'hover:bg-[var(--color-surface)] active:bg-[var(--color-surface-raised)]',
    danger:
      'bg-[var(--color-surface)] text-[var(--color-danger)] border border-[var(--color-border)] ' +
      'hover:bg-[var(--color-surface-raised)] active:opacity-80',
  };

  const sizeStyles: Record<string, string> = {
    sm: 'text-xs sm:text-sm min-h-[var(--tap-min)] px-3 sm:px-4 gap-1.5 sm:gap-2',
    md: 'text-sm sm:text-base min-h-[var(--control-height)] px-4 sm:px-6 gap-2',
    lg: 'text-base min-h-[var(--control-height)] px-5 sm:px-8 gap-2.5',
  };

  return (
    <button
      className={[
        base,
        variantStyles[variant],
        sizeStyles[size],
        fullWidth ? 'w-full' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      style={{
        transitionDuration: 'var(--duration-fast)',
        transitionTimingFunction: 'var(--ease)',
      }}
      disabled={disabled || isLoading}
      {...props}
    >
      {isLoading ? (
        <span
          aria-hidden="true"
          className="inline-block w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin shrink-0"
        />
      ) : (
        icon && <span className="shrink-0">{icon}</span>
      )}
      <span className="inline-flex items-center justify-center gap-1.5 leading-tight">
        {children}
      </span>
    </button>
  );
};
