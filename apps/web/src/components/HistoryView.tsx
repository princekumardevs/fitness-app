import React, { useMemo, useRef, useEffect } from 'react';
import type { HistorySessionItem } from '../api/client.ts';
import type { IPlanDay } from '@fitness-app/shared';
import { Card, CardSkeleton, Chip, Button } from './ui/index.ts';
import { REASON_CONFIG } from './SkipBottomSheet.tsx';

export interface HistoryViewProps {
  sessions: HistorySessionItem[];
  planDays: IPlanDay[];
  exercises?: Array<{ slug: string; name: string }>;
  isLoading?: boolean;
  hasNextPage?: boolean;
  isFetchingNextPage?: boolean;
  onFetchNextPage?: () => void;
  selectedPlanDay?: string;
  onSelectPlanDay?: (key: string) => void;
  selectedExercise?: string;
  onSelectExercise?: (slug: string) => void;
  dateRange?: { from?: string; to?: string };
  onChangeDateRange?: (range: { from?: string; to?: string }) => void;
  onSelectSession: (sessionId: string) => void;
  onAddPastSession?: () => void;
  onOpenRecycleBin?: () => void;
  recycleBinCount?: number;
  onUndoSkipSession?: (sessionId: string) => void;
}

/** Formats YYYY-MM-DD into "Month Year", e.g. "November 2026" */
function getMonthYearHeader(dateStr: string): string {
  if (!dateStr) return 'Other';
  const parts = dateStr.split('-');
  if (parts.length < 2) return dateStr;
  const year = parseInt(parts[0] ?? '2026', 10);
  const month = parseInt(parts[1] ?? '1', 10) - 1;
  const d = new Date(year, month, 1);
  return d.toLocaleString('en-US', { month: 'long', year: 'numeric' });
}

