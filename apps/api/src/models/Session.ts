import { Schema, model } from 'mongoose';

export interface ISession {
  date: string; // YYYY-MM-DD
  planDayKey: string;
  startedAt?: Date;
  finishedAt?: Date;
  notes?: string;
  fatigue?: number; // 1-5
}

const SessionSchema = new Schema<ISession>(
  {
    date: { type: String, required: true },
    planDayKey: { type: String, required: true },
    startedAt: { type: Date },
    finishedAt: { type: Date },
    notes: { type: String },
    fatigue: { type: Number, min: 1, max: 5 },
  },
  { timestamps: true },
);

export const Session = model<ISession>('Session', SessionSchema);

