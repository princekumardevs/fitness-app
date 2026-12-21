import { Schema, model } from 'mongoose';
import type {
  IPlanDay,
  ReplacementState,
  SessionStatus,
  SkipReason,
  ISessionExerciseEntry,
} from '@fitness-app/shared';

export interface ISession {
  date: string; // YYYY-MM-DD
  planDayKey: string;
  prescription?: IPlanDay;
  replacements?: ReplacementState;
  status?: SessionStatus;
  beforeSkip?: { status: SessionStatus; finishedAt?: Date };
  startedAt?: Date;
  finishedAt?: Date;
  notes?: string;
  fatigue?: number; // 1-5
  clientId?: string;
  updatedAt?: Date;
  createdAt?: Date;
  deletedAt?: Date; // sparse index — soft delete
  editedAt?: Date; // set whenever session is edited after creation
  skipReason?: SkipReason;
  skipNote?: string;
  bodyArea?: string;
  severity?: number; // 1-5
  multiDayEnd?: string; // YYYY-MM-DD
  shiftRestOfWeek?: boolean;
  exercises?: ISessionExerciseEntry[];
}

const SessionExerciseSchema = new Schema<ISessionExerciseEntry>(
  {
    exercise: { type: String, required: true },
    status: { type: String, enum: ['done', 'skipped'], default: 'done' },
    skipReason: {
      type: String,
      enum: [
        'sick',
        'injury_pain',
        'fatigue_sleep',
        'no_time',
        'travel',
        'equipment',
        'motivation',
        'other',
      ],
    },
    skipNote: { type: String },
    bodyArea: { type: String },
    severity: { type: Number, min: 1, max: 5 },
  },
  { _id: false },
);

const SessionSchema = new Schema<ISession>(
  {
    date: { type: String, required: true },
    prescription: { type: Schema.Types.Mixed },
    replacements: { type: Schema.Types.Mixed },
    planDayKey: { type: String, required: true },
    status: {
      type: String,
      enum: ['planned', 'in_progress', 'completed', 'skipped'],
      default: 'planned',
    },
    beforeSkip: { type: new Schema({ status: String, finishedAt: Date }, { _id: false }) },
    startedAt: { type: Date },
    finishedAt: { type: Date },
    notes: { type: String },
    fatigue: { type: Number, min: 1, max: 5 },
    clientId: { type: String, sparse: true, index: true },
    deletedAt: { type: Date },
    editedAt: { type: Date },
    skipReason: {
      type: String,
      enum: [
        'sick',
        'injury_pain',
        'fatigue_sleep',
        'no_time',
        'travel',
        'equipment',
        'motivation',
        'other',
      ],
    },
    skipNote: { type: String },
    bodyArea: { type: String },
    severity: { type: Number, min: 1, max: 5 },
    multiDayEnd: { type: String },
    shiftRestOfWeek: { type: Boolean, default: false },
    exercises: [SessionExerciseSchema],
  },
  { timestamps: true },
);

SessionSchema.index({ date: -1, startedAt: -1 });
SessionSchema.index({ planDayKey: 1, date: -1 });
SessionSchema.index({ deletedAt: 1 }, { sparse: true });
SessionSchema.index({ status: 1 });

export const Session = model<ISession>('Session', SessionSchema);
