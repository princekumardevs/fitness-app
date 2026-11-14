import { Schema, model, Types } from 'mongoose';

export interface ISetLog {
  sessionId: Types.ObjectId;
  exercise: string; // slug
  setIndex: number;
  load?: number;
  loadUnit: 'perHand' | 'total';
  reps?: number;
  rir?: number; // 0–5
  isWarmup: boolean;
  clientId: string; // idempotency key from client
  updatedAt: Date;
  deletedAt?: Date; // sparse index — soft delete
  order?: number; // for drag-reorder within session+exercise
}

const SetLogSchema = new Schema<ISetLog>(
  {
    sessionId: { type: Schema.Types.ObjectId, ref: 'Session', required: true },
    exercise: { type: String, required: true },
    setIndex: { type: Number, required: true },
    load: { type: Number },
    loadUnit: { type: String, enum: ['perHand', 'total'], default: 'perHand' },
    reps: { type: Number },
    rir: { type: Number, min: 0, max: 5 },
    isWarmup: { type: Boolean, default: false },
    clientId: { type: String, required: true, unique: true },
    updatedAt: { type: Date, required: true },
    deletedAt: { type: Date },
    order: { type: Number },
  },
  { timestamps: false },
);

// Compound index for querying sets by session and exercise
SetLogSchema.index({ sessionId: 1, exercise: 1, setIndex: 1 });
SetLogSchema.index({ exercise: 1, updatedAt: -1 });
SetLogSchema.index({ deletedAt: 1 }, { sparse: true });
SetLogSchema.index({ sessionId: 1, order: 1 });

export const SetLog = model<ISetLog>('SetLog', SetLogSchema);
