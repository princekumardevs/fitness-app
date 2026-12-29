import { expect, it } from 'vitest';
import { activeSession, recordedWork, scheduledSession } from '../activity.js';

it('resolves Today overrides in order and honors IST start dates for legacy workouts', () => {
  const date = '2026-12-28';
  const skipped = { date, status: 'skipped' as const };
  const planned = { date, status: 'planned' as const };
  const legacy = { date, startedAt: '2026-12-27T18:30:00Z' };
  expect(scheduledSession([skipped])).toBe(skipped);
  expect(scheduledSession([skipped, planned])).toBe(planned);
  expect(scheduledSession([skipped, planned, legacy])).toBe(legacy);
  expect(activeSession({ ...legacy, startedAt: '2026-12-27T18:29:59Z' })).toBe(false);
  expect(activeSession({ ...legacy, finishedAt: new Date() })).toBe(false);
  expect(activeSession({ ...legacy, deletedAt: new Date() })).toBe(false);
  expect(activeSession({ date, status: 'in_progress' })).toBe(true);
  expect(scheduledSession([])).toBeUndefined();
});

it('requires recorded reps or time and excludes unperformed work', () => {
  const row = { isWarmup: false, reps: 1 };
  expect(recordedWork(row)).toBe(true);
  expect(recordedWork({ isWarmup: false, seconds: 8 })).toBe(true);
  expect(recordedWork({ ...row, reps: 0 })).toBe(false);
  expect(recordedWork({ ...row, status: 'planned' })).toBe(false);
  expect(recordedWork({ ...row, status: 'skipped' })).toBe(false);
  expect(recordedWork({ ...row, isWarmup: true })).toBe(false);
  expect(recordedWork({ ...row, deletedAt: '2026-12-28T10:00:00Z' })).toBe(false);
});
