import { randomUUID } from 'node:crypto';
import type { QueryFilter } from 'mongoose';
import { z } from 'zod';
import { isFutureDateIST } from '@fitness-app/shared';
import { DailyLog, type IDailyLog } from '../models/DailyLog.js';
import { withDailyWrite } from '../services/nutritionTransaction.js';
import { duplicateKey, IdentityError, insertIfAbsent } from '../services/recordIdentity.js';
import { apiValidation, integer } from '../validation.js';
import type { SyncOperation, SyncResult } from './sync.js';

const confirmationSchema = z.strictObject({
  date: z.iso.date(),
  calorieRevision: z.uuid().optional(),
  caloriesComplete: z.boolean(),
  confirmedCalories: z.number().min(0).max(20000),
});

const syncDailyPayloadSchema = z.looseObject({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date format')
    .optional(),
  weightKg: z.number().min(30).max(300).optional().nullable(),
  steps: integer.min(0).max(100000).optional().nullable(),
  sleepHours: z.number().min(0).max(24).optional().nullable(),
  calorieRevision: z.uuid().optional(),
  calories: z.number().min(0).max(20000).optional().nullable(),
  proteinG: z.number().min(0).max(1000).optional().nullable(),
  note: z.string().optional().nullable(),
});

export async function syncDaily(
  { id, clientId, payload, action }: SyncOperation,
  opDate: Date,
  notNewer: QueryFilter<IDailyLog>,
): Promise<SyncResult> {
  const key = clientId.replace(/^daily-/, '');
  const date = payload.date ?? key;
  if (
    typeof date !== 'string' ||
    ((clientId.startsWith('daily-') || /^\d{4}-\d{2}-\d{2}$/.test(key)) && key !== date) ||
    !z.iso.date().safeParse(date).success ||
    isFutureDateIST(date)
  ) {
    return { id, status: 'conflict', error: 'Missing, invalid, or future date for daily log' };
  }

  if (action === 'delete') {
    const removed = await withDailyWrite(async (session) =>
      DailyLog.deleteOne({ date, ...notNewer }, { session }),
    );
    return {
      id,
      status: !removed.deletedCount && (await DailyLog.exists({ date })) ? 'skipped' : 'applied',
    };
  }

  if ('caloriesComplete' in payload || 'confirmedCalories' in payload) {
    const confirmation = confirmationSchema.safeParse(payload, apiValidation);
    if (!confirmation.success) {
      return { id, status: 'conflict', error: 'Invalid calorie confirmation' };
    }
    const { caloriesComplete, confirmedCalories, calorieRevision } = confirmation.data;
    // Confirm only the saved intake without advancing the metrics clock.
    const saved = await withDailyWrite(async (session) =>
      DailyLog.updateOne(
        {
          date,
          calories: confirmedCalories,
          calorieRevision: calorieRevision ?? null,
          $and: [
            notNewer,
            {
              $or: [
                { confirmationAt: { $exists: false } },
                { confirmationAt: { $lt: opDate } },
                { confirmationAt: opDate, caloriesComplete },
              ],
            },
          ],
        },
        { $set: { caloriesComplete, confirmedCalories, confirmationAt: opDate } },
        { session, timestamps: false, runValidators: true },
      ),
    );
    return saved.matchedCount
      ? { id, status: 'applied' }
      : { id, status: 'conflict', error: 'Daily log changed. Review calorie intake.' };
  }

  const validPayload = syncDailyPayloadSchema.safeParse(payload, apiValidation);
  if (!validPayload.success) {
    return {
      id,
      status: 'conflict',
      error: validPayload.error.issues[0]?.message ?? 'Invalid daily payload',
    };
  }
  const fields = validPayload.data;
  const calorieRevision =
    'calories' in fields ? (fields.calorieRevision ?? randomUUID()) : undefined;
  let existing = await DailyLog.findOne({ date });
  if (!existing) {
    const newDaily = new DailyLog({
      date,
      weightKg: fields.weightKg,
      steps: fields.steps,
      sleepHours: fields.sleepHours,
      ...('weightKg' in fields ? { weightRevision: randomUUID() } : {}),
      calorieRevision,
      calories: fields.calories,
      proteinG: fields.proteinG,
      note: fields.note,
      updatedAt: opDate,
    });
    const inserted = await withDailyWrite((session) =>
      insertIfAbsent(DailyLog, { date }, newDaily, session),
    ).catch((error) => {
      // A transaction must abort before resolving a competing first insert.
      if (duplicateKey(error, 'date')) return false;
      throw error;
    });
    if (inserted) return { id, status: 'applied' };
    existing = await DailyLog.findOne({ date });
    if (!existing) throw new IdentityError('Daily log identity changed');
  }
  if (existing.updatedAt && existing.updatedAt > opDate) return { id, status: 'skipped' };

  if ('weightKg' in fields) existing.weightRevision = randomUUID();
  if (calorieRevision) existing.calorieRevision = calorieRevision;
  existing.updatedAt = opDate;
  // Omission preserves the stored value; explicit null clears it.
  for (const field of ['weightKg', 'steps', 'sleepHours', 'calories', 'proteinG', 'note']) {
    if (!(field in fields)) continue;
    existing.set(field, fields[field]);
    existing.markModified(field);
  }
  existing.markModified('updatedAt');
  const current = existing;
  const saved = await withDailyWrite(async (session) =>
    DailyLog.updateOne(
      { _id: current._id, ...notNewer },
      {
        ...current.$getChanges(),
        ...('calories' in fields
          ? { $unset: { caloriesComplete: 1, confirmedCalories: 1, confirmationAt: 1 } }
          : {}),
      },
      { session, timestamps: false, runValidators: true },
    ),
  );
  return { id, status: saved.matchedCount ? 'applied' : 'skipped' };
}
