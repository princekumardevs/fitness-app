import { Schema, model } from 'mongoose';
import type { IDailyLog as DailyFields } from '@fitness-app/shared';

export interface IDailyLog extends Omit<DailyFields, '_id'> {
  weightRevision?: string;
  confirmationAt?: Date;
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

export function caloriesConfirmed(d: IDailyLog) {
  return d.calories != null && d.caloriesComplete === true && d.calories === d.confirmedCalories;
}
