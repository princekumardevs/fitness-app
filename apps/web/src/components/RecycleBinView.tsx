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
      <div className="flex flex-col gap-4 w-full max-w-md md:max-w-2xl mx-auto pb-28 pt-2 px-3 sm:px-4">
        <header className="flex items-center gap-3 border-b border-slate-800 pb-3">
          <Button variant="ghost" size="sm" onClick={onBack} className="min-h-[44px]">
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
    <div className="flex flex-col gap-5 w-full max-w-md md:max-w-2xl mx-auto pb-28 pt-2 px-3 sm:px-4">
      {/* Top Header */}
      <header className="flex items-center justify-between gap-3 border-b border-slate-800 pb-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to History"
          className="text-xs font-bold text-slate-400 hover:text-slate-100 min-h-[44px] px-2.5 rounded-xl hover:bg-slate-800/80 transition-colors flex items-center gap-1.5 active:scale-95"
        >
          <span className="text-sm">←</span>
          <span>History</span>
        </button>

        <span className="text-xs font-semibold text-slate-400 bg-slate-800/80 px-2.5 py-1 rounded-full border border-slate-700/60">
          30-Day Retention
        </span>
      </header>

      {/* Screen Title */}
      <div className="flex flex-col gap-1">
        <h1 className="text-xl sm:text-2xl font-black text-slate-100 tracking-tight flex items-center gap-2">
          <span>Recycle Bin</span>
          <span className="text-amber-400">🗑️</span>
        </h1>
        <p className="text-xs text-slate-400">
          Deleted workouts from the last 30 days. You can restore them anytime before they expire.
        </p>
      </div>

      {/* Empty State */}
      {items.length === 0 ? (
        <Card className="flex flex-col items-center justify-center p-8 sm:p-12 text-center gap-3 bg-slate-900/60 border-slate-800">
          <div className="w-14 h-14 rounded-2xl bg-slate-800/80 border border-slate-700/60 flex items-center justify-center text-2xl text-slate-400 shadow-inner">
            🗑️
          </div>
          <div className="flex flex-col gap-1">
            <h2 className="text-base font-bold text-slate-200">Recycle Bin is empty</h2>
            <p className="text-xs text-slate-500 max-w-xs">
              Deleted workouts from the last 30 days will appear here. You have no deleted workouts.
            </p>
          </div>
          <Button variant="ghost" size="sm" onClick={onBack} className="min-h-[44px] mt-2">
            ← Back to History
          </Button>
        </Card>
      ) : (
        /* Deleted Sessions List */
        <div className="flex flex-col gap-3">
          {items.map((item) => {
            const planDayName = planDayNameMap.get(item.planDayKey) ?? item.planDayKey;
            const daysLeft = getDaysRemaining(item.deletedAt);
            const isItemRestoring = isRestoring && restoringId === item._id;

            return (
              <Card
                key={item._id}
                className="flex items-center justify-between p-4 bg-slate-850 border-slate-750 gap-3 hover:border-slate-700 transition-colors"
              >
                {/* Session Info */}
                <div className="flex flex-col gap-1.5 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-black px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-400 border border-amber-500/40 shrink-0">
                      {item.planDayKey}
                    </span>
                    <span className="text-sm font-black text-slate-100 truncate">
                      {planDayName}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 text-xs text-slate-400">
                    <span>{formatDateFull(item.date)}</span>
                    <span className="text-slate-600">•</span>
                    <span className="font-semibold text-slate-300">
                      {item.setCount ?? 0} {item.setCount === 1 ? 'set' : 'sets'}
                    </span>
                  </div>

                  {/* Days remaining indicator */}
                  <div className="flex items-center gap-1.5 text-[11px] font-bold">
                    <span
                      className={`px-2 py-0.5 rounded-md border ${
                        daysLeft <= 3
                          ? 'bg-rose-500/10 border-rose-500/30 text-rose-400'
                          : 'bg-slate-800 border-slate-700/60 text-slate-400'
                      }`}
                    >
                      {daysLeft === 0 ? 'Expires today' : `${daysLeft} days left`}
                    </span>
                  </div>
                </div>

                {/* Restore Button */}
                <Button
                  variant="primary"
                  size="sm"
                  isLoading={isItemRestoring}
                  onClick={() => item._id && onRestore(item._id)}
                  aria-label={`Restore ${planDayName} workout`}
                  className="shrink-0 min-h-[44px] px-4 font-bold shadow-sm"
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
