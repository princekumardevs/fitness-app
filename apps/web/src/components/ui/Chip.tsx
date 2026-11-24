import React from 'react';

export interface ChipProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean;
}

/**
 * RIR chip / filter chip.
 * - Active: primary fill + on-primary text
 * - Inactive: surface + 1px border + muted text
 * Height 44px, radius full (9999px), overline label font.
 */
export const Chip: React.FC<ChipProps> = ({
  children,
  active = false,
  className = '',
  ...props
}) => {
  const base =
    'min-h-[var(--tap-min)] min-w-[var(--tap-min)] px-4 rounded-full text-overline font-semibold tracking-[0.08em] uppercase ' +
    'inline-flex items-center justify-center select-none ' +
    'transition-[transform,opacity] active:scale-[0.98] ' +
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]';

  const variantStyles = active
    ? 'bg-[var(--color-primary)] text-[var(--color-on-primary)] border border-[var(--color-primary)]'
    : 'bg-[var(--color-surface)] text-[var(--color-muted)] border border-[var(--color-border)] hover:opacity-80';

  return (
    <button
      type="button"
      className={[base, variantStyles, className].filter(Boolean).join(' ')}
      style={{
        transitionDuration: 'var(--duration-fast)',
        transitionTimingFunction: 'var(--ease)',
        touchAction: 'manipulation',
      }}
      aria-pressed={active}
      {...props}
    >
      {children}
    </button>
  );
};
