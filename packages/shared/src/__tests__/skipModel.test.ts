import { describe, it, expect } from 'vitest';
import {
  resolveSessionStatus,
  resolveSetStatus,
  resolveExerciseStatus,
  SKIP_REASONS,
  type ISession,
  type ISetLog,
} from '../types.js';

describe('Skip Data Model & Backward Compatibility', () => {
  it('contains all 8 required skip reasons', () => {
    expect(SKIP_REASONS).toEqual([
      'sick',
      'injury_pain',
      'fatigue_sleep',
      'no_time',
      'travel',
      'equipment',
      'motivation',
      'other',
    ]);
  });

  it('backward compatibility: resolves session status when status field is missing', () => {
    const completedSession: Partial<ISession> = {
      date: '2026-11-10',
      planDayKey: 'D1',
      startedAt: '2026-11-10T10:00:00Z',
      finishedAt: '2026-11-10T11:00:00Z',
    };
    expect(resolveSessionStatus(completedSession)).toBe('completed');

    const inProgressSession: Partial<ISession> = {
      date: '2026-11-10',
      planDayKey: 'D1',
      startedAt: '2026-11-10T10:00:00Z',
    };
    expect(resolveSessionStatus(inProgressSession)).toBe('in_progress');

    const plannedSession: Partial<ISession> = {
      date: '2026-11-10',
      planDayKey: 'D1',
    };
    expect(resolveSessionStatus(plannedSession)).toBe('planned');

    const explicitSkippedSession: Partial<ISession> = {
      date: '2026-11-10',
      planDayKey: 'D1',
      status: 'skipped',
      skipReason: 'sick',
    };
    expect(resolveSessionStatus(explicitSkippedSession)).toBe('skipped');
  });

  it('backward compatibility: resolves set status when status is missing', () => {
    const legacySet: Partial<ISetLog> = {
      exercise: 'bench-press',
      reps: 10,
      rir: 1,
    };
    expect(resolveSetStatus(legacySet)).toBe('done');

    const skippedSet: Partial<ISetLog> = {
      exercise: 'bench-press',
      status: 'skipped',
      skipReason: 'injury_pain',
      bodyArea: 'shoulder',
      severity: 3,
    };
    expect(resolveSetStatus(skippedSet)).toBe('skipped');
  });

  it('resolves exercise status inside a session', () => {
    const session: Partial<ISession> = {
      exercises: [
        {
          exercise: 'bench-press',
          status: 'skipped',
          skipReason: 'equipment',
          skipNote: 'bench occupied',
        },
      ],
    };

    expect(resolveExerciseStatus(session, 'bench-press')).toBe('skipped');
    expect(resolveExerciseStatus(session, 'incline-dumbbell-press')).toBe('done');
  });
});
