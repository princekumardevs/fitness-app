import Dexie, { type Table } from 'dexie';

export interface SyncQueueItem {
  id?: number;
  opId: string;
  entity: 'session' | 'set' | 'daily';
  action: 'upsert' | 'delete';
  clientId: string;
  updatedAt: string;
  payload: Record<string, unknown>;
  createdAt: number;
}

export interface CachedSession {
  clientId: string;
  id?: string;
  date: string;
  planDayKey: string;
  startedAt?: string;
  finishedAt?: string;
  notes?: string;
  fatigue?: number;
  updatedAt: string;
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
}

export interface CachedDailyLog {
  date: string;
  weightKg?: number;
  steps?: number;
  sleepHours?: number;
  calories?: number;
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
  }
}

export const db = new FitnessAppDatabase();

