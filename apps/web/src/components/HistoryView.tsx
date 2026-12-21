import { getTodayDateIST, getWeekRange, shiftDateIST } from '@fitness-app/shared';
import React, { useMemo, useRef, useEffect } from 'react';
import type { HistorySessionItem } from '../api/client.ts';
import type { IPlanDay } from '@fitness-app/shared';
import { CardSkeleton, Chip, Button } from './ui/index.ts';
import { REASON_CONFIG } from './SkipBottomSheet.tsx';

export interface HistoryViewProps {
  sessions: HistorySessionItem[];
  planDays: IPlanDay[];
  exercises?: Array<{ slug: string; name: string }>;
  isLoading?: boolean;
  hasNextPage?: boolean;
  pageError?: boolean;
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
  pageError = false,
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

  const [workout, setWorkout] = React.useState('');
  const [filtersOpen, setFiltersOpen] = React.useState(false);
  // Auto-trigger onFetchNextPage with IntersectionObserver when scrolled to bottom
  useEffect(() => {
    if (!hasNextPage || isFetchingNextPage || !onFetchNextPage || pageError) return;
    // Program names are stored on session snapshots. Follow all cursors while filtering.
    if (filtersOpen || workout) {
      onFetchNextPage();
      return;
    }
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
  }, [
    hasNextPage,
    isFetchingNextPage,
    onFetchNextPage,
    filtersOpen,
    workout,
    pageError,
    sessions.length,
  ]);

