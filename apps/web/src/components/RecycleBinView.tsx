import React, { useMemo } from 'react';
import type { ISession, IPlanDay } from '@fitness-app/shared';
import { Card, CardSkeleton, Button } from './ui/index.ts';

export interface RecycleBinItem extends ISession {
  setCount?: number;
}

export interface RecycleBinViewProps {
  items: RecycleBinItem[];
  planDays: IPlanDay[];
  isLoading?: boolean;
  isRestoring?: boolean;
  restoringId?: string | null;
  onRestore: (sessionId: string) => void;
  onBack: () => void;
}

/** Formats YYYY-MM-DD into "Weekday, Month Day, Year" */
function formatDateFull(dateStr?: string): string {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  if (parts.length < 3) return dateStr;
  const year = parseInt(parts[0] ?? '2026', 10);
  const month = parseInt(parts[1] ?? '1', 10) - 1;
  const day = parseInt(parts[2] ?? '1', 10);
  const d = new Date(year, month, day);
  return d.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

/** Calculates days left until 30-day purge */
function getDaysRemaining(deletedAt?: string | Date): number {
  if (!deletedAt) return 30;
  const deletedTime = new Date(deletedAt).getTime();
  const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
  const expiresAt = deletedTime + thirtyDaysMs;
  const msRemaining = expiresAt - Date.now();
  return Math.max(0, Math.ceil(msRemaining / (24 * 60 * 60 * 1000)));
}

export const RecycleBinView: React.FC<RecycleBinViewProps> = ({
  items,
  planDays,
  isLoading = false,
  isRestoring = false,
  restoringId = null,
  onRestore,
  onBack,
}) => {
  const planDayNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const pd of planDays) {
      map.set(pd.key, pd.name);
    }
    return map;
  }, [planDays]);

  if (isLoading) {
    return (
      <div className="flex flex-col gap-4 w-full max-w-xl mx-auto pb-28 pt-2 px-3 sm:px-4">
        <header className="flex items-center gap-3 border-b border-border pb-3">
          <Button variant="ghost" size="sm" onClick={onBack} className="min-h-[48px]">
            ← Back to History
          </Button>
        </header>
        <CardSkeleton className="h-24" />
        <CardSkeleton className="h-24" />
        <CardSkeleton className="h-24" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5 w-full max-w-xl mx-auto pb-28 pt-2 px-3 sm:px-4">
      {/* Top Header */}
      <header className="flex items-center justify-between gap-3 border-b border-border pb-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to History"
          className="text-xs font-semibold text-muted hover:text-primary min-h-[48px] px-3 rounded-md hover:bg-surface-raised transition-colors flex items-center gap-1.5"
        >
          <span className="text-sm">←</span>
          <span>History</span>
        </button>

        <span className="text-xs font-mono font-medium text-muted bg-surface-raised px-2.5 py-1 rounded-full border border-border">
          30-Day Retention
        </span>
      </header>

      {/* Screen Title */}
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold text-primary tracking-tight">Recycle Bin</h1>
        <p className="text-xs text-muted">
          Deleted workouts from the last 30 days. You can restore them anytime before they expire.
        </p>
      </div>

      {/* Empty State */}
      {items.length === 0 ? (
        <Card className="flex flex-col items-center justify-center p-8 sm:p-12 text-center gap-3 bg-surface border border-border rounded-lg">
          <div className="w-14 h-14 rounded-md bg-surface-raised border border-border flex items-center justify-center text-muted">
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polyline points="3 6 5 6 21 6" />
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
            </svg>
          </div>
          <div className="flex flex-col gap-1">
            <h2 className="text-base font-semibold text-primary">Recycle Bin is empty</h2>
            <p className="text-xs text-muted max-w-xs">
              Deleted workouts from the last 30 days will appear here. You have no deleted workouts.
            </p>
          </div>
          <Button variant="ghost" size="sm" onClick={onBack} className="min-h-[48px] mt-2">
            ← Back to History
          </Button>
        </Card>
      ) : (
        /* Deleted Sessions List */
        <div className="flex flex-col gap-3">
          {items.map((item) => {
            const planDayName =
              item.prescription?.name ?? planDayNameMap.get(item.planDayKey) ?? item.planDayKey;
            const daysLeft = getDaysRemaining(item.deletedAt);
            const isItemRestoring = isRestoring && restoringId === item._id;

            return (
              <Card
                key={item._id}
                className="flex items-center justify-between p-4 bg-surface border border-border rounded-lg gap-3"
              >
                {/* Session Info */}
                <div className="flex flex-col gap-1.5 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded-md bg-surface-raised text-primary border border-border shrink-0">
                      {item.planDayKey}
                    </span>
                    <span className="text-sm font-semibold text-primary truncate">
                      {planDayName}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 text-xs text-muted font-mono">
                    <span>{formatDateFull(item.date)}</span>
                    <span className="text-border">•</span>
                    <span className="font-semibold text-primary tabular-nums">
                      {item.setCount ?? 0} {item.setCount === 1 ? 'set' : 'sets'}
                    </span>
                  </div>

                  {/* Days remaining indicator */}
                  <div className="flex items-center gap-1.5 text-xs font-mono">
                    <span
                      className={`px-2 py-0.5 rounded-md border ${
                        daysLeft <= 3
                          ? 'bg-danger/10 border-danger/30 text-danger font-semibold'
                          : 'bg-surface-raised border-border text-muted font-medium'
                      }`}
                    >
                      {daysLeft === 0
                        ? 'Expires today'
                        : `${daysLeft} day${daysLeft === 1 ? '' : 's'} left`}
                    </span>
                  </div>
                </div>

                {/* Restore Button */}
                <Button
                  variant="primary"
                  size="md"
                  isLoading={isItemRestoring}
                  onClick={() => item._id && onRestore(item._id)}
                  aria-label={`Restore ${planDayName} workout`}
                  className="shrink-0 px-4 font-semibold"
                >
                  Restore
                </Button>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
};
