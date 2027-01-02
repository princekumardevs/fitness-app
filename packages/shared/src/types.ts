import { isSkill } from './hybrid.js';
import { PlanDayKey } from './date.js';

export interface IExercise {
  slug: string;
  name: string;
  primaryMuscle: string;
  secondaryMuscles: string[];
  type: 'load' | 'bodyweight' | 'timed';
  increment: number;
  notes?: string;
}

export interface IPlanItem {
  rir?: string;
  skill?: boolean;
  perSide?: boolean;
  exercise: string; // slug
  sets: number;
  repMin: number;
  repMax: number;
  restSec: number;
  notes?: string;
}

export interface IPlanDay {
  program?: 'hybrid' | 'template' | 'gym';
  version?: number;
  sourceId?: string;
  _id?: string;
  key: PlanDayKey;
  name: string;
  kind: 'training' | 'rest';
  items: IPlanItem[];
}

export type SessionStatus = 'planned' | 'in_progress' | 'completed' | 'skipped';
export type ExerciseStatus = 'done' | 'skipped';
export type SetStatus = 'done' | 'skipped' | 'planned';

export type SkipReason =
  | 'sick'
  | 'injury_pain'
  | 'fatigue_sleep'
  | 'no_time'
  | 'travel'
  | 'equipment'
  | 'motivation'
  | 'other';

export const SKIP_REASONS: readonly SkipReason[] = [
  'sick',
  'injury_pain',
  'fatigue_sleep',
  'no_time',
  'travel',
  'equipment',
  'motivation',
  'other',
] as const;

export interface PainDetails {
  bodyArea?: string;
  severity?: number; // 1-5
}

export interface ISessionExerciseEntry {
  exercise: string; // slug
  status: ExerciseStatus;
  skipReason?: SkipReason;
  skipNote?: string;
  bodyArea?: string;
  severity?: number; // 1-5
}

export interface ISession {
  prescription?: IPlanDay;
  replacements?: ReplacementState;
  replacementAccess?: { enabled: boolean; locked: string[] };
  _id?: string;
  date: string; // YYYY-MM-DD
  planDayKey: string;
  status?: SessionStatus;
  startedAt?: string;
  finishedAt?: string;
  notes?: string;
  fatigue?: number; // 1-5
  clientId?: string;
  createdAt?: string;
  updatedAt?: string;
  deletedAt?: string;
  editedAt?: string;
  skipReason?: SkipReason;
  skipNote?: string;
  bodyArea?: string;
  severity?: number; // 1-5
  multiDayEnd?: string; // YYYY-MM-DD optional end date for multi-day skips
  shiftRestOfWeek?: boolean;
  exercises?: ISessionExerciseEntry[];
}

export interface ReplacementState {
  revision: number;
  changes: { id: string; index: number; original: string; item: IPlanItem | null }[];
}

export interface ISetLog {
  seconds?: number;
  assistance?: string;
  _id?: string;
  sessionId: string;
  exercise: string; // slug
  setIndex: number;
  load?: number;
  loadUnit: 'perHand' | 'total';
  reps?: number;
  rir?: number; // 0–5
  isWarmup: boolean;
  clientId: string;
  updatedAt: string;
  deletedAt?: string;
  order?: number;
  status?: SetStatus;
  skipReason?: SkipReason;
  skipNote?: string;
  bodyArea?: string;
  severity?: number; // 1-5
}

/**
 * Backward compatibility helper for session status.
 * If status is not explicitly set:
 * - finishedAt -> 'completed'
 * - startedAt -> 'in_progress'
 * - otherwise -> 'planned'
 */
export function resolveSessionStatus(session: Partial<ISession>): SessionStatus {
  if (session.status) return session.status;
  if (session.finishedAt) return 'completed';
  if (session.startedAt) return 'in_progress';
  return 'planned';
}

/**
 * Backward compatibility helper for set status.
 * Defaults to 'done' when status is omitted.
 */
export function resolveSetStatus(set: Partial<ISetLog>): SetStatus {
  return set.status ?? 'done';
}

export interface SetFilterable {
  exercise?: string;
  isWarmup?: boolean;
  status?: SetStatus;
  deletedAt?: string | Date | null;
  reps?: number;
  rir?: number;
}

/**
 * Returns true if a set is a valid completed working set:
 * not warmup, not skipped/planned, not soft-deleted, and reps >= 1.
 */
export function isValidWorkingSet(set: SetFilterable): boolean {
  if (set.exercise && isSkill(set.exercise)) return false;
  if (set.isWarmup) return false;
  if (set.status === 'skipped' || set.status === 'planned') return false;
  if (set.deletedAt) return false;
  if (typeof set.reps !== 'number' || Number.isNaN(set.reps) || set.reps < 1) return false;
  return true;
}

/**
 * Returns true if a set is a hard set:
 * valid working set with RIR <= 2 (3+ is not hard, undefined is not hard).
 */
export function isHardSet(set: SetFilterable): boolean {
  if (!isValidWorkingSet(set)) return false;
  if (typeof set.rir !== 'number' || Number.isNaN(set.rir) || set.rir > 2 || set.rir < 0) {
    return false;
  }
  return true;
}

/**
 * Backward compatibility helper for exercise status within a session.
 * Checks session.exercises entry; defaults to 'done' if omitted.
 */
export function resolveExerciseStatus(
  session: Partial<ISession>,
  exerciseSlug: string,
): ExerciseStatus {
  const match = session.exercises?.find((e) => e.exercise === exerciseSlug);
  return match?.status ?? 'done';
}

export interface IDailyLog {
  _id?: string;
  date: string;
  weightKg?: number | null;
  steps?: number | null;
  sleepHours?: number | null;
  calories?: number | null;
  calorieRevision?: string;
  caloriesComplete?: boolean;
  confirmedCalories?: number;
  proteinG?: number | null;
  note?: string | null;
}

export interface IMeasurement {
  _id?: string;
  date: string;
  waist?: number;
  chest?: number;
  arm?: number;
  shoulders?: number;
  notes?: string;
  updatedAt?: string;
}

export interface ISettings {
  nutrition?: import('./adaptiveNutrition.js').NutritionGoal;
  targets: Record<string, { min: number; max: number }>;
  increments: Record<string, number>;
  timezone: string;
}
