import {
  getDayKeyFromDate,
  exerciseName,
  timed,
  gymFocus,
  gymStart,
  trainingWeek,
} from '@fitness-app/shared';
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
import { NextWorkout } from './NextWorkout.tsx';
import type { WorkoutSchedule } from '../nextWorkout.ts';
import { SkipBottomSheet, type SkipConfirmData, REASON_CONFIG } from './SkipBottomSheet.tsx';

const ALL_PLAN_KEYS: PlanDayKey[] = ['D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7'];

interface TodayViewProps {
  dailyStatus?: string;
  onCoach?: () => void;
  onPlan?: () => void;
  onReview?: () => void;
  blockTitle?: string;
  loading?: boolean;
  unavailable?: boolean;
  onRetry?: () => void;
  starting?: boolean;
  startFailed?: boolean;
  dateStr: string;
  scheduledKey?: PlanDayKey;
  planDays: IPlanDay[];
  training?: WorkoutSchedule;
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
  scheduledKey = getDayKeyFromDate(dateStr),
  planDays,
  training,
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
  onReview,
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
    <div className="routine-actions">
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
  const gym = currentPlan.program === 'gym';
  const gymWeek = trainingWeek(gymStart, dateStr);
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
      <header className="flex flex-wrap gap-x-3 justify-between items-center">
        <div className="flex w-full items-center justify-between">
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
          Today
        </h1>
        {onPlan && (
          <button className="text-left text-sm font-semibold" onClick={onPlan}>
            {blockTitle} · View plan ›
          </button>
        )}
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
                fontFamily: 'var(--font-text)',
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
                  ?.name.replace('Recovery', 'Rest')
                  .replace('Optional · Rest', 'Rest')
                  .replace('Optional · ', '')
                  .replace(
                    /^(Upper|Lower|Push|Pull|Legs) ([ABC]).*$/,
                    (_, n: string, a: string) =>
                      (n === 'Push' ? 'Ps' : n === 'Pull' ? 'Pl' : n.slice(0, 2)) + a,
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
                <span>Undo Skip for today</span>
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
        <Card className="flex flex-col items-center text-center gap-3">
          <div className="flex flex-col gap-1 max-w-sm">
            <h2
              className="font-semibold"
              style={{ fontSize: 'var(--text-h2)', color: 'var(--color-text)' }}
            >
              {gym && currentPlan.name === 'Review training' ? 'Block complete' : 'Rest & Recover'}
            </h2>
            <p
              className="leading-relaxed"
              style={{ fontSize: 'var(--text-sm)', color: 'var(--color-muted)' }}
            >
              {gym
                ? currentPlan.name === 'Review training'
                  ? 'Absolute Fitness · Phase 11 is complete. Review your block, then choose your next training plan.'
                  : 'Rest day · Thursday and Sunday are for recovery. Your training week stays on schedule.'
                : currentPlan.program === 'hybrid'
                  ? currentPlan.name === 'Review training'
                    ? 'Your 12-week block is complete. Review your progress before starting another block.'
                    : 'Train upper body on Monday and Thursday, lower body on Tuesday and Friday.'
                  : 'Muscles grow during recovery. Hit your protein target, stay hydrated, and get quality sleep tonight.'}
            </p>
          </div>

          {currentPlan.name === 'Review training' && onReview && (
            <Button onClick={onReview} className="w-full">
              Review block
            </Button>
          )}
          {gym && currentPlan.name === 'Review training' && onPlan && (
            <Button onClick={onPlan} className="w-full">
              Choose next plan
            </Button>
          )}
          {gym && currentPlan.key === 'D7' && [4, 8, 12].includes(gymWeek) && onReview && (
            <Button onClick={onReview} className="w-full">
              Review week {gymWeek}
            </Button>
          )}
          {onNavigateToDaily && (
            <Button variant="primary" size="lg" onClick={onNavigateToDaily} className="w-full">
              <span>Log Weight &amp; Daily Metrics</span>
              <span aria-hidden="true">→</span>
            </Button>
          )}

          {training &&
            selectedKey === scheduledKey &&
            !(gym && currentPlan.name === 'Review training') && (
              <NextWorkout today={dateStr} training={training} onPlan={onPlan} />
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

          {currentPlan.name !== 'Review training' && (
            <p style={{ fontSize: 'var(--text-sm)', color: 'var(--color-muted)' }}>
              {currentPlan.program === 'hybrid' || gym
                ? 'Tap a training day above to preview its exercises.'
                : 'Need to catch up? Tap any day above (D1–D6) to train today.'}
            </p>
          )}
        </Card>
      ) : (
        <Card className="routine flex flex-col gap-3">
          <div>
            <h2 className="text-h2 font-bold tracking-tight">{currentPlan.name}</h2>
            {gym && <p className="text-sm font-medium">{gymFocus(currentPlan.key)}</p>}
            {scheduledKey === selectedKey && scheduledKey !== getDayKeyFromDate(dateStr) && (
              <p className="text-sm font-semibold">Scheduled for today</p>
            )}
            <p className="text-sm text-muted">
              {currentPlan.key} · <span>{currentPlan.items.length}</span> exercises ·{' '}
              {currentPlan.items.reduce((sum, i) => sum + i.sets, 0)}{' '}
              {gym ? 'working sets' : 'sets'}
              {currentPlan.items.some((i) => i.skill) && ' incl. skills'}
            </p>
          </div>{' '}
          {onPlan && !activeSessionId && selectedKey !== scheduledKey ? (
            <details key={selectedKey}>
              <summary>Use this routine today</summary>
              <p className="text-sm text-muted mb-3">
                You&apos;re viewing a different day. Start this routine only if you mean to train it
                today.
              </p>
              {actions}
            </details>
          ) : (
            actions
          )}
          <details>
            <summary>View exercises</summary>
            {gym && (
              <p className="text-sm text-muted py-2">
                Warm up for 5–10 minutes, then use lighter sets to check the setup. Log both sides
                as one set. Rest before repeating the same side.
              </p>
            )}
            <div className="flex flex-col gap-2">
              {currentPlan.items.map((item, idx) => (
                <div
                  key={`${item.exercise}-${idx}`}
                  className="flex items-start justify-between gap-2 py-2.5 px-3 rounded-md"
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
                        className="font-semibold break-words min-w-0"
                        style={{
                          fontSize: 'var(--text-sm)',
                          color: 'var(--color-text)',
                        }}
                      >
                        {exerciseName(item.exercise)}
                      </span>
                    </div>
                    {gym && item.perSide && (
                      <span className="pl-7 text-xs text-muted">Per side</span>
                    )}
                    {item.notes && (
                      <span
                        className="pl-7"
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
                        {(!currentPlan.program || gym) && item.rir && <>RIR {item.rir} · </>}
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
        <button className="menu-row" onClick={onNavigateToDaily}>
          <span>Daily metrics</span>
          <span className="text-muted font-normal">{dailyStatus} ›</span>
        </button>
      )}
      <details className="panel">
        <summary>
          Recovery estimate <span className="text-muted">{readiness?.score ?? ''}</span>
        </summary>
        <ReadinessCard readiness={readiness} />
      </details>
      {onCoach && (
        <button className="menu-row" onClick={onCoach}>
          Ask Coach <span aria-hidden="true">›</span>
        </button>
      )}
      <SkipBottomSheet
        fixedSchedule={gym}
        isOpen={showSkipSheet}
        onClose={() => setShowSkipSheet(false)}
        level="day"
        title={`${currentPlan.key} – ${currentPlan.name}`}
        onConfirm={handleSkipConfirm}
      />
    </div>
  );
};
