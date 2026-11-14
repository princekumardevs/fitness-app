import { Schema, model } from 'mongoose';

export interface ISession {
  date: string; // YYYY-MM-DD
  planDayKey: string;
  startedAt?: Date;
  finishedAt?: Date;
  notes?: string;
  fatigue?: number; // 1-5
  clientId?: string;
  updatedAt?: Date;
  createdAt?: Date;
  deletedAt?: Date; // sparse index — soft delete
  editedAt?: Date; // set whenever session is edited after creation
}

const SessionSchema = new Schema<ISession>(
  {
    date: { type: String, required: true },
    planDayKey: { type: String, required: true },
    startedAt: { type: Date },
    finishedAt: { type: Date },
    notes: { type: String },
    fatigue: { type: Number, min: 1, max: 5 },
    clientId: { type: String, sparse: true, index: true },
    deletedAt: { type: Date },
    editedAt: { type: Date },
  },
  { timestamps: true },
);

SessionSchema.index({ date: -1, startedAt: -1 });
SessionSchema.index({ planDayKey: 1, date: -1 });
SessionSchema.index({ deletedAt: 1 }, { sparse: true });

export const Session = model<ISession>('Session', SessionSchema);
