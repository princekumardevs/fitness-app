import Dexie, { type Table } from 'dexie';
import type {
  ISetLog,
  SessionStatus,
  SetStatus,
  SkipReason,
  ISessionExerciseEntry,
} from '@fitness-app/shared';

export interface SyncQueueItem {
  id?: number;
  opId: string;
  // Local only. Older queue entries start at version zero, without a migration.
  revision?: number;
  entity: 'session' | 'set' | 'daily';
  action: 'upsert' | 'delete';
  clientId: string;
  updatedAt: string;
  payload: Record<string, unknown>;
  createdAt: number;
  isNew?: boolean;
  status?: 'pending' | 'failed';
  retryCount?: number;
  nextRetryAt?: number;
  lastError?: string;
}

export interface CachedSession {
  clientId: string;
  id?: string;
  _id?: string;
  date: string;
  planDayKey: string;
  status?: SessionStatus;
  startedAt?: string;
  finishedAt?: string;
  notes?: string;
  fatigue?: number;
  sets?: ISetLog[];
  lastSetsByExercise?: Record<string, { sessionDate: string | null; sets: ISetLog[] }>;
  updatedAt: string;
  deletedAt?: string;
  editedAt?: string;
  durationMin?: number | null;
  totalHardSets?: number;
  hasPR?: boolean;
  skipReason?: SkipReason;
  skipNote?: string;
  bodyArea?: string;
  severity?: number;
  multiDayEnd?: string;
  shiftRestOfWeek?: boolean;
  exercises?: ISessionExerciseEntry[];
}

export interface CachedSet {
  clientId: string;
  sessionId: string;
  exercise: string;
  setIndex: number;
  load?: number;
  loadUnit: 'perHand' | 'total';
  reps?: number;
  rir?: number;
  isWarmup: boolean;
  updatedAt: string;
  deletedAt?: string;
  order?: number;
  status?: SetStatus;
  skipReason?: SkipReason;
  skipNote?: string;
  bodyArea?: string;
  severity?: number;
}

export interface CachedDailyLog {
  date: string;
  weightKg?: number;
  steps?: number;
  sleepHours?: number;
  calories?: number | null;
  calorieRevision?: string;
  caloriesComplete?: boolean;
  confirmedCalories?: number;
  proteinG?: number;
  note?: string;
  updatedAt: string;
}

export class FitnessAppDatabase extends Dexie {
  syncQueue!: Table<SyncQueueItem, number>;
  cachedSessions!: Table<CachedSession, string>;
  cachedSets!: Table<CachedSet, string>;
  cachedDailyLogs!: Table<CachedDailyLog, string>;

  constructor() {
    super('FitnessAppDB');
    this.version(1).stores({
      syncQueue: '++id, opId, entity, action, clientId, createdAt',
      cachedSessions: 'clientId, date, planDayKey',
      cachedSets: 'clientId, sessionId, exercise',
      cachedDailyLogs: 'date',
    });
    this.version(2).stores({
      cachedSessions: 'clientId, date, planDayKey, deletedAt',
      cachedSets: 'clientId, sessionId, exercise, deletedAt',
    });
    this.version(3).stores({
      cachedSessions: 'clientId, date, planDayKey, deletedAt, status',
      cachedSets: 'clientId, sessionId, exercise, deletedAt, status',
    });
    this.version(4).stores({
      syncQueue: '++id, opId, entity, action, clientId, createdAt, status',
    });
    this.version(5)
      .stores({
        syncQueue: '++id, opId, entity, action, clientId, createdAt, status',
        cachedSessions: 'clientId, date, planDayKey, deletedAt, status',
        cachedSets: 'clientId, sessionId, exercise, deletedAt, status',
        cachedDailyLogs: 'date',
      })
      .upgrade(async (tx) => {
        const resolvePullUpSlug = (slug: string, load?: number): string => {
          if (slug !== 'pull-up' && slug !== 'pullup') return slug;
          return typeof load === 'number' && load > 0 ? 'weighted-pull-up' : 'pull-up-bw';
        };

        await tx
          .table('cachedSets')
          .toCollection()
          .modify((set: CachedSet) => {
            if (set.exercise === 'pull-up' || set.exercise === 'pullup') {
              set.exercise = resolvePullUpSlug(set.exercise, set.load);
            }
          });

        await tx
          .table('syncQueue')
          .toCollection()
          .modify((item: SyncQueueItem) => {
            if (item.entity === 'set' && item.payload) {
              const ex = item.payload['exercise'];
              if (ex === 'pull-up' || ex === 'pullup') {
                const load = item.payload['load'] as number | undefined;
                item.payload['exercise'] = resolvePullUpSlug(ex, load);
              }
            }
          });

        await tx
          .table('cachedSessions')
          .toCollection()
          .modify((session: CachedSession) => {
            if (session.sets) {
              for (const s of session.sets) {
                if (s.exercise === 'pull-up' || s.exercise === 'pullup') {
                  s.exercise = resolvePullUpSlug(s.exercise, s.load);
                }
              }
            }
            if (session.lastSetsByExercise) {
              delete session.lastSetsByExercise['pull-up'];
              delete session.lastSetsByExercise['pullup'];
            }
          });
      });
  }
}

export const db = new FitnessAppDatabase();
