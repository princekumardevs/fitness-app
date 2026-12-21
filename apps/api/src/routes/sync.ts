import { prescriptionSchema } from './plan.js';
import {
  checkSessionEdit,
  checkSetEdit,
  insertWorkoutSet,
  replaceExercise,
} from '../services/replacements.js';
import { withDailyWrite } from '../services/nutritionTransaction.js';
import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import {
  checkIdentity,
  duplicateKey,
  IdentityError,
  insertIfAbsent,
  insertSession,
  resolveSession,
  resolveSet,
} from '../services/recordIdentity.js';
import { z } from 'zod';
import { apiValidation, compatibleSkipOptions, integer, skipOptionsError } from '../validation.js';
import {
  isFutureDateIST,
  type SessionStatus,
  type SkipReason,
  type SetStatus,
  type ISessionExerciseEntry,
} from '@fitness-app/shared';
import { requireAuth } from '../middleware/auth.js';
import { Session } from '../models/Session.js';
import { SetLog } from '../models/SetLog.js';
import { DailyLog } from '../models/DailyLog.js';

export const syncRouter = Router();

const MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;

const syncSessionPayloadSchema = z
  .looseObject({
    prescription: prescriptionSchema,
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date format')
      .optional(),
    fatigue: z.number().min(1).max(5).optional().nullable(),
    severity: integer.min(1).max(5).optional().nullable(),
  })
  .refine(compatibleSkipOptions, skipOptionsError);

const syncSetPayloadSchema = z.looseObject({
  seconds: integer.min(1).max(3600).optional().nullable(),
  assistance: z.string().max(80).optional(),
  load: z.number().min(0).max(200).optional().nullable(),
  reps: integer.min(1).max(100).optional().nullable(),
  rir: z.number().min(0).max(5).optional().nullable(),
  setIndex: integer.min(1).optional(),
  severity: integer.min(1).max(5).optional().nullable(),
});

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

const syncOperationSchema = z.object({
  id: z.string(),
  entity: z.enum(['session', 'set', 'daily', 'replacement']),
  action: z.enum(['upsert', 'delete']),
  clientId: z.string(),
  updatedAt: z.string(),
  payload: z.record(z.string(), z.unknown()),
});

const syncBatchSchema = z.object({
  operations: z.array(syncOperationSchema),
});

export interface SyncResult {
  id: string;
  status: 'applied' | 'skipped' | 'conflict';
  error?: string;
}

// A session's tombstone and the matching child cascade span two writes.
// Serialize competing lifecycle operations by the resolved MongoDB ID in
// this API process, including clients that address the same row by alias.
const lifecycleWrites = new Map<string, Promise<void>>();

function reserveLifecycle(id: string) {
  const previous = lifecycleWrites.get(id);
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  lifecycleWrites.set(id, current);
  return {
    previous,
    finish() {
      if (lifecycleWrites.get(id) === current) lifecycleWrites.delete(id);
      release();
    },
  };
}

