import React from 'react';

/** Pre-composed card-shaped skeleton — reserves space to avoid layout shift. */
export const CardSkeleton: React.FC<{ className?: string }> = ({ className = '' }) => {
  return (
    <div
      className={`rounded-lg border border-[var(--color-border)] p-4 flex flex-col gap-3 ${className}`}
      style={{ background: 'var(--color-surface)' }}
    >
      <div className="flex items-center justify-between">
        <div className="h-5 rounded-md skeleton-shimmer animate-pulse w-1/3" />
        <div className="h-4 rounded-md skeleton-shimmer animate-pulse w-16" />
      </div>
      <div className="h-10 rounded-md skeleton-shimmer animate-pulse w-full" />
      <div className="h-16 rounded-md skeleton-shimmer animate-pulse w-full" />
    </div>
  );
};
