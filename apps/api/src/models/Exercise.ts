import { Schema, model } from 'mongoose';

export interface IExercise {
  slug: string;
  name: string;
  primaryMuscle: string;
  secondaryMuscles: string[];
  type: 'load' | 'bodyweight' | 'timed';
  increment: number;
  notes?: string;
}

const ExerciseSchema = new Schema<IExercise>(
  {
    slug: { type: String, required: true, unique: true, trim: true },
    name: { type: String, required: true, trim: true },
    primaryMuscle: { type: String, required: true },
    secondaryMuscles: { type: [String], default: [] },
    type: { type: String, enum: ['load', 'bodyweight', 'timed'], required: true },
    increment: { type: Number, default: 2.5 },
    notes: { type: String },
  },
  { timestamps: true },
);

export const Exercise = model<IExercise>('Exercise', ExerciseSchema);

