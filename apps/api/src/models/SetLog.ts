import { Schema, model, Types } from 'mongoose';

export interface ISetLog {
  sessionId: Types.ObjectId;
  exercise: string; // slug
  setIndex: number;
  load?: number;
  loadUnit: 'perHand' | 'total';
  reps?: number;
  rir?: number; // 0, 1, 2, 3 (3 = 3+)
  isWarmup: boolean;
  clientId: string; // idempotency key from client
  updatedAt: Date;
}

const SetLogSchema = new Schema<ISetLog>(
  {
    sessionId: { type: Schema.Types.ObjectId, ref: 'Session', required: true },
    exercise: { type: String, required: true },
    setIndex: { type: Number, required: true },
    load: { type: Number },
    loadUnit: { type: String, enum: ['perHand', 'total'], default: 'perHand' },
    reps: { type: Number },
    rir: { type: Number, min: 0, max: 3 },
    isWarmup: { type: Boolean, default: false },
    clientId: { type: String, required: true, unique: true },
    updatedAt: { type: Date, required: true },
  },
  { timestamps: false },
);

// Compound index for querying sets by session and exercise
SetLogSchema.index({ sessionId: 1, exercise: 1, setIndex: 1 });
SetLogSchema.index({ exercise: 1, updatedAt: -1 });

export const SetLog = model<ISetLog>('SetLog', SetLogSchema);

