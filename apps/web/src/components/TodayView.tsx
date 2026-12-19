import { getDayKeyFromDate, exerciseName, timed } from '@fitness-app/shared';
import React, { useState } from 'react';
import type {
  IPlanDay,
  PlanDayKey,
  ReadinessScoreResult,
  SkipReason,
  PainWarning,
} from '@fitness-app/shared';
import { formatDisplayDate } from '@fitness-app/shared';
import { Card, Button } from './ui/index.ts';
import { ReadinessCard } from './ReadinessCard.tsx';
import { SkipBottomSheet, type SkipConfirmData, REASON_CONFIG } from './SkipBottomSheet.tsx';

const ALL_PLAN_KEYS: PlanDayKey[] = ['D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7'];

interface TodayViewProps {
  dailyStatus?: string;
  onCoach?: () => void;
  onPlan?: () => void;
  blockTitle?: string;
  loading?: boolean;
  unavailable?: boolean;
  onRetry?: () => void;
  starting?: boolean;
  startFailed?: boolean;
  dateStr: string;
  planDays: IPlanDay[];
  selectedKey: PlanDayKey;
  onSelectKey: (key: PlanDayKey) => void;
  onStartSession: (key: PlanDayKey) => void;
  activeSessionId?: string | null;
  onNavigateToDaily?: () => void;
  readiness?: ReadinessScoreResult | null;
  isSkipped?: boolean;
  skipReason?: SkipReason;
  skipNote?: string;
  onSkipDay?: (data: SkipConfirmData) => void;
  onUndoSkipDay?: () => void;
  painWarnings?: PainWarning[];
}

/**
 * Today view — DESIGN.md spec:
 * - Greeting-free
 * - Today's plan day as h1 / screen title
 * - One-line summary (exercises and sets)
 * - Primary "Start workout" button
 * - Compact cards for readiness and recovery
 * - Strict monochrome with danger only for errors / pain alerts
 */
