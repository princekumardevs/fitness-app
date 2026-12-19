import React, { useState } from 'react';
import type { ReadinessScoreResult } from '@fitness-app/shared';

interface ReadinessCardProps {
  readiness: ReadinessScoreResult | null;
}

export const ReadinessCard: React.FC<ReadinessCardProps> = ({ readiness }) => {
  const [showFormula, setShowFormula] = useState(false);

  if (!readiness) {
    return (
      <div
        className="flex flex-col gap-2 p-4 rounded-lg text-center"
        style={{
          background: 'var(--color-surface)',
          border: '1px solid var(--color-border)',
        }}
      >
        <div
          className="flex items-center justify-center gap-2"
          style={{ color: 'var(--color-muted)' }}
        >
          <span className="text-xl">⚡</span>
          <span className="font-semibold" style={{ fontSize: 'var(--text-sm)' }}>
            No recovery data yet
          </span>
        </div>
        <p style={{ fontSize: 'var(--text-sm)', color: 'var(--color-muted)' }}>
          Log last night&apos;s sleep or finish a training session with fatigue rating to calculate
          your daily readiness.
        </p>
      </div>
    );
  }

  const isOptimal = readiness.rating === 'optimal';

  return (
    <div
      className="flex flex-col gap-3 p-4 rounded-lg"
      style={{
        background: 'var(--color-surface)',
        border: '1px solid var(--color-border)',
      }}
    >
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-base" aria-hidden="true">
            ⚡
          </span>
          <div className="flex flex-col">
            <span
              className="font-semibold uppercase tracking-[0.08em]"
              style={{
                fontSize: 'var(--text-overline)',
                color: 'var(--color-muted)',
                fontFamily: 'var(--font-mono)',
              }}
            >
              Recovery &amp; Potentiation
            </span>
            <h2
              className="font-semibold"
              style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text)' }}
            >
              Daily Training Readiness
            </h2>
          </div>
        </div>

        {/* Rating Badge */}
        <span
          className="font-semibold uppercase tracking-[0.08em] px-2 py-0.5 rounded-sm"
          style={{
            fontSize: 'var(--text-overline)',
            background: isOptimal ? 'var(--color-primary)' : 'var(--color-surface-raised)',
            color: isOptimal ? 'var(--color-on-primary)' : 'var(--color-text)',
            border: '1px solid var(--color-border)',
          }}
        >
          {isOptimal ? 'Higher' : readiness.rating} estimate
        </span>
      </div>

      {/* Main Score Display */}
      <div
        className="flex items-baseline justify-between py-1"
        style={{ borderBottom: '1px solid var(--color-border)' }}
      >
        <div className="flex items-baseline gap-1.5">
          <span
            className="font-light tabular-nums leading-none"
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 'var(--text-stat)',
              color: 'var(--color-text)',
            }}
          >
            {readiness.score}
          </span>
          <span
            className="font-semibold"
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 'var(--text-sm)',
              color: 'var(--color-muted)',
            }}
          >
            / 100
          </span>
        </div>
        <p
          className="text-right leading-snug max-w-[280px]"
          style={{ fontSize: 'var(--text-sm)', color: 'var(--color-muted)' }}
        >
          {readiness.summary} {readiness.components.length}/3 inputs ·{' '}
          {readiness.components.length < 3 ? 'Limited confidence' : 'Rough estimate'}
        </p>
      </div>

      {/* Component breakdown */}
      <div className="grid grid-cols-3 gap-1.5 sm:gap-2 pt-1">
        {readiness.components.map((comp) => (
          <div
            key={comp.name}
            className="flex flex-col items-center p-1.5 sm:p-2 rounded-md text-center gap-0.5"
            style={{
              background: 'var(--color-surface-raised)',
              border: '1px solid var(--color-border)',
            }}
          >
            <span
              className="font-semibold uppercase tracking-[0.08em]"
              style={{ fontSize: 'var(--text-overline)', color: 'var(--color-muted)' }}
            >
              {comp.name}
            </span>
            <span
              className="font-semibold tabular-nums"
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: 'var(--text-sm)',
                color: 'var(--color-text)',
              }}
            >
              {comp.rawValue}
            </span>
            <span
              className="font-semibold tabular-nums"
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: 'var(--text-overline)',
                color: 'var(--color-muted)',
              }}
            >
              {comp.score}%
            </span>
          </div>
        ))}
      </div>

      {/* Formula toggle */}
      <div className="pt-1">
        <button
          type="button"
          onClick={() => setShowFormula((prev) => !prev)}
          aria-label="How readiness is calculated"
          className="font-semibold hover:opacity-70 transition-opacity flex items-center gap-1"
          style={{
            fontSize: 'var(--text-sm)',
            color: 'var(--color-muted)',
            transitionDuration: 'var(--duration-fast)',
          }}
        >
          <span>{showFormula ? '▾ Hide formula' : '▸ How readiness is calculated?'}</span>
        </button>

        {showFormula && (
          <div
            className="mt-2 p-3 rounded-md leading-relaxed flex flex-col gap-1.5"
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 'var(--text-sm)',
              background: 'var(--color-surface-raised)',
              border: '1px solid var(--color-border)',
              color: 'var(--color-muted)',
            }}
          >
            <div>
              <span className="font-semibold" style={{ color: 'var(--color-text)' }}>
                Formula:
              </span>{' '}
              {readiness.formula}
            </div>
            <div
              className="pt-1 flex flex-col gap-0.5"
              style={{
                borderTop: '1px solid var(--color-border)',
                fontSize: 'var(--text-overline)',
              }}
            >
              {readiness.components.map((c) => (
                <div key={c.name}>
                  •{' '}
                  <span style={{ color: 'var(--color-text)' }}>
                    {c.name} ({Math.round(c.weight * 100)}%):
                  </span>{' '}
                  {c.formula}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
