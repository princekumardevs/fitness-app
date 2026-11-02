import { Schema, model } from 'mongoose';
import type { IMeasurement } from '@fitness-app/shared';

const MeasurementSchema = new Schema<IMeasurement>(
  {
    date: { type: String, required: true, unique: true },
    waist: { type: Number },
    chest: { type: Number },
    arm: { type: Number },
    shoulders: { type: Number },
    notes: { type: String },
    updatedAt: { type: String },
  },
  { timestamps: true },
);

export const Measurement = model<IMeasurement>('Measurement', MeasurementSchema);

