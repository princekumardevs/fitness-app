import { Schema, model } from 'mongoose';

export interface IPlanItem {
  exercise: string; // Exercise slug
  sets: number;
  repMin: number;
  repMax: number;
  restSec: number;
  notes?: string;
}

export interface IPlanDay {
  key: 'D1' | 'D2' | 'D3' | 'D4' | 'D5' | 'D6' | 'D7';
  name: string;
  kind: 'training' | 'rest';
  items: IPlanItem[];
}

const PlanItemSchema = new Schema<IPlanItem>(
  {
    exercise: { type: String, required: true },
    sets: { type: Number, required: true },
    repMin: { type: Number, required: true },
    repMax: { type: Number, required: true },
    restSec: { type: Number, default: 90 },
    notes: { type: String },
  },
  { _id: false },
);

const PlanDaySchema = new Schema<IPlanDay>(
  {
    key: {
      type: String,
      required: true,
      unique: true,
      enum: ['D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7'],
    },
    name: { type: String, required: true },
    kind: { type: String, enum: ['training', 'rest'], required: true },
    items: { type: [PlanItemSchema], default: [] },
  },
  { timestamps: true },
);

export const PlanDay = model<IPlanDay>('PlanDay', PlanDaySchema);

