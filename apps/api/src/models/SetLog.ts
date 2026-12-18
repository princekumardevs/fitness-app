import { Schema, model, Types } from 'mongoose';
import type { SetStatus, SkipReason } from '@fitness-app/shared';

export interface ISetLog {
  sessionId: Types.ObjectId;
  exercise: string; // slug
  setIndex: number;
  load?: number;
  loadUnit: 'perHand' | 'total';
  reps?: number;
  seconds?: number;
  assistance?: string;
  rir?: number; // 0–5
  isWarmup: boolean;
  clientId: string; // idempotency key from client
  updatedAt: Date;
  deletedAt?: Date; // sparse index — soft delete
  order?: number; // for drag-reorder within session+exercise
  status?: SetStatus;
  skipReason?: SkipReason;
  skipNote?: string;
  bodyArea?: string;
  severity?: number; // 1-5
}

const SetLogSchema = new Schema<ISetLog>(
  {
    sessionId: { type: Schema.Types.ObjectId, ref: 'Session', required: true },
    exercise: { type: String, required: true },
    setIndex: { type: Number, required: true },
    load: { type: Number },
    loadUnit: { type: String, enum: ['perHand', 'total'], default: 'perHand' },
    reps: { type: Number },
    seconds: { type: Number, min: 1, max: 3600 },
    assistance: { type: String, maxlength: 80 },
    rir: { type: Number, min: 0, max: 5 },
    isWarmup: { type: Boolean, default: false },
    clientId: { type: String, required: true, unique: true },
    updatedAt: { type: Date, required: true },
    deletedAt: { type: Date },
    order: { type: Number },
    status: { type: String, enum: ['done', 'skipped'], default: 'done' },
    skipReason: {
      type: String,
      enum: [
        'sick',
        'injury_pain',
        'fatigue_sleep',
        'no_time',
        'travel',
        'equipment',
        'motivation',
        'other',
      ],
    },
    skipNote: { type: String },
    bodyArea: { type: String },
    severity: { type: Number, min: 1, max: 5 },
  },
  { timestamps: false },
);

// Compound index for querying sets by session and exercise
SetLogSchema.index({ sessionId: 1, exercise: 1, setIndex: 1 });
SetLogSchema.index({ exercise: 1, updatedAt: -1 });
SetLogSchema.index({ deletedAt: 1 }, { sparse: true });
SetLogSchema.index({ sessionId: 1, order: 1 });

export const SetLog = model<ISetLog>('SetLog', SetLogSchema);
