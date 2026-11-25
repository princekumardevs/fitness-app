import { Router } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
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
  .object({
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date format')
      .optional(),
    fatigue: z.number().min(1).max(5).optional().nullable(),
    severity: z.number().int().min(1).max(5).optional().nullable(),
  })
  .passthrough();

const syncSetPayloadSchema = z
  .object({
    load: z.number().min(0).max(200).optional().nullable(),
    reps: z.number().int().min(1).max(100).optional().nullable(),
    rir: z.number().min(0).max(5).optional().nullable(),
    setIndex: z.number().int().min(1).optional(),
    severity: z.number().int().min(1).max(5).optional().nullable(),
  })
  .passthrough();

const syncDailyPayloadSchema = z
  .object({
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date format')
      .optional(),
    weightKg: z.number().min(30).max(300).optional().nullable(),
    steps: z.number().int().min(0).max(100000).optional().nullable(),
    sleepHours: z.number().min(0).max(24).optional().nullable(),
    calories: z.number().min(0).max(20000).optional().nullable(),
    proteinG: z.number().min(0).max(1000).optional().nullable(),
  })
  .passthrough();

const syncOperationSchema = z.object({
  id: z.string(),
  entity: z.enum(['session', 'set', 'daily']),
  action: z.enum(['upsert', 'delete']),
  clientId: z.string(),
  updatedAt: z.string(),
  payload: z.record(z.unknown()),
});

const syncBatchSchema = z.object({
  operations: z.array(syncOperationSchema),
});

export interface SyncResult {
  id: string;
  status: 'applied' | 'skipped' | 'conflict';
  error?: string;
}

