import React from 'react';

export interface SkeletonProps {
  className?: string;
  count?: number;
}

export const Skeleton: React.FC<SkeletonProps> = ({ className = 'h-12 w-full', count = 1 }) => {
  return (
    <>
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className={`bg-slate-800/80 border border-slate-700/40 rounded-2xl animate-pulse ${className}`}
        />
      ))}
    </>
  );
};

export const CardSkeleton: React.FC<{ className?: string }> = ({ className = '' }) => {
  return (
    <div
      className={`bg-slate-800/60 border border-slate-700/50 rounded-2xl p-5 flex flex-col gap-3 animate-pulse ${className}`}
    >
      <div className="flex items-center justify-between">
        <div className="h-5 bg-slate-700/60 rounded-md w-1/3" />
        <div className="h-4 bg-slate-700/50 rounded-md w-16" />
      </div>
      <div className="h-10 bg-slate-700/40 rounded-xl w-full" />
      <div className="h-16 bg-slate-700/30 rounded-xl w-full" />
    </div>
  );
};

