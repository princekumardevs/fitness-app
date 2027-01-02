import type { Block, NutritionGoal, TrainingSelection } from '@fitness-app/shared';
import { Schema, model } from 'mongoose';

interface MuscleTarget {
  min: number;
  max: number;
}

export interface ISettings {
  training?: TrainingSelection;
  nutrition?: NutritionGoal;
  block?: Block;
  targets: Record<string, MuscleTarget>;
  increments: Record<string, number>;
  timezone: string;
}

// Default weekly set targets per muscle (PRD §6)
const DEFAULT_TARGETS: Record<string, MuscleTarget> = {
  chest: { min: 12, max: 20 },
  lats: { min: 12, max: 20 },
  'side delts': { min: 8, max: 16 },
  'rear delts': { min: 8, max: 16 },
  triceps: { min: 8, max: 16 },
  biceps: { min: 8, max: 16 },
  quads: { min: 6, max: 12 },
  hamstrings: { min: 6, max: 12 },
  glutes: { min: 3, max: 9 },
  calves: { min: 6, max: 12 },
  abs: { min: 6, max: 12 },
};

const SettingsSchema = new Schema<ISettings>(
  {
    training: { type: Schema.Types.Mixed },
    block: { type: Schema.Types.Mixed },
    nutrition: { type: Schema.Types.Mixed },
    targets: {
      type: Schema.Types.Mixed,
      default: DEFAULT_TARGETS,
    },
    increments: {
      type: Schema.Types.Mixed,
      default: {},
    },
    timezone: { type: String, default: 'Asia/Kolkata' },
  },
  { timestamps: true },
);

export const Settings = model<ISettings>('Settings', SettingsSchema);
export { DEFAULT_TARGETS };