  // Map of planDayKey -> PlanDay name
  const planDayNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const pd of planDays) {
      map.set(pd.key, pd.name);
    }
    return map;
  }, [planDays]);

  const [search, setSearch] = React.useState('');
  const title = (s: HistorySessionItem) =>
    s.prescription
      ? [s.prescription.program, s.prescription.name].filter(Boolean).join(' · ')
      : 'Legacy · ' + s.planDayKey;
  const start = getWeekRange().weekStart;
  const today = getTodayDateIST();
  // Group sessions by Month Year (newest first)
  const groupedSessions = useMemo(() => {
    const groups: Array<{ month: string; sessions: HistorySessionItem[] }> = [];
    const map = new Map<string, HistorySessionItem[]>();

    for (const session of sessions) {
      if (workout && title(session) !== workout) continue;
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
  }, [sessions, workout]);

  const inverted = !!(dateRange.from && dateRange.to && dateRange.from > dateRange.to);
  const hasActiveFilters = Boolean(
    selectedPlanDay || selectedExercise || dateRange.from || dateRange.to,
  );

  const handleClearFilters = () => {
    setSearch('');
    setWorkout('');
    onSelectPlanDay?.('');
    onSelectExercise?.('');
    onChangeDateRange?.({ from: '', to: '' });
  };

  return (
    <div className="flex flex-col gap-4 w-full max-w-xl mx-auto animate-in fade-in duration-150">
      {/* Header bar */}
      <header className="flex items-center flex-wrap justify-between gap-2">
        <h1>History</h1>

        <div className="flex items-center gap-2">
          {onOpenRecycleBin && (
            <Button
              variant="secondary"
              size="sm"
              onClick={onOpenRecycleBin}
              aria-label="Open Recycle Bin"
              className="flex items-center gap-1.5"
            >
              <svg
                width="14"
                height="14"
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
              <span className="hidden sm:inline">Recycle Bin</span>
              {recycleBinCount > 0 && (
                <span
                  className="px-1.5 py-0.5 rounded-sm font-semibold tabular-nums"
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: 'var(--text-overline)',
                    background: 'var(--color-surface-raised)',
                    border: '1px solid var(--color-border)',
                    color: 'var(--color-text)',
                  }}
                >
                  {recycleBinCount}
                </span>
              )}
            </Button>
          )}

          {onAddPastSession && (
            <Button
              variant="primary"
              size="sm"
              aria-label="Log Past Workout"
              onClick={onAddPastSession}
              className="flex items-center gap-1.5"
            >
              <span>+</span>
              <span>
                Log past<span className="hidden sm:inline"> workout</span>
              </span>
            </Button>
          )}
        </div>
      </header>

      {dateRange.from && dateRange.from === dateRange.to && (
        <p className="text-sm font-semibold">Workouts on {dateRange.from}</p>
      )}
      <div className="switcher">
        {[
          ['This week', start, today],
          ['Last week', shiftDateIST(start, -7), shiftDateIST(start, -1)],
          ['This month', today.slice(0, 8) + '01', today],
        ].map(([name, from, to]) => (
          <button
            key={name}
            aria-pressed={dateRange.from === from && dateRange.to === to}
            onClick={() => onChangeDateRange?.({ from, to })}
          >
            {name}
          </button>
        ))}
        <button aria-pressed={!dateRange.from && !dateRange.to} onClick={handleClearFilters}>
          All time
        </button>
      </div>
      <details
        className="panel"
        onToggle={(e) => setFiltersOpen(e.currentTarget.open)}
        open={filtersOpen}
      >
        <summary>
          Filter
          {(hasActiveFilters || workout) && (
            <span className="text-muted font-normal"> · Active</span>
          )}
        </summary>
        <select
          className="w-full"
          aria-label="Saved program and workout"
          value={workout}
          onChange={(e) => setWorkout(e.target.value)}
        >
          <option value="">All workouts</option>
          {Array.from(new Set([...sessions.map(title), ...(workout ? [workout] : [])])).map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        <div className="flex flex-col gap-3 mt-3">
          {/* Plan Day Chips */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <span
                className="font-semibold uppercase tracking-[0.08em]"
                style={{ fontSize: 'var(--text-overline)', color: 'var(--color-muted)' }}
              >
                Filter by Day
              </span>
              {(hasActiveFilters || workout || search) && (
                <button
                  type="button"
                  onClick={handleClearFilters}
                  className="font-semibold hover:opacity-70 transition-opacity"
                  style={{
                    fontSize: 'var(--text-sm)',
                    color: 'var(--color-muted)',
                    minHeight: '32px',
                    transitionDuration: 'var(--duration-fast)',
                  }}
                >
                  Clear all
                </button>
              )}
            </div>
            <div className="flex items-center gap-1.5 flex-wrap pb-1">
              <Chip
                active={!selectedPlanDay}
                onClick={() => onSelectPlanDay?.('')}
                data-testid="filter-chip-all"
              >
                All
              </Chip>
              {planDays.map((pd) => (
                <Chip
                  key={pd.key}
                  active={selectedPlanDay === pd.key}
                  onClick={() => onSelectPlanDay?.(pd.key)}
                  data-testid={`filter-chip-${pd.key}`}
                >
                  {pd.key}
                </Chip>
              ))}
            </div>
          </div>

          {/* Exercise Dropdown + Date Range */}
          <div
            className="grid min-w-0 grid-cols-1 gap-3 pt-3"
            style={{ borderTop: '1px solid var(--color-border)' }}
          >
            {/* Exercise Dropdown */}
            <div className="flex flex-col gap-1">
              <label
                htmlFor="history-exercise-select"
                className="font-semibold"
                style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text)' }}
              >
                Filter by Exercise
              </label>
              <input
                type="search"
                aria-label="Search exercises"
                placeholder="Search exercises"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <select
                id="history-exercise-select"
                aria-label="Filter by Exercise"
                value={selectedExercise}
                onChange={(e) => onSelectExercise?.(e.target.value)}
                className="w-full rounded-md px-3 font-medium focus:outline-none"
                style={{
                  height: 'var(--control-height)',
                  background: 'var(--color-surface-raised)',
                  border: '1px solid var(--color-border)',
                  color: 'var(--color-text)',
                  fontSize: '16px',
                }}
              >
                <option value="">All Exercises</option>
                {exercises
                  .filter(
                    (e) =>
                      e.slug === selectedExercise ||
                      e.name
                        .toLowerCase()
                        .replace(/\W/g, '')
                        .includes(search.toLowerCase().replace(/\W/g, '')),
                  )
                  .map((ex) => (
                    <option key={ex.slug} value={ex.slug}>
                      {ex.name}
                    </option>
                  ))}
              </select>
            </div>

            {/* Date Range Inputs */}
            <div className="flex flex-col gap-1">
              <span
                className="font-semibold"
                style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text)' }}
              >
                Date Range
              </span>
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
                  className="flex-1 min-w-0 w-0 rounded-md px-1 font-medium focus:outline-none"
                  style={{
                    height: 'var(--control-height)',
                    background: 'var(--color-surface-raised)',
                    border: '1px solid var(--color-border)',
                    color: 'var(--color-text)',
                    fontSize: '14px',
                    colorScheme: 'normal',
                  }}
                />
                <span
                  className="text-xs uppercase tracking-wider font-semibold"
                  style={{ color: 'var(--color-muted)' }}
                >
                  to
                </span>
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
                  className="flex-1 min-w-0 w-0 rounded-md px-1 font-medium focus:outline-none"
                  style={{
                    height: 'var(--control-height)',
                    background: 'var(--color-surface-raised)',
                    border: '1px solid var(--color-border)',
                    color: 'var(--color-text)',
                    fontSize: '14px',
                    colorScheme: 'normal',
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      </details>
      {(hasActiveFilters || workout) && (
        <div className="flex flex-wrap gap-2" aria-label="Active filters">
          {workout && (
            <Chip active onClick={() => setWorkout('')}>
              {workout} ×
            </Chip>
          )}
          {selectedPlanDay && (
            <Chip active onClick={() => onSelectPlanDay?.('')}>
              {selectedPlanDay} ×
            </Chip>
          )}
          {selectedExercise && (
            <Chip active onClick={() => onSelectExercise?.('')}>
              {(exercises.find((e) => e.slug === selectedExercise)?.name ?? selectedExercise) +
                ' ×'}
            </Chip>
          )}
          {(dateRange.from || dateRange.to) && (
            <Chip active onClick={() => onChangeDateRange?.({ from: '', to: '' })}>
              {(dateRange.from || '…') + ' to ' + (dateRange.to || '…')} ×
            </Chip>
          )}
          <button
            type="button"
            onClick={handleClearFilters}
            className="text-sm font-semibold text-muted underline min-h-[44px] px-2"
          >
            Clear all
          </button>
        </div>
      )}
      {pageError ? (
        <p role="alert">Incomplete history. Use Load more to retry.</p>
      ) : hasNextPage && (filtersOpen || workout) ? (
        <p role="status">Checking older workouts…</p>
      ) : (
        workout &&
        !isLoading &&
        sessions.length > 0 &&
        !groupedSessions.length && <p>No matching sessions.</p>
      )}

      {inverted && <p role="alert">Choose an end date on or after the start date.</p>}
      {isLoading && sessions.length === 0 && (
        <div className="flex flex-col gap-3">
          <CardSkeleton className="h-28" />
          <CardSkeleton className="h-28" />
          <CardSkeleton className="h-28" />
        </div>
      )}

      {/* Empty State */}
      {!inverted && !isLoading && sessions.length === 0 && (
        <div
          className="flex flex-col items-center justify-center p-8 rounded-lg text-center gap-3"
          style={{
            background: 'var(--color-surface)',
            border: '1px solid var(--color-border)',
          }}
        >
          <div
            className="w-12 h-12 rounded-full flex items-center justify-center"
            style={{
              background: 'var(--color-surface-raised)',
              border: '1px solid var(--color-border)',
            }}
          >
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="text-muted"
              aria-hidden="true"
            >
              <path d="M6 4v16M18 4v16M3 8h3m12 0h3M3 16h3m12 0h3M6 8h12M6 16h12" />
            </svg>
          </div>
          <div className="flex flex-col gap-1">
            <h3
              className="font-semibold"
              style={{ fontSize: 'var(--text-h3)', color: 'var(--color-text)' }}
            >
              No workout history found
            </h3>
            <p
              className="max-w-xs leading-relaxed"
              style={{ fontSize: 'var(--text-sm)', color: 'var(--color-muted)' }}
            >
              {hasActiveFilters
                ? 'Try adjusting your filters or date range to see past workouts.'
                : 'Complete workouts or log past sessions to see your full history here.'}
            </p>
          </div>
          {hasActiveFilters && (
            <Button variant="secondary" size="sm" onClick={handleClearFilters}>
              Reset filters
            </Button>
          )}
        </div>
      )}

      {/* Grouped Sessions List */}
      {!inverted && !isLoading && sessions.length > 0 && (
        <div className="flex flex-col gap-6">
          {groupedSessions.map((group) => (
            <section key={group.month} className="flex flex-col gap-3">
              <h2
                className="font-semibold uppercase tracking-[0.08em] px-1"
                style={{ fontSize: 'var(--text-overline)', color: 'var(--color-muted)' }}
              >
                {group.month}
              </h2>

              <div className="flex flex-col gap-2.5">
                {group.sessions.map((sess) => {
                  const planDayName =
                    sess.prescription?.name ??
                    planDayNameMap.get(sess.planDayKey) ??
                    sess.planDayKey;
                  const dateFormatted = formatSessionDate(sess.date);
                  const durationDisplay =
                    sess.durationMin != null && sess.durationMin > 0 ? `${sess.durationMin}m` : '—';
                  const hardSetsDisplay = `${sess.totalHardSets ?? 0} hard ${sess.totalHardSets === 1 ? 'set' : 'sets'}`;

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
                      className="group rounded-lg p-4 flex flex-col gap-2 min-h-[44px] select-none cursor-pointer transition-[transform,opacity] active:scale-[0.99]"
                      style={{
                        background: 'var(--color-surface)',
                        border: '1px solid var(--color-border)',
                        transitionDuration: 'var(--duration-fast)',
                      }}
                    >
                      {/* Top row: Date + Badges */}
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <span
                          className="font-semibold"
                          style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text)' }}
                        >
                          {dateFormatted}
                        </span>

                        <div className="flex items-center gap-1.5">
                          {sess.status === 'skipped' && (
                            <span
                              data-testid="skip-badge"
                              className="font-semibold px-2 py-0.5 rounded-sm flex items-center gap-1.5"
                              style={{
                                fontSize: 'var(--text-overline)',
                                border: '1px dashed var(--color-border)',
                                color: 'var(--color-muted)',
                              }}
                            >
                              <svg
                                width="10"
                                height="10"
                                viewBox="0 0 24 24"
                                fill="currentColor"
                                aria-hidden="true"
                              >
                                <rect x="5" y="4" width="4" height="16" rx="1" />
                                <rect x="15" y="4" width="4" height="16" rx="1" />
                              </svg>
                              <span>
                                {sess.skipReason && REASON_CONFIG[sess.skipReason]
                                  ? `Skipped: ${REASON_CONFIG[sess.skipReason].label}`
                                  : 'Skipped'}
                              </span>
                            </span>
                          )}
                          {sess.editedAt && (
                            <span
                              hidden
                              className="font-semibold px-2 py-0.5 rounded-sm uppercase tracking-[0.08em]"
                              style={{
                                fontSize: 'var(--text-overline)',
                                background: 'var(--color-surface-raised)',
                                border: '1px solid var(--color-border)',
                                color: 'var(--color-muted)',
                              }}
                            >
                              Edited
                            </span>
                          )}
                          {sess.hasPR && (
                            <span
                              data-testid="pr-badge"
                              className="font-semibold px-2 py-0.5 rounded-sm flex items-center gap-1 uppercase tracking-[0.08em]"
                              style={{
                                fontSize: 'var(--text-overline)',
                                background: 'var(--color-primary)',
                                color: 'var(--color-on-primary)',
                              }}
                            >
                              <svg
                                width="10"
                                height="10"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                aria-hidden="true"
                              >
                                <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
                                <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
                                <path d="M4 22h16" />
                                <path d="M10 14.66V17c0 .55-.45 1-1 1H7v2h10v-2h-2c-.55 0-1-.45-1-1v-2.34" />
                                <path d="M6 2h12v7a6 6 0 0 1-12 0V2Z" />
                              </svg>
                              <span>PR</span>
                            </span>
                          )}
                          <span
                            className="transition-colors text-sm"
                            style={{ color: 'var(--color-muted)' }}
                          >
                            →
                          </span>
                        </div>
                      </div>

                      {/* Middle row: Plan day & stats */}
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className="font-semibold px-2 py-0.5 rounded-sm uppercase"
                            style={{
                              fontFamily: 'var(--font-mono)',
                              fontSize: 'var(--text-overline)',
                              background: 'var(--color-surface-raised)',
                              border: '1px solid var(--color-border)',
                              color: 'var(--color-text)',
                            }}
                          >
                            {sess.prescription?.program ?? sess.planDayKey}
                          </span>
                          <span
                            className="font-semibold"
                            style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text)' }}
                          >
                            {planDayName}
                          </span>
                        </div>

                        <div
                          className="flex items-center gap-2 text-sm tabular-nums"
                          style={{
                            fontFamily: 'var(--font-mono)',
                            fontSize: 'var(--text-sm)',
                            color: 'var(--color-muted)',
                          }}
                        >
                          {sess.status === 'skipped' &&
                          (!sess.totalHardSets || sess.totalHardSets === 0) ? (
                            <span>Skipped</span>
                          ) : (
                            <>
                              {durationDisplay !== '—' && (
                                <>
                                  <span>{durationDisplay}</span>
                                  <span>·</span>
                                </>
                              )}
                              <span>{hardSetsDisplay}</span>
                            </>
                          )}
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
                variant="secondary"
                size="md"
                onClick={onFetchNextPage}
                disabled={isFetchingNextPage}
                className="w-full"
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
