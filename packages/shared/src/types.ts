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
  exercise: string; // slug
  sets: number;
  repMin: number;
  repMax: number;
  restSec: number;
  notes?: string;
}

export interface IPlanDay {
  _id?: string;
  key: PlanDayKey;
  name: string;
  kind: 'training' | 'rest';
  items: IPlanItem[];
}

export interface ISession {
  _id?: string;
  date: string; // YYYY-MM-DD
  planDayKey: string;
  startedAt?: string;
  finishedAt?: string;
  notes?: string;
  fatigue?: number; // 1-5
  clientId?: string;
  createdAt?: string;
  updatedAt?: string;
  deletedAt?: string;
  editedAt?: string;
}

export interface ISetLog {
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
}

export interface IDailyLog {
  _id?: string;
  date: string;
  weightKg?: number;
  steps?: number;
  sleepHours?: number;
  calories?: number;
  proteinG?: number;
  note?: string;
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
  targets: Record<string, { min: number; max: number }>;
  increments: Record<string, number>;
  timezone: string;
}