syncRouter.post('/sync', requireAuth, async (req, res) => {
  const parseResult = syncBatchSchema.safeParse(req.body, apiValidation);
  if (!parseResult.success) {
    res.status(400).json({ error: z.flattenError(parseResult.error) });
    return;
  }

  const { operations } = parseResult.data;
  const results: SyncResult[] = [];
  const seen = new Set<string>();
  const ambiguous = new Set<string>();
  for (const { id } of operations) {
    if (seen.has(id)) ambiguous.add(id);
    seen.add(id);
  }

  for (const op of operations) {
    let lifecycle: ReturnType<typeof reserveLifecycle> | undefined;
    try {
      if (!op.id.trim() || ambiguous.has(op.id) || !op.clientId.trim()) {
        throw new IdentityError('Missing or ambiguous operation or record ID');
      }
      const opDate = new Date(op.updatedAt);
      if (Number.isNaN(opDate.getTime()) || opDate.getTime() > Date.now() + MAX_FUTURE_SKEW_MS) {
        results.push({
          id: op.id,
          status: 'conflict',
          error: 'Invalid or future updatedAt timestamp (> 5 minutes ahead)',
        });
        continue;
      }

      // Check the timestamp again in each write, including when two aliases
      // for the same document arrive in different requests.
      const notNewer = {
        $or: [{ updatedAt: { $exists: false } }, { updatedAt: { $lte: opDate } }],
      };
      const writable = {
        $and: [notNewer, { $or: [{ deletedAt: null }, { deletedAt: { $lt: opDate } }] }],
      };

      if (op.entity === 'replacement') {
        await replaceExercise(op);
        results.push({ id: op.id, status: 'applied' });
      } else if (op.entity === 'session') {
        if ('replacements' in op.payload) throw new IdentityError('Use a replacement operation');
        let existing = await resolveSession(op.clientId);
        checkIdentity(op.clientId, op.payload, existing);
        if (existing && (op.action === 'delete' || op.payload.deletedAt === null)) {
          const id = String(existing._id);
          lifecycle = reserveLifecycle(id);
          await lifecycle.previous;
          existing = await resolveSession(op.clientId);
          if (String(existing?._id) !== id) throw new IdentityError('Session identity changed');
          checkIdentity(op.clientId, op.payload, existing);
        }
        if (op.action === 'upsert') {
          const validPayload = syncSessionPayloadSchema.safeParse(op.payload, apiValidation);
          if (!validPayload.success) {
            results.push({
              id: op.id,
              status: 'conflict',
              error: validPayload.error.issues[0]?.message ?? 'Invalid session payload',
            });
            continue;
          }
          if (validPayload.data.date && isFutureDateIST(validPayload.data.date)) {
            results.push({
              id: op.id,
              status: 'conflict',
              error: 'Session date cannot be in the future',
            });
            continue;
          }

          if (!existing) {
            const newSession = new Session({
              date: op.payload['date'],
              planDayKey: op.payload['planDayKey'],
              prescription: validPayload.data.prescription,
              status: (op.payload['status'] as SessionStatus) || 'planned',
              startedAt: op.payload['startedAt']
                ? new Date(op.payload['startedAt'] as string)
                : undefined,
              finishedAt: op.payload['finishedAt']
                ? new Date(op.payload['finishedAt'] as string)
                : undefined,
              notes: op.payload['notes'] as string | undefined,
              fatigue: op.payload['fatigue'] as number | undefined,
              clientId: op.clientId,
              updatedAt: opDate,
              skipReason: op.payload['skipReason'] as SkipReason | undefined,
              skipNote: op.payload['skipNote'] as string | undefined,
              bodyArea: op.payload['bodyArea'] as string | undefined,
              severity: op.payload['severity'] as number | undefined,
              multiDayEnd: op.payload['multiDayEnd'] as string | undefined,
              shiftRestOfWeek: Boolean(op.payload['shiftRestOfWeek']),
              exercises: op.payload['exercises'] as ISessionExerciseEntry[] | undefined,
            });
            if (await insertSession(newSession)) {
              results.push({ id: op.id, status: 'applied' });
              continue;
            }
            existing = await resolveSession(op.clientId);
            if (!existing) throw new IdentityError('Session identity changed');
            checkIdentity(op.clientId, op.payload, existing);
          }
          checkSessionEdit(existing, op.payload);
          if (
            (existing.updatedAt && existing.updatedAt > opDate) ||
            (existing.deletedAt && existing.deletedAt >= opDate)
          ) {
            results.push({ id: op.id, status: 'skipped' });
            continue;
          }

          if (
            existing.finishedAt &&
            existing.status === 'completed' &&
            op.payload.status === 'completed' &&
            op.payload.finishedAt
          ) {
            results.push({
              id: op.id,
              status:
                existing.finishedAt.toISOString() === op.payload.finishedAt
                  ? 'applied'
                  : 'conflict',
            });
            continue;
          }
          const restoring = op.payload.deletedAt === null && existing.deletedAt;
          if (restoring && restoring.getTime() < Date.now() - 30 * 86400000) {
            throw new IdentityError('Session retention period has expired');
          }
          if ('date' in op.payload && typeof op.payload['date'] === 'string') {
            existing.date = op.payload['date'];
          }
          if ('planDayKey' in op.payload && typeof op.payload['planDayKey'] === 'string') {
            existing.planDayKey = op.payload['planDayKey'];
          }
          if ('startedAt' in op.payload) {
            existing.startedAt = op.payload['startedAt']
              ? new Date(op.payload['startedAt'] as string)
              : undefined;
          }
          if ('finishedAt' in op.payload) {
            existing.finishedAt = op.payload['finishedAt']
              ? new Date(op.payload['finishedAt'] as string)
              : undefined;
          }
          if ('notes' in op.payload) {
            existing.notes =
              typeof op.payload['notes'] === 'string' ? op.payload['notes'] : undefined;
          }
          if ('fatigue' in op.payload) {
            existing.fatigue =
              typeof op.payload['fatigue'] === 'number' ? op.payload['fatigue'] : undefined;
          }
          if ('status' in op.payload && typeof op.payload['status'] === 'string') {
            existing.status = op.payload['status'] as SessionStatus;
          }
          if ('skipReason' in op.payload) {
            existing.skipReason = op.payload['skipReason'] as SkipReason | undefined;
          }
          if ('skipNote' in op.payload) {
            existing.skipNote =
              typeof op.payload['skipNote'] === 'string' ? op.payload['skipNote'] : undefined;
          }
          if ('bodyArea' in op.payload) {
            existing.bodyArea =
              typeof op.payload['bodyArea'] === 'string' ? op.payload['bodyArea'] : undefined;
          }
          if ('severity' in op.payload) {
            existing.severity =
              typeof op.payload['severity'] === 'number' ? op.payload['severity'] : undefined;
          }
          if ('multiDayEnd' in op.payload) {
            existing.multiDayEnd =
              typeof op.payload['multiDayEnd'] === 'string' ? op.payload['multiDayEnd'] : undefined;
          }
          if ('shiftRestOfWeek' in op.payload) {
            existing.shiftRestOfWeek = Boolean(op.payload['shiftRestOfWeek']);
          }
          if ('exercises' in op.payload && Array.isArray(op.payload['exercises'])) {
            existing.exercises = op.payload['exercises'] as ISessionExerciseEntry[];
          }
          if ('deletedAt' in op.payload) {
            if (op.payload['deletedAt'] == null) {
              existing.deletedAt = undefined;
            } else {
              existing.deletedAt = new Date(op.payload['deletedAt'] as string);
            }
          }

          // History edits previously went through PATCH, which marks them edited.
          if (
            ['date', 'planDayKey', 'notes', 'fatigue'].some((key) => key in op.payload) &&
            op.payload.clientId === undefined
          )
            existing.editedAt = opDate;
          existing.updatedAt = opDate;
          // Mongoose omits values equal to the initial read. An older
          // request can still commit between that read and our guarded write.
          for (const field of ['date', 'planDayKey', 'notes', 'fatigue']) {
            if (field in op.payload) existing.markModified(field);
          }
          existing.markModified('updatedAt');
          const saved = await Session.updateOne(
            {
              _id: existing._id,
              'replacements.revision': existing.replacements?.revision ?? null,
              ...writable,
            },
            existing.$getChanges(),
            { timestamps: false, runValidators: true },
          );
          if (!saved.matchedCount && existing.prescription?.program === 'hybrid') {
            const latest = await Session.findById(existing._id).select('replacements').lean();
            if (latest?.replacements?.revision !== existing.replacements?.revision)
              throw new IdentityError('Exercise choice changed. Review this session.');
          }
          if (saved.matchedCount && restoring) {
            await SetLog.updateMany(
              { sessionId: existing._id, deletedAt: restoring, ...notNewer },
              { $unset: { deletedAt: '' }, $set: { updatedAt: opDate } },
            );
          }
          results.push({ id: op.id, status: saved.matchedCount ? 'applied' : 'skipped' });
        } else if (op.action === 'delete') {
          if (existing) {
            if (existing.updatedAt && existing.updatedAt > opDate) {
              results.push({ id: op.id, status: 'skipped' });
              continue;
            }
            const removed = await Session.updateOne(
              { _id: existing._id, ...notNewer },
              { $set: { deletedAt: opDate, updatedAt: opDate } },
              { timestamps: false },
            );
            if (!removed.matchedCount) {
              results.push({ id: op.id, status: 'skipped' });
              continue;
            }
            await SetLog.updateMany(
              {
                sessionId: existing._id,
                deletedAt: { $in: [null, existing.deletedAt ?? null] },
                ...notNewer,
              },
              { $set: { deletedAt: opDate, updatedAt: opDate } },
            );
          }
          results.push({ id: op.id, status: 'applied' });
        }
      } else if (op.entity === 'set') {
        let existing = await resolveSet(op.clientId);
        checkIdentity(op.clientId, op.payload, existing);
        const rawParent = op.payload.sessionId;
        if (rawParent !== undefined && typeof rawParent !== 'string')
          throw new IdentityError('Invalid parent ID');
        const parent =
          typeof rawParent === 'string'
            ? await resolveSession(rawParent)
            : existing && (await Session.findById(existing.sessionId));
        if (
          rawParent !== undefined &&
          (!parent || (existing && !parent._id.equals(existing.sessionId)))
        ) {
          throw new IdentityError('Set identity or parent mismatch');
        }
        if (op.action === 'upsert') {
          const validPayload = syncSetPayloadSchema.safeParse(op.payload, apiValidation);
          if (!validPayload.success) {
            results.push({
              id: op.id,
              status: 'conflict',
              error: validPayload.error.issues[0]?.message ?? 'Invalid set payload',
            });
            continue;
          }
          if (
            existing &&
            ((existing.updatedAt && existing.updatedAt > opDate) ||
              (existing.deletedAt && existing.deletedAt >= opDate))
          ) {
            results.push({ id: op.id, status: 'skipped' });
            continue;
          }
          if (!parent || parent.deletedAt)
            throw new IdentityError('Could not resolve active parent session for set');
          const resolvedSessionId = parent._id;
          if (!existing) {
            const newSet = new SetLog({
              sessionId: resolvedSessionId,
              exercise: op.payload['exercise'],
              setIndex: op.payload['setIndex'],
              load: validPayload.data.load ?? undefined,
              loadUnit: op.payload['loadUnit'] || 'perHand',
              reps: validPayload.data.reps ?? undefined,
              seconds: validPayload.data.seconds ?? undefined,
              assistance: validPayload.data.assistance,
              rir: validPayload.data.rir ?? undefined,
              isWarmup: Boolean(op.payload['isWarmup']),
              clientId: op.clientId,
              updatedAt: opDate,
              status: (op.payload['status'] as SetStatus) || 'done',
              skipReason: op.payload['skipReason'] as SkipReason | undefined,
              skipNote: op.payload['skipNote'] as string | undefined,
              bodyArea: op.payload['bodyArea'] as string | undefined,
              severity: op.payload['severity'] as number | undefined,
            });
            // Match REST append semantics on first insert only. Replays and
            // edits must never reset a user's explicit ordering.
            const last = await SetLog.findOne({
              sessionId: resolvedSessionId,
              exercise: newSet.exercise,
              deletedAt: { $exists: false },
            })
              .sort({ order: -1 })
              .select('order')
              .lean();
            newSet.order = (last?.order ?? -1) + 1;
            if (await insertWorkoutSet(parent, newSet, op.payload.mapping)) {
              results.push({ id: op.id, status: 'applied' });
              continue;
            }
            existing = await resolveSet(op.clientId);
            if (!existing || !existing.sessionId.equals(resolvedSessionId))
              throw new IdentityError('Set identity or parent mismatch');
            checkIdentity(op.clientId, op.payload, existing);
          }
          if (
            (existing.updatedAt && existing.updatedAt > opDate) ||
            (existing.deletedAt && existing.deletedAt >= opDate)
          ) {
            results.push({ id: op.id, status: 'skipped' });
            continue;
          }

          checkSetEdit(parent, existing.exercise, op.payload.exercise, op.payload.mapping);
          if ('exercise' in op.payload) existing.exercise = op.payload['exercise'] as string;
          if ('setIndex' in op.payload) existing.setIndex = op.payload['setIndex'] as number;
          if ('load' in op.payload) existing.load = validPayload.data.load ?? undefined;
          if ('loadUnit' in op.payload)
            existing.loadUnit = (op.payload['loadUnit'] as 'perHand' | 'total') || 'perHand';
          if ('seconds' in op.payload) existing.seconds = validPayload.data.seconds ?? undefined;
          if ('assistance' in op.payload) existing.assistance = validPayload.data.assistance;
          if ('reps' in op.payload) existing.reps = validPayload.data.reps ?? undefined;
          if ('rir' in op.payload) existing.rir = validPayload.data.rir ?? undefined;
          if ('isWarmup' in op.payload) existing.isWarmup = Boolean(op.payload['isWarmup']);
          if ('status' in op.payload && typeof op.payload['status'] === 'string') {
            existing.status = op.payload['status'] as SetStatus;
          }
          if ('skipReason' in op.payload) {
            existing.skipReason = op.payload['skipReason'] as SkipReason | undefined;
          }
          if ('skipNote' in op.payload) {
            existing.skipNote =
              typeof op.payload['skipNote'] === 'string' ? op.payload['skipNote'] : undefined;
          }
          if ('bodyArea' in op.payload) {
            existing.bodyArea =
              typeof op.payload['bodyArea'] === 'string' ? op.payload['bodyArea'] : undefined;
          }
          if ('severity' in op.payload) {
            existing.severity =
              typeof op.payload['severity'] === 'number' ? op.payload['severity'] : undefined;
          }

          existing.updatedAt = opDate;
          for (const field of [
            'exercise',
            'setIndex',
            'load',
            'loadUnit',
            'seconds',
            'assistance',
            'reps',
            'rir',
            'isWarmup',
          ]) {
            if (field in op.payload) existing.markModified(field);
          }
          existing.markModified('updatedAt');
          const saved = await SetLog.updateOne(
            { _id: existing._id, sessionId: resolvedSessionId, ...writable },
            existing.$getChanges(),
            { runValidators: true },
          );
          results.push({ id: op.id, status: saved.matchedCount ? 'applied' : 'skipped' });
        } else if (op.action === 'delete') {
          if (existing) {
            if (existing.updatedAt && existing.updatedAt > opDate) {
              results.push({ id: op.id, status: 'skipped' });
              continue;
            }
            const removed = await SetLog.updateOne(
              { _id: existing._id, sessionId: existing.sessionId, ...notNewer },
              { $set: { deletedAt: opDate, updatedAt: opDate } },
            );
            if (!removed.matchedCount) {
              results.push({ id: op.id, status: 'skipped' });
              continue;
            }
          }
          results.push({ id: op.id, status: 'applied' });
        }
      } else if (op.entity === 'daily') {
        const key = op.clientId.replace(/^daily-/, '');
        const date = op.payload.date ?? key;
        if (
          typeof date !== 'string' ||
          ((op.clientId.startsWith('daily-') || /^\d{4}-\d{2}-\d{2}$/.test(key)) && key !== date) ||
          !z.iso.date().safeParse(date).success ||
          isFutureDateIST(date)
        ) {
          results.push({
            id: op.id,
            status: 'conflict',
            error: 'Missing, invalid, or future date for daily log',
          });
          continue;
        }

        if (op.action === 'upsert') {
          if ('caloriesComplete' in op.payload || 'confirmedCalories' in op.payload) {
            const confirmation = confirmationSchema.safeParse(op.payload, apiValidation);
            if (!confirmation.success) {
              results.push({
                id: op.id,
                status: 'conflict',
                error: 'Invalid calorie confirmation',
              });
              continue;
            }
            const { caloriesComplete, confirmedCalories } = confirmation.data;
            // Never create a log, replay metrics or confirm a different intake.
            const saved = await withDailyWrite(async (session) =>
              DailyLog.updateOne(
                // A confirmation must not advance the metrics clock and suppress a concurrent edit.
                {
                  date,
                  calories: confirmedCalories,
                  calorieRevision: confirmation.data.calorieRevision ?? null,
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
            results.push(
              saved.matchedCount
                ? { id: op.id, status: 'applied' }
                : {
                    id: op.id,
                    status: 'conflict',
                    error: 'Daily log changed. Review calorie intake.',
                  },
            );
            continue;
          }
          const validPayload = syncDailyPayloadSchema.safeParse(op.payload, apiValidation);
          if (!validPayload.success) {
            results.push({
              id: op.id,
              status: 'conflict',
              error: validPayload.error.issues[0]?.message ?? 'Invalid daily payload',
            });
            continue;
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
            if (
              await withDailyWrite((session) =>
                insertIfAbsent(DailyLog, { date }, newDaily, session),
              ).catch((error) => {
                // A transaction must abort before resolving a competing first insert.
                if (duplicateKey(error, 'date')) return false;
                throw error;
              })
            ) {
              results.push({ id: op.id, status: 'applied' });
              continue;
            }
            existing = await DailyLog.findOne({ date });
            if (!existing) throw new IdentityError('Daily log identity changed');
          }
          if (existing.updatedAt && existing.updatedAt > opDate) {
            results.push({ id: op.id, status: 'skipped' });
            continue;
          }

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
          results.push({ id: op.id, status: saved.matchedCount ? 'applied' : 'skipped' });
        } else if (op.action === 'delete') {
          const removed = await withDailyWrite(async (session) =>
            DailyLog.deleteOne({ date, ...notNewer }, { session }),
          );
          results.push({
            id: op.id,
            status:
              !removed.deletedCount && (await DailyLog.exists({ date })) ? 'skipped' : 'applied',
          });
        }
      }
    } catch (err) {
      results.push({
        id: op.id,
        status: 'conflict',
        error:
          op.entity === 'daily'
            ? 'Daily write failed'
            : op.entity === 'replacement' && !(err instanceof IdentityError)
              ? 'Could not save exercise choice'
              : (err as Error).message,
      });
    } finally {
      lifecycle?.finish();
    }
  }

  res.status(200).json({ results });
});
