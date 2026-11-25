import { describe, it, expect } from 'vitest';
import { evaluateDeload, type DeloadInput } from '../deload.js';

describe('Deload Suggestion Engine (evaluateDeload)', () => {
  it('does not suggest deload when fewer than 2 sessions are provided', () => {
    const input: DeloadInput = {
      recentSessions: [
        {
          date: '2026-11-02',
          fatigue: 4,
          exerciseReps: { 'incline-db-press': 40 },
        },
      ],
      recentAvgSleep: 5.5,
    };

    const result = evaluateDeload(input);
    expect(result.suggestDeload).toBe(false);
    expect(result.dropCount).toBe(0);
  });

  it('does not suggest deload when reps are steady or increasing across sessions', () => {
    const input: DeloadInput = {
      recentSessions: [
        {
          date: '2026-11-04',
          fatigue: 4,
          exerciseReps: {
            'incline-db-press': 48,
            'lateral-raise': 60,
            'seated-db-press': 24,
          },
        },
        {
          date: '2026-11-01',
          fatigue: 3,
          exerciseReps: {
            'incline-db-press': 45,
            'lateral-raise': 58,
            'seated-db-press': 22,
          },
        },
      ],
      recentAvgSleep: 5,
    };

    const result = evaluateDeload(input);
    expect(result.suggestDeload).toBe(false);
    expect(result.dropCount).toBe(0);
  });

  it('does not suggest deload when reps drop on only 1 or 2 exercises (threshold is >= 3)', () => {
    const input: DeloadInput = {
      recentSessions: [
        // Latest session
        {
          date: '2026-11-04',
          fatigue: 5,
          exerciseReps: {
            'incline-db-press': 36, // dropped (42 -> 36)
            'lateral-raise': 50, // dropped (55 -> 50)
            'seated-db-press': 24, // kept same (24 -> 24)
            'db-fly': 40, // improved (38 -> 40)
          },
        },
        // Previous session
        {
          date: '2026-11-01',
          fatigue: 3,
          exerciseReps: {
            'incline-db-press': 42,
            'lateral-raise': 55,
            'seated-db-press': 24,
            'db-fly': 38,
          },
        },
      ],
      recentAvgSleep: 5,
    };

    const result = evaluateDeload(input);
    expect(result.suggestDeload).toBe(false);
    expect(result.dropCount).toBe(2);
  });

  it('does not suggest deload when reps drop on >= 3 exercises, but fatigue is < 4 and sleep >= 6', () => {
    const input: DeloadInput = {
      recentSessions: [
        {
          date: '2026-11-04',
          fatigue: 3, // normal fatigue
          exerciseReps: {
            'incline-db-press': 30, // dropped (40 -> 30)
            'lateral-raise': 45, // dropped (55 -> 45)
            'seated-db-press': 18, // dropped (24 -> 18)
          },
        },
        {
          date: '2026-11-01',
          fatigue: 2,
          exerciseReps: {
            'incline-db-press': 40,
            'lateral-raise': 55,
            'seated-db-press': 24,
          },
        },
      ],
      recentAvgSleep: 7.5, // well rested
    };

    const result = evaluateDeload(input);
    expect(result.suggestDeload).toBe(false);
    expect(result.dropCount).toBe(3);
  });

  it('suggests deload when reps drop on >= 3 exercises AND fatigue >= 4', () => {
    const input: DeloadInput = {
      recentSessions: [
        {
          date: '2026-11-04',
          fatigue: 4,
          exerciseReps: {
            'incline-db-press': 32, // dropped
            'lateral-raise': 44, // dropped
            'seated-db-press': 16, // dropped
          },
        },
        {
          date: '2026-11-01',
          fatigue: 3,
          exerciseReps: {
            'incline-db-press': 40,
            'lateral-raise': 55,
            'seated-db-press': 24,
          },
        },
      ],
      recentAvgSleep: 7,
    };

    const result = evaluateDeload(input);
    expect(result.suggestDeload).toBe(true);
    expect(result.dropCount).toBe(3);
    expect(result.fatigue).toBe(4);
    expect(result.reason).toMatch(/40%/i);
    expect(result.reason).toMatch(/fatigue/i);
  });

  it('suggests deload when reps drop on >= 3 exercises AND recent sleep < 6h', () => {
    const input: DeloadInput = {
      recentSessions: [
        {
          date: '2026-11-04',
          fatigue: 3, // fatigue not high, but sleep is low
          exerciseReps: {
            'incline-db-press': 32, // dropped
            'lateral-raise': 44, // dropped
            'seated-db-press': 16, // dropped
          },
        },
        {
          date: '2026-11-01',
          fatigue: 2,
          exerciseReps: {
            'incline-db-press': 40,
            'lateral-raise': 55,
            'seated-db-press': 24,
          },
        },
      ],
      recentAvgSleep: 5.2,
    };

    const result = evaluateDeload(input);
    expect(result.suggestDeload).toBe(true);
    expect(result.dropCount).toBe(3);
    expect(result.sleepHours).toBe(5.2);
    expect(result.reason).toMatch(/sleep/i);
    expect(result.reason).toMatch(/40%/i);
  });

  it('sets suggestEasyReturn without suggestDeload when 2+ sick/injury skips occur without performance drop', () => {
    const result = evaluateDeload({
      recentSessions: [],
      skippedDaysInWeek: [
        { date: '2026-11-02', skipReason: 'sick' },
        { date: '2026-11-03', skipReason: 'injury_pain' },
      ],
    });
    expect(result.suggestDeload).toBe(false);
    expect(result.suggestEasyReturn).toBe(true);
  });

  it('sorts sessions chronologically descending even if passed in ascending order', () => {
    const result = evaluateDeload({
      recentSessions: [
        {
          date: '2026-11-01',
          fatigue: 2,
          exerciseReps: { a: 40, b: 40, c: 40 },
        },
        {
          date: '2026-11-04',
          fatigue: 5,
          exerciseReps: { a: 30, b: 30, c: 30 },
        },
      ],
    });
    expect(result.suggestDeload).toBe(true);
    expect(result.dropCount).toBe(3);
    expect(result.fatigue).toBe(5);
  });
});
