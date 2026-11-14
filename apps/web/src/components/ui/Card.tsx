import React from 'react';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  /** interactive – whole card is a tappable target with visible focus ring */
  variant?: 'default' | 'interactive';
  /** Use surface-raised background (e.g. for sheets / toasts) */
  raised?: boolean;
}

export const Card: React.FC<CardProps> = ({
  children,
  className = '',
  variant = 'default',
  raised = false,
  ...props
}) => {
  const bg = raised ? 'bg-[var(--color-surface-raised)]' : 'bg-[var(--color-surface)]';

  const interactiveStyles =
    variant === 'interactive'
      ? 'cursor-pointer hover:opacity-90 active:scale-[0.99] transition-[transform,opacity] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]'
      : '';

  return (
    <div
      className={[
        'rounded-lg border border-[var(--color-border)] p-4',
        bg,
        interactiveStyles,
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      style={
        variant === 'interactive'
          ? { transitionDuration: 'var(--duration-fast)', transitionTimingFunction: 'var(--ease)' }
          : undefined
      }
      {...props}
    >
      {children}
    </div>
  );
};
