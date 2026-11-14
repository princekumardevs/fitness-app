import React from 'react';

export interface SkeletonProps {
  className?: string;
  count?: number;
}

/**
 * Skeleton loader — surface-raised color with 1.2s shimmer.
 * Shimmer is disabled automatically when prefers-reduced-motion is set
 * (handled in index.css .skeleton-shimmer rule).
 */
export const Skeleton: React.FC<SkeletonProps> = ({ className = 'h-12 w-full', count = 1 }) => {
  return (
    <>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className={`rounded-md skeleton-shimmer animate-pulse ${className}`} />
      ))}
    </>
  );
};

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
