import { Schema, model } from 'mongoose';

export interface IDailyLog {
  date: string; // YYYY-MM-DD, unique
  weightKg?: number;
  steps?: number;
  sleepHours?: number;
  calories?: number;
  proteinG?: number;
  note?: string;
  updatedAt?: Date;
  createdAt?: Date;
}

const DailyLogSchema = new Schema<IDailyLog>(
  {
    date: { type: String, required: true, unique: true },
    weightKg: { type: Number },
    steps: { type: Number },
    sleepHours: { type: Number },
    calories: { type: Number },
    proteinG: { type: Number },
    note: { type: String },
  },
  { timestamps: true },
);

export const DailyLog = model<IDailyLog>('DailyLog', DailyLogSchema);

