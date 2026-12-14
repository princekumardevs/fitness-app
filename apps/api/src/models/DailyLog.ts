import { Schema, model } from 'mongoose';

export interface IDailyLog {
  date: string; // YYYY-MM-DD, unique
  weightKg?: number;
  weightRevision?: string;
  steps?: number;
  sleepHours?: number;
  calories?: number | null;
  calorieRevision?: string;
  caloriesComplete?: boolean;
  confirmedCalories?: number;
  confirmationAt?: Date;
  proteinG?: number;
  note?: string;
  updatedAt?: Date;
  createdAt?: Date;
}

const DailyLogSchema = new Schema<IDailyLog>(
  {
    date: { type: String, required: true, unique: true },
    weightKg: { type: Number },
    weightRevision: String,
    steps: { type: Number },
    sleepHours: { type: Number },
    calories: { type: Number },
    calorieRevision: String,
    caloriesComplete: Boolean,
    confirmedCalories: Number,
    confirmationAt: Date,
    proteinG: { type: Number },
    note: { type: String },
  },
  { timestamps: true },
);

export const DailyLog = model<IDailyLog>('DailyLog', DailyLogSchema);