syncRouter.post('/sync', requireAuth, async (req, res) => {
  const parseResult = syncBatchSchema.safeParse(req.body);
  if (!parseResult.success) {
    res.status(400).json({ error: parseResult.error.flatten() });
    return;
  }

  const { operations } = parseResult.data;
  const results: SyncResult[] = [];
  const sessionClientIdMap = new Map<string, Types.ObjectId>();

  for (const op of operations) {
    try {
      const opDate = new Date(op.updatedAt);
      if (Number.isNaN(opDate.getTime()) || opDate.getTime() > Date.now() + MAX_FUTURE_SKEW_MS) {
        results.push({
          id: op.id,
          status: 'conflict',
          error: 'Invalid or future updatedAt timestamp (> 5 minutes ahead)',
        });
        continue;
      }

      if (op.entity === 'session') {
        if (op.action === 'upsert') {
          const validPayload = syncSessionPayloadSchema.safeParse(op.payload);
          if (!validPayload.success) {
            results.push({
              id: op.id,
              status: 'conflict',
              error: validPayload.error.errors[0]?.message ?? 'Invalid session payload',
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

          const existing = await Session.findOne({ clientId: op.clientId });
          if (existing) {
            sessionClientIdMap.set(op.clientId, existing._id as Types.ObjectId);
            if (
              (existing.updatedAt && existing.updatedAt > opDate) ||
              (existing.deletedAt && existing.deletedAt >= opDate)
            ) {
              results.push({ id: op.id, status: 'skipped' });
              continue;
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
                typeof op.payload['multiDayEnd'] === 'string'
                  ? op.payload['multiDayEnd']
                  : undefined;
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

            existing.updatedAt = opDate;
            await existing.save({ timestamps: false });
            results.push({ id: op.id, status: 'applied' });
          } else {
            const newSession = new Session({
              date: op.payload['date'],
              planDayKey: op.payload['planDayKey'],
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
            await newSession.save({ timestamps: false });
            sessionClientIdMap.set(op.clientId, newSession._id as Types.ObjectId);
            results.push({ id: op.id, status: 'applied' });
          }
        } else if (op.action === 'delete') {
          const existing = await Session.findOne({ clientId: op.clientId });
          if (existing) {
            if (existing.updatedAt && existing.updatedAt > opDate) {
              results.push({ id: op.id, status: 'skipped' });
              continue;
            }
            await Session.updateOne(
              { _id: existing._id },
              { $set: { deletedAt: opDate, updatedAt: opDate } },
            );
            await SetLog.updateMany(
              { sessionId: existing._id },
              { $set: { deletedAt: opDate, updatedAt: opDate } },
            );
          }
          results.push({ id: op.id, status: 'applied' });
        }
      } else if (op.entity === 'set') {
        if (op.action === 'upsert') {
          const validPayload = syncSetPayloadSchema.safeParse(op.payload);
          if (!validPayload.success) {
            results.push({
              id: op.id,
              status: 'conflict',
              error: validPayload.error.errors[0]?.message ?? 'Invalid set payload',
            });
            continue;
          }
          let resolvedSessionId: Types.ObjectId | undefined;
          const rawSessionId = op.payload['sessionId'] as string | undefined;

          if (rawSessionId) {
            if (sessionClientIdMap.has(rawSessionId)) {
              resolvedSessionId = sessionClientIdMap.get(rawSessionId);
            } else if (Types.ObjectId.isValid(rawSessionId)) {
              resolvedSessionId = new Types.ObjectId(rawSessionId);
            } else {
              const matchedSession = await Session.findOne({ clientId: rawSessionId });
              if (matchedSession) {
                resolvedSessionId = matchedSession._id as Types.ObjectId;
                sessionClientIdMap.set(rawSessionId, resolvedSessionId);
              }
            }
          }

          if (!resolvedSessionId) {
            results.push({
              id: op.id,
              status: 'conflict',
              error: 'Could not resolve parent session for set',
            });
            continue;
          }

          const existing = await SetLog.findOne({ clientId: op.clientId });
          if (existing) {
            if (
              (existing.updatedAt && existing.updatedAt > opDate) ||
              (existing.deletedAt && existing.deletedAt >= opDate)
            ) {
              results.push({ id: op.id, status: 'skipped' });
              continue;
            }

            existing.sessionId = resolvedSessionId;
            if ('exercise' in op.payload) existing.exercise = op.payload['exercise'] as string;
            if ('setIndex' in op.payload) existing.setIndex = op.payload['setIndex'] as number;
            if ('load' in op.payload) existing.load = op.payload['load'] as number | undefined;
            if ('loadUnit' in op.payload)
              existing.loadUnit = (op.payload['loadUnit'] as 'perHand' | 'total') || 'perHand';
            if ('reps' in op.payload) existing.reps = op.payload['reps'] as number | undefined;
            if ('rir' in op.payload) existing.rir = op.payload['rir'] as number | undefined;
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
            await existing.save({ timestamps: false });
            results.push({ id: op.id, status: 'applied' });
          } else {
            const newSet = new SetLog({
              sessionId: resolvedSessionId,
              exercise: op.payload['exercise'],
              setIndex: op.payload['setIndex'],
              load: op.payload['load'],
              loadUnit: op.payload['loadUnit'] || 'perHand',
              reps: op.payload['reps'],
              rir: op.payload['rir'],
              isWarmup: Boolean(op.payload['isWarmup']),
              clientId: op.clientId,
              updatedAt: opDate,
              status: (op.payload['status'] as SetStatus) || 'done',
              skipReason: op.payload['skipReason'] as SkipReason | undefined,
              skipNote: op.payload['skipNote'] as string | undefined,
              bodyArea: op.payload['bodyArea'] as string | undefined,
              severity: op.payload['severity'] as number | undefined,
            });
            await newSet.save({ timestamps: false });
            results.push({ id: op.id, status: 'applied' });
          }
        } else if (op.action === 'delete') {
          const existing = await SetLog.findOne({ clientId: op.clientId });
          if (existing) {
            if (existing.updatedAt && existing.updatedAt > opDate) {
              results.push({ id: op.id, status: 'skipped' });
              continue;
            }
            await SetLog.updateOne(
              { _id: existing._id },
              { $set: { deletedAt: opDate, updatedAt: opDate } },
            );
          }
          results.push({ id: op.id, status: 'applied' });
        }
      } else if (op.entity === 'daily') {
        const date = (op.payload['date'] as string) || op.clientId.replace(/^daily-/, '');
        if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || isFutureDateIST(date)) {
          results.push({
            id: op.id,
            status: 'conflict',
            error: 'Missing, invalid, or future date for daily log',
          });
          continue;
        }

        if (op.action === 'upsert') {
          const validPayload = syncDailyPayloadSchema.safeParse(op.payload);
          if (!validPayload.success) {
            results.push({
              id: op.id,
              status: 'conflict',
              error: validPayload.error.errors[0]?.message ?? 'Invalid daily payload',
            });
            continue;
          }
          const existing = await DailyLog.findOne({ date });
          if (existing) {
            if (existing.updatedAt && existing.updatedAt > opDate) {
              results.push({ id: op.id, status: 'skipped' });
              continue;
            }

            if ('weightKg' in op.payload)
              existing.weightKg = op.payload['weightKg'] as number | undefined;
            if ('steps' in op.payload) existing.steps = op.payload['steps'] as number | undefined;
            if ('sleepHours' in op.payload)
              existing.sleepHours = op.payload['sleepHours'] as number | undefined;
            if ('calories' in op.payload)
              existing.calories = op.payload['calories'] as number | undefined;
            if ('proteinG' in op.payload)
              existing.proteinG = op.payload['proteinG'] as number | undefined;
            if ('note' in op.payload) existing.note = op.payload['note'] as string | undefined;

            existing.updatedAt = opDate;
            await existing.save({ timestamps: false });
            results.push({ id: op.id, status: 'applied' });
          } else {
            const newDaily = new DailyLog({
              date,
              weightKg: op.payload['weightKg'] as number | undefined,
              steps: op.payload['steps'] as number | undefined,
              sleepHours: op.payload['sleepHours'] as number | undefined,
              calories: op.payload['calories'] as number | undefined,
              proteinG: op.payload['proteinG'] as number | undefined,
              note: op.payload['note'] as string | undefined,
              updatedAt: opDate,
            });
            await newDaily.save({ timestamps: false });
            results.push({ id: op.id, status: 'applied' });
          }
        } else if (op.action === 'delete') {
          await DailyLog.deleteOne({ date });
          results.push({ id: op.id, status: 'applied' });
        }
      }
    } catch (err) {
      results.push({ id: op.id, status: 'conflict', error: (err as Error).message });
    }
  }

  res.status(200).json({ results });
});