/** Formats YYYY-MM-DD into "Day, Mon D", e.g. "Mon, Nov 10" */
function formatSessionDate(dateStr: string): string {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  if (parts.length < 3) return dateStr;
  const year = parseInt(parts[0] ?? '2026', 10);
  const month = parseInt(parts[1] ?? '1', 10) - 1;
  const day = parseInt(parts[2] ?? '1', 10);
  const d = new Date(year, month, day);
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  sessions,
  planDays,
  exercises = [],
  isLoading = false,
  hasNextPage = false,
  isFetchingNextPage = false,
  onFetchNextPage,
  selectedPlanDay = '',
  onSelectPlanDay,
  selectedExercise = '',
  onSelectExercise,
  dateRange = { from: '', to: '' },
  onChangeDateRange,
  onSelectSession,
  onAddPastSession,
  onOpenRecycleBin,
  recycleBinCount = 0,
}) => {
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  // Auto-trigger onFetchNextPage with IntersectionObserver when scrolled to bottom
  useEffect(() => {
    if (!hasNextPage || isFetchingNextPage || !onFetchNextPage) return;
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          onFetchNextPage();
        }
      },
      { rootMargin: '200px' },
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, onFetchNextPage]);

  // Map of planDayKey -> PlanDay name
  const planDayNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const pd of planDays) {
      map.set(pd.key, pd.name);
    }
    return map;
  }, [planDays]);

  // Group sessions by Month Year (newest first)
  const groupedSessions = useMemo(() => {
    const groups: Array<{ month: string; sessions: HistorySessionItem[] }> = [];
    const map = new Map<string, HistorySessionItem[]>();

    for (const session of sessions) {
      const monthHeader = getMonthYearHeader(session.date);
      let list = map.get(monthHeader);
      if (!list) {
        list = [];
        map.set(monthHeader, list);
        groups.push({ month: monthHeader, sessions: list });
      }
      list.push(session);
    }

    return groups;
  }, [sessions]);

  const hasActiveFilters = Boolean(
    selectedPlanDay || selectedExercise || dateRange.from || dateRange.to,
  );

  const handleClearFilters = () => {
    onSelectPlanDay?.('');
    onSelectExercise?.('');
    onChangeDateRange?.({ from: '', to: '' });
  };

  return (
    <div className="flex flex-col gap-5 w-full max-w-md md:max-w-2xl mx-auto pb-28 pt-2 px-3 sm:px-4">
      {/* Header bar */}
      <header className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-100 tracking-tight flex items-center gap-2">
            <span>Workout History</span>
            <span className="text-amber-400 text-lg">📜</span>
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">Review past workouts, PRs, and volume</p>
        </div>

        <div className="flex items-center gap-2">
          {onOpenRecycleBin && (
            <Button
              variant="ghost"
              size="sm"
              onClick={onOpenRecycleBin}
              aria-label="Open Recycle Bin"
              className="flex items-center gap-1.5 text-xs font-bold text-slate-400 hover:text-slate-200 border border-slate-700/80 hover:bg-slate-800 min-h-[44px]"
            >
              <span>🗑️</span>
              <span className="hidden sm:inline">Recycle Bin</span>
              {recycleBinCount > 0 && (
                <span className="text-[10px] bg-rose-500/20 text-rose-300 border border-rose-500/40 px-1.5 py-0.5 rounded-full font-mono">
                  {recycleBinCount}
                </span>
              )}
            </Button>
          )}

          {onAddPastSession && (
            <Button
              variant="primary"
              size="sm"
              onClick={onAddPastSession}
              className="flex items-center gap-1.5 shadow-md shadow-amber-500/10 min-h-[44px]"
            >
              <span>+</span>
              <span>Log Past Workout</span>
            </Button>
          )}
        </div>
      </header>

      {/* Filter Card */}
      <Card className="flex flex-col gap-3.5 p-3.5 sm:p-4 bg-slate-900/90 border-slate-800">
        {/* Plan Day Chips */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">
              Filter by Day
            </span>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleClearFilters}
                className="text-xs text-amber-400 hover:text-amber-300 font-semibold min-h-[32px] px-2"
              >
                Clear all
              </button>
            )}
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
            <Chip
              active={!selectedPlanDay}
              onClick={() => onSelectPlanDay?.('')}
              data-testid="filter-chip-all"
              className="text-xs font-bold min-h-[44px] min-w-[52px]"
            >
              All
            </Chip>
            {planDays.map((pd) => (
              <Chip
                key={pd.key}
                active={selectedPlanDay === pd.key}
                onClick={() => onSelectPlanDay?.(pd.key)}
                data-testid={`filter-chip-${pd.key}`}
                className="text-xs font-bold min-h-[44px] min-w-[52px]"
              >
                {pd.key}
              </Chip>
            ))}
          </div>
        </div>

        {/* Exercise Dropdown + Date Range */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 border-t border-slate-800/80">
          {/* Exercise Dropdown */}
          <div className="flex flex-col gap-1">
            <label
              htmlFor="history-exercise-select"
              className="text-[11px] font-semibold text-slate-400"
            >
              Filter by Exercise
            </label>
            <select
              id="history-exercise-select"
              aria-label="Filter by Exercise"
              value={selectedExercise}
              onChange={(e) => onSelectExercise?.(e.target.value)}
              className="w-full min-h-[44px] px-3 bg-slate-800/90 border border-slate-700/80 rounded-xl text-xs sm:text-sm text-slate-200 focus:outline-none focus:border-amber-400 transition-colors"
            >
              <option value="">All Exercises</option>
              {exercises.map((ex) => (
                <option key={ex.slug} value={ex.slug}>
                  {ex.name}
                </option>
              ))}
            </select>
          </div>

          {/* Date Range Inputs */}
          <div className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold text-slate-400">Date Range</span>
            <div className="flex items-center gap-2">
              <input
                type="date"
                aria-label="From date"
                value={dateRange.from ?? ''}
                onChange={(e) =>
                  onChangeDateRange?.({
                    from: e.target.value,
                    to: dateRange.to ?? '',
                  })
                }
                className="flex-1 min-h-[44px] px-2.5 bg-slate-800/90 border border-slate-700/80 rounded-xl text-xs text-slate-200 focus:outline-none focus:border-amber-400"
              />
              <span className="text-slate-500 text-xs">to</span>
              <input
                type="date"
                aria-label="To date"
                value={dateRange.to ?? ''}
                onChange={(e) =>
                  onChangeDateRange?.({
                    from: dateRange.from ?? '',
                    to: e.target.value,
                  })
                }
                className="flex-1 min-h-[44px] px-2.5 bg-slate-800/90 border border-slate-700/80 rounded-xl text-xs text-slate-200 focus:outline-none focus:border-amber-400"
              />
            </div>
          </div>
        </div>
      </Card>

      {/* Loading Skeletons */}
      {isLoading && sessions.length === 0 && (
        <div className="flex flex-col gap-3">
          <CardSkeleton className="h-28" />
          <CardSkeleton className="h-28" />
          <CardSkeleton className="h-28" />
        </div>
      )}

      {/* Empty State */}
      {!isLoading && sessions.length === 0 && (
        <div className="flex flex-col items-center justify-center p-8 bg-slate-900/60 border border-slate-800/80 rounded-2xl text-center gap-3">
          <div className="w-12 h-12 rounded-full bg-slate-800/80 flex items-center justify-center text-2xl">
            🏋️
          </div>
          <div className="flex flex-col gap-1">
            <h3 className="text-base font-bold text-slate-200">No workout history found</h3>
            <p className="text-xs text-slate-400 max-w-xs">
              {hasActiveFilters
                ? 'Try adjusting your filters or date range to see past workouts.'
                : 'Complete workouts or log past sessions to see your full history here.'}
            </p>
          </div>
          {hasActiveFilters ? (
            <Button variant="ghost" size="sm" onClick={handleClearFilters} className="min-h-[44px]">
              Reset filters
            </Button>
          ) : (
            onAddPastSession && (
              <Button
                variant="primary"
                size="sm"
                onClick={onAddPastSession}
                className="min-h-[44px]"
              >
                Log Past Workout
              </Button>
            )
          )}
        </div>
      )}

      {/* Grouped Sessions List */}
      {!isLoading && sessions.length > 0 && (
        <div className="flex flex-col gap-6">
          {groupedSessions.map((group) => (
            <section key={group.month} className="flex flex-col gap-3">
              <h2 className="text-xs font-black text-amber-400/90 tracking-wider uppercase px-1">
                {group.month}
              </h2>

              <div className="flex flex-col gap-2.5">
                {group.sessions.map((sess) => {
                  const planDayName = planDayNameMap.get(sess.planDayKey) ?? sess.planDayKey;
                  const dateFormatted = formatSessionDate(sess.date);
                  const durationDisplay =
                    sess.durationMin != null && sess.durationMin > 0 ? `${sess.durationMin}m` : '—';
                  const hardSetsDisplay = `${sess.totalHardSets ?? 0} hard sets`;

                  return (
                    <div
                      key={sess._id ?? sess.clientId}
                      data-testid={`history-session-${sess._id ?? sess.clientId}`}
                      onClick={() => sess._id && onSelectSession(sess._id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          if (sess._id) onSelectSession(sess._id);
                        }
                      }}
                      className="group bg-slate-850 hover:bg-slate-800/90 active:bg-slate-800 border border-slate-700/70 hover:border-slate-600 rounded-2xl p-4 transition-all duration-150 cursor-pointer shadow-md shadow-black/20 flex flex-col gap-2 min-h-[44px] select-none"
                    >
                      {/* Top row: Date + Badges */}
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-300 group-hover:text-amber-300 transition-colors">
                          {dateFormatted}
                        </span>

                        <div className="flex items-center gap-1.5">
                          {sess.status === 'skipped' && (
                            <span
                              data-testid="skip-badge"
                              className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-800 text-amber-300 border border-amber-500/30 flex items-center gap-1"
                            >
                              <span>⏸️</span>
                              <span>
                                {sess.skipReason && REASON_CONFIG[sess.skipReason]
                                  ? `Skipped: ${REASON_CONFIG[sess.skipReason].label}`
                                  : 'Skipped'}
                              </span>
                            </span>
                          )}
                          {sess.editedAt && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-700/80 text-slate-300 border border-slate-600/60">
                              Edited
                            </span>
                          )}
                          {sess.hasPR && (
                            <span
                              data-testid="pr-badge"
                              className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 flex items-center gap-1"
                            >
                              <span>🏆</span>
                              <span>PR</span>
                            </span>
                          )}
                          <span className="text-slate-500 group-hover:text-slate-300 transition-colors text-sm">
                            →
                          </span>
                        </div>
                      </div>

                      {/* Middle row: Plan day & stats */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-black px-2 py-0.5 rounded-md bg-slate-800 text-amber-400 border border-slate-700">
                            {sess.planDayKey}
                          </span>
                          <span className="text-sm font-black text-slate-100">{planDayName}</span>
                        </div>

                        <div className="flex items-center gap-2 text-xs font-semibold text-slate-400 tabular-nums">
                          <span>{durationDisplay}</span>
                          <span>•</span>
                          <span>{hardSetsDisplay}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}

          {/* Sentinel element for infinite scroll */}
          <div ref={sentinelRef} className="h-4" />

          {/* Infinite Scroll / Load More Fallback */}
          {hasNextPage && (
            <div className="flex justify-center pt-2">
              <Button
                variant="ghost"
                size="md"
                onClick={onFetchNextPage}
                disabled={isFetchingNextPage}
                className="min-h-[44px] w-full text-xs font-bold text-slate-300 hover:text-white"
              >
                {isFetchingNextPage ? 'Loading more workouts...' : 'Load more'}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