export const TodayView: React.FC<TodayViewProps> = ({
  dateStr,
  planDays,
  selectedKey,
  onSelectKey,
  onStartSession,
  loading,
  unavailable,
  onRetry,
  starting,
  startFailed,
  activeSessionId,
  onNavigateToDaily,
  readiness = null,
  dailyStatus,
  onCoach,
  onPlan,
  blockTitle,
  isSkipped = false,
  skipReason,
  skipNote,
  onSkipDay,
  onUndoSkipDay,
  painWarnings = [],
}) => {
  const [showSkipSheet, setShowSkipSheet] = useState(false);

  const currentPlan = planDays.find((p) => p.key === selectedKey) ?? {
    key: selectedKey,
    name: selectedKey === 'D7' ? 'Rest' : `Day ${selectedKey}`,
    kind: selectedKey === 'D7' ? ('rest' as const) : ('training' as const),
    items: [],
  };

  const actions = (
    <div className="flex flex-col gap-2 mt-1">
      <Button
        variant="primary"
        size="lg"
        isLoading={starting}
        onClick={() => onStartSession(currentPlan.key)}
        className="w-full"
      >
        <span>{activeSessionId ? 'Resume Workout' : 'Start Workout'}</span>
        <span aria-hidden="true">→</span>
      </Button>

      {onSkipDay && (
        <Button
          variant="secondary"
          size="md"
          onClick={() => setShowSkipSheet(true)}
          className="w-full"
        >
          <span>Skip Today</span>
        </Button>
      )}
    </div>
  );
  const isRest = currentPlan.kind === 'rest';
  const reasonConfig = skipReason ? REASON_CONFIG[skipReason] : null;

  const handleSkipConfirm = (data: SkipConfirmData) => {
    if (onSkipDay) {
      onSkipDay(data);
    }
    setShowSkipSheet(false);
  };

  return (
    <div className="flex flex-col gap-3 w-full max-w-xl mx-auto pb-3 animate-in fade-in duration-150">
      {/* Date & Title Header */}
      <header className="flex flex-col gap-1">
        <div className="flex items-center justify-between">
          <span
            className="font-semibold tracking-[0.08em] uppercase"
            style={{
              fontSize: 'var(--text-overline)',
              color: 'var(--color-muted)',
              fontFamily: 'var(--font-mono)',
            }}
          >
            {formatDisplayDate(dateStr)}
          </span>
          <div className="flex items-center gap-2">
            {isSkipped && (
              <span
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold"
                style={{
                  background: 'var(--color-surface-raised)',
                  border: '1px dashed var(--color-border)',
                  color: 'var(--color-muted)',
                }}
              >
                <span>⏸️</span>
                <span>Skipped</span>
              </span>
            )}
            {activeSessionId && !isSkipped && (
              <span
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold"
                style={{
                  background: 'var(--color-surface-raised)',
                  border: '1px solid var(--color-border)',
                  color: 'var(--color-text)',
                }}
              >
                <span
                  className="w-1.5 h-1.5 rounded-full"
                  style={{ background: 'var(--color-primary)' }}
                />
                In Progress
              </span>
            )}
          </div>
        </div>
        <h1
          className="font-bold tracking-tight"
          style={{
            fontSize: 'var(--text-h1)',
            lineHeight: 1.2,
            color: 'var(--color-text)',
          }}
        >
          Today&apos;s Training
        </h1>
      </header>

      {/* Pain Warnings Banner (3+ pain logs in 14 days) */}
      {painWarnings.length > 0 && (
        <div
          role="alert"
          className="flex flex-col gap-2 p-4 rounded-lg"
          style={{
            background: 'var(--color-surface)',
            border: '1px solid var(--color-danger)',
            color: 'var(--color-danger)',
          }}
        >
          <div className="flex items-center gap-2 font-semibold text-sm">
            <span>⚠️</span>
            <span>Recurring Pain Warning</span>
          </div>
          {painWarnings.map((warning, i) => (
            <p
              key={i}
              className="leading-relaxed"
              style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text)' }}
            >
              {warning.warning}
            </p>
          ))}
        </div>
      )}

      {/* Daily Readiness */}
      {onPlan && (
        <button className="text-left font-semibold" onClick={onPlan}>
          {blockTitle} · View plan ›
        </button>
      )}

      {/* Day Selector (D1–D7) */}
      <nav
        aria-label="Plan day selector"
        className="flex items-center justify-between gap-0.5 sm:gap-1 p-1 rounded-md overflow-x-auto"
        style={{
          background: 'var(--color-surface-raised)',
          border: '1px solid var(--color-border)',
        }}
      >
        {ALL_PLAN_KEYS.map((key, index) => {
          const isSelected = key === selectedKey;
          return (
            <button
              key={key}
              type="button"
              onClick={() => onSelectKey(key)}
              aria-label={key}
              aria-current={getDayKeyFromDate(dateStr) === key ? 'date' : undefined}
              title={planDays.find((p) => p.key === key)?.name}
              aria-pressed={isSelected}
              className="flex-1 min-w-0 font-semibold rounded-md transition-all duration-150 flex items-center justify-center select-none active:scale-95"
              style={{
                minHeight: 'var(--tap-min)',
                minWidth: 0,
                fontSize: 'clamp(0.75rem, 2.8vw, 0.875rem)',
                fontFamily: 'var(--font-mono)',
                background: isSelected ? 'var(--color-primary)' : 'transparent',
                color: isSelected ? 'var(--color-on-primary)' : 'var(--color-muted)',
                transitionDuration: 'var(--duration-fast)',
              }}
            >
              <span className="sr-only">{key}</span>
              <span aria-hidden="true">
                {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][index]}
                <br />
                {planDays
                  .find((p) => p.key === key)
                  ?.name.replace(
                    /^(Upper|Lower|Push|Pull|Legs) ([AB]).*$/,
                    (_, n: string, a: string) => n.slice(0, 2) + a,
                  )
                  .slice(0, 4) ?? '–'}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Skipped State Banner */}
      {startFailed && (
        <p role="alert">Couldn’t start the workout. Check your connection and try again.</p>
      )}
      {loading ? (
        <p role="status">Checking today’s workouts…</p>
      ) : unavailable ? (
        <div role="alert">
          Couldn’t load today’s workout. <Button onClick={onRetry}>Retry</Button>
        </div>
      ) : !planDays.some((day) => day.key === selectedKey) ? (
        <p role="status">No plan available for {selectedKey}.</p>
      ) : isSkipped ? (
        <Card
          className="p-6 sm:p-7 flex flex-col items-center text-center gap-4"
          style={{
            borderStyle: 'dashed',
            borderColor: 'var(--color-border)',
          }}
        >
          <div
            className="w-14 h-14 rounded-md flex items-center justify-center text-2xl"
            style={{
              background: 'var(--color-surface-raised)',
              border: '1px solid var(--color-border)',
            }}
          >
            {reasonConfig?.icon ?? '⏸️'}
          </div>
          <div className="flex flex-col gap-1 max-w-sm">
            <span
              className="font-semibold uppercase tracking-[0.08em]"
              style={{
                fontSize: 'var(--text-overline)',
                color: 'var(--color-muted)',
              }}
            >
              Workout Skipped
            </span>
            <h2
              className="font-semibold"
              style={{ fontSize: 'var(--text-h2)', color: 'var(--color-text)' }}
            >
              {reasonConfig?.label ?? 'Day Skipped'}
            </h2>
            {skipNote && (
              <p
                className="italic px-3 py-1.5 rounded-md mt-1"
                style={{
                  fontSize: 'var(--text-sm)',
                  color: 'var(--color-muted)',
                  background: 'var(--color-surface-raised)',
                  border: '1px solid var(--color-border)',
                }}
              >
                &ldquo;{skipNote}&rdquo;
              </p>
            )}
            <p
              className="leading-relaxed mt-1"
              style={{ fontSize: 'var(--text-sm)', color: 'var(--color-muted)' }}
            >
              Excused skips keep your streak intact. Take your recovery seriously and come back
              refreshed.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-2.5 w-full max-w-sm mt-1">
            {onUndoSkipDay && (
              <Button variant="secondary" size="md" onClick={onUndoSkipDay} className="w-full">
                <span>Undo Skip</span>
              </Button>
            )}
            <Button
              variant="primary"
              size="md"
              isLoading={starting}
              onClick={() => onStartSession(currentPlan.key)}
              className="w-full"
            >
              <span>Train Anyway</span>
              <span aria-hidden="true">→</span>
            </Button>
          </div>
        </Card>
      ) : isRest ? (
        <Card className="p-8 flex flex-col items-center text-center gap-4">
          <div
            className="w-16 h-16 rounded-md flex items-center justify-center text-3xl"
            style={{
              background: 'var(--color-surface-raised)',
              border: '1px solid var(--color-border)',
            }}
          >
            🛌
          </div>
          <div className="flex flex-col gap-1 max-w-sm">
            <h2
              className="font-semibold"
              style={{ fontSize: 'var(--text-h2)', color: 'var(--color-text)' }}
            >
              Rest &amp; Recover
            </h2>
            <p
              className="leading-relaxed"
              style={{ fontSize: 'var(--text-sm)', color: 'var(--color-muted)' }}
            >
              Muscles grow during recovery. Hit your protein target, stay hydrated, and get quality
              sleep tonight.
            </p>
          </div>

          {onNavigateToDaily && (
            <Button variant="primary" size="lg" onClick={onNavigateToDaily} className="w-full mt-2">
              <span>Log Weight &amp; Daily Metrics</span>
              <span aria-hidden="true">→</span>
            </Button>
          )}

          {onSkipDay && (
            <button
              type="button"
              onClick={() => setShowSkipSheet(true)}
              className="font-semibold hover:opacity-70 transition-opacity"
              style={{
                minHeight: 'var(--tap-min)',
                fontSize: 'var(--text-sm)',
                color: 'var(--color-muted)',
                transitionDuration: 'var(--duration-fast)',
              }}
            >
              Mark Rest Day as Skipped
            </button>
          )}

          <p style={{ fontSize: 'var(--text-sm)', color: 'var(--color-muted)' }}>
            Need to catch up? Tap any day above (D1–D6) to train today.
          </p>
        </Card>
      ) : (
        <Card className="p-5 md:p-6 flex flex-col gap-5">
          {/* Card Title & Exercises Counter */}
          <div
            className="flex items-center justify-between pb-3"
            style={{ borderBottom: '1px solid var(--color-border)' }}
          >
            <div className="flex flex-col">
              <span
                className="font-semibold tracking-[0.08em] uppercase"
                style={{
                  fontSize: 'var(--text-overline)',
                  color: 'var(--color-muted)',
                  fontFamily: 'var(--font-mono)',
                }}
              >
                {currentPlan.key}
              </span>
              <h2
                className="font-semibold tracking-tight"
                style={{
                  fontSize: 'var(--text-h2)',
                  color: 'var(--color-text)',
                }}
              >
                {currentPlan.name}
              </h2>
            </div>
            <span
              className="px-2.5 py-1 rounded-sm font-semibold tabular-nums"
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: 'var(--text-sm)',
                background: 'var(--color-surface-raised)',
                border: '1px solid var(--color-border)',
                color: 'var(--color-muted)',
              }}
            >
              <span>{currentPlan.items.length}</span> exercises
            </span>
          </div>

          {onPlan && !activeSessionId && selectedKey !== getDayKeyFromDate(dateStr) ? (
            <details key={selectedKey}>
              <summary>Preview · Use this routine today?</summary>
              {actions}
            </details>
          ) : (
            actions
          )}
          <details>
            <summary>
              View exercises · {currentPlan.items.reduce((sum, i) => sum + i.sets, 0)} sets
            </summary>
            <div className="flex flex-col gap-2">
              {currentPlan.items.map((item, idx) => (
                <div
                  key={`${item.exercise}-${idx}`}
                  className="flex items-center justify-between py-2.5 px-3 rounded-md"
                  style={{
                    background: 'var(--color-surface-raised)',
                    border: '1px solid var(--color-border)',
                  }}
                >
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-5 h-5 rounded-sm flex items-center justify-center font-bold tabular-nums shrink-0"
                        style={{
                          background: 'var(--color-surface)',
                          border: '1px solid var(--color-border)',
                          fontSize: 'var(--text-overline)',
                          color: 'var(--color-muted)',
                          fontFamily: 'var(--font-mono)',
                        }}
                      >
                        {idx + 1}
                      </span>
                      <span
                        className="font-semibold capitalize truncate"
                        style={{
                          fontSize: 'var(--text-sm)',
                          color: 'var(--color-text)',
                        }}
                      >
                        {exerciseName(item.exercise)}
                      </span>
                    </div>
                    {item.notes && (
                      <span
                        className="pl-7 truncate"
                        style={{ fontSize: 'var(--text-sm)', color: 'var(--color-muted)' }}
                      >
                        {item.notes}
                      </span>
                    )}
                  </div>

                  <div
                    className="flex flex-col items-end gap-0.5 shrink-0"
                    style={{ fontFamily: 'var(--font-mono)' }}
                  >
                    <span
                      className="font-semibold tabular-nums"
                      style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text)' }}
                    >
                      {item.sets}{' '}
                      <span style={{ color: 'var(--color-muted)', fontWeight: 400 }}>×</span>{' '}
                      {item.repMin}–{item.repMax}
                      {timed(item.exercise) ? 's' : ''}
                    </span>
                    {item.restSec && (
                      <span
                        className="tabular-nums"
                        style={{ fontSize: 'var(--text-overline)', color: 'var(--color-muted)' }}
                      >
                        {item.rir && <>RIR {item.rir} · </>}
                        {item.restSec}s rest
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </details>
        </Card>
      )}

      {dailyStatus && (
        <button className="text-left rounded-lg p-3 bg-surface" onClick={onNavigateToDaily}>
          Daily metrics · {dailyStatus} ›
        </button>
      )}
      <details>
        <summary>Recovery estimate · {readiness?.score ?? 'View details'}</summary>
        <ReadinessCard readiness={readiness} />
      </details>
      {onCoach && <button onClick={onCoach}>Ask Coach</button>}
      <SkipBottomSheet
        isOpen={showSkipSheet}
        onClose={() => setShowSkipSheet(false)}
        level="day"
        title={`${currentPlan.key} – ${currentPlan.name}`}
        onConfirm={handleSkipConfirm}
      />
    </div>
  );
};
