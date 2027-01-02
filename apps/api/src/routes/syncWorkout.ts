import { prescriptionSchema, validGymDay } from './plan.js';
import { checkSessionEdit, checkSetEdit, insertWorkoutSet } from '../services/replacements.js';
import type { SyncOperation, SyncResult, WorkoutGuards } from './sync.js';
import {
  checkIdentity,
  IdentityError,
  insertSession,
  resolveSession,
  resolveSet,
} from '../services/recordIdentity.js';
import { z } from 'zod';
import { apiValidation, compatibleSkipOptions, integer, skipOptionsError } from '../validation.js';
import {
  isFutureDateIST,
  gymUnit,
  type SessionStatus,
  type SkipReason,
  type SetStatus,
  type ISessionExerciseEntry,
} from '@fitness-app/shared';
import { Session, type ISession } from '../models/Session.js';
import { SetLog, type ISetLog } from '../models/SetLog.js';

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

function isStaleEdit(record: ISession | ISetLog, opDate: Date) {
  return (
    (record.updatedAt && record.updatedAt > opDate) ||
    (record.deletedAt && record.deletedAt >= opDate)
  );
}

function applySkipFields(record: ISession | ISetLog, payload: SyncOperation['payload']) {
  if ('skipReason' in payload) record.skipReason = payload.skipReason as SkipReason | undefined;
  if ('skipNote' in payload)
    record.skipNote = typeof payload.skipNote === 'string' ? payload.skipNote : undefined;
  if ('bodyArea' in payload)
    record.bodyArea = typeof payload.bodyArea === 'string' ? payload.bodyArea : undefined;
  if ('severity' in payload)
    record.severity = typeof payload.severity === 'number' ? payload.severity : undefined;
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

export async function syncSession(
  op: SyncOperation,
  { opDate, notNewer, writable }: WorkoutGuards,
): Promise<SyncResult> {
  let lifecycle: ReturnType<typeof reserveLifecycle> | undefined;
  try {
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
    if (op.action === 'delete') {
      if (!existing) return { id: op.id, status: 'applied' };
      if (existing.updatedAt && existing.updatedAt > opDate)
        return { id: op.id, status: 'skipped' };
      const removed = await Session.updateOne(
        { _id: existing._id, ...notNewer },
        { $set: { deletedAt: opDate, updatedAt: opDate } },
        { timestamps: false },
      );
      if (!removed.matchedCount) return { id: op.id, status: 'skipped' };
      await SetLog.updateMany(
        {
          sessionId: existing._id,
          deletedAt: { $in: [null, existing.deletedAt ?? null] },
          ...notNewer,
        },
        { $set: { deletedAt: opDate, updatedAt: opDate } },
      );
      return { id: op.id, status: 'applied' };
    }

    const validPayload = syncSessionPayloadSchema.safeParse(op.payload, apiValidation);
    if (!validPayload.success) {
      return {
        id: op.id,
        status: 'conflict',
        error: validPayload.error.issues[0]?.message ?? 'Invalid session payload',
      };
    }
    if (validPayload.data.date && isFutureDateIST(validPayload.data.date)) {
      return {
        id: op.id,
        status: 'conflict',
        error: 'Session date cannot be in the future',
      };
    }

    // Match the REST guards for both a queued start and a later History edit.
    const prescription = existing ? existing.prescription : validPayload.data.prescription;
    if (prescription?.program === 'gym') {
      if (op.payload.shiftRestOfWeek) throw new IdentityError('Gym days stay fixed');
      if (
        validPayload.data.date !== undefined &&
        !z.iso.date().safeParse(validPayload.data.date).success
      )
        throw new IdentityError('Invalid session date');
    }
    if (!existing) {
      if (
        !validGymDay(validPayload.data.prescription, validPayload.data.date, op.payload.planDayKey)
      )
        throw new IdentityError('Invalid Gym prescription');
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
      if (await insertSession(newSession)) return { id: op.id, status: 'applied' };
      existing = await resolveSession(op.clientId);
      if (!existing) throw new IdentityError('Session identity changed');
      checkIdentity(op.clientId, op.payload, existing);
    }
    checkSessionEdit(existing, op.payload);
    if (isStaleEdit(existing, opDate)) return { id: op.id, status: 'skipped' };

    if (
      existing.finishedAt &&
      existing.status === 'completed' &&
      op.payload.status === 'completed' &&
      op.payload.finishedAt
    ) {
      return {
        id: op.id,
        status:
          existing.finishedAt.toISOString() === op.payload.finishedAt ? 'applied' : 'conflict',
      };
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
      existing.notes = typeof op.payload['notes'] === 'string' ? op.payload['notes'] : undefined;
    }
    if ('fatigue' in op.payload) {
      existing.fatigue =
        typeof op.payload['fatigue'] === 'number' ? op.payload['fatigue'] : undefined;
    }
    if ('status' in op.payload && typeof op.payload['status'] === 'string') {
      existing.status = op.payload['status'] as SessionStatus;
    }
    applySkipFields(existing, op.payload);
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
    if (
      !saved.matchedCount &&
      (existing.prescription?.program === 'hybrid' || existing.prescription?.program === 'gym')
    ) {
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
    return { id: op.id, status: saved.matchedCount ? 'applied' : 'skipped' };
  } finally {
    lifecycle?.finish();
  }
}

export async function syncSet(
  op: SyncOperation,
  { opDate, notNewer, writable }: WorkoutGuards,
): Promise<SyncResult> {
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
  if (op.action === 'delete') {
    if (!existing) return { id: op.id, status: 'applied' };
    if (existing.updatedAt && existing.updatedAt > opDate) return { id: op.id, status: 'skipped' };
    const removed = await SetLog.updateOne(
      { _id: existing._id, sessionId: existing.sessionId, ...notNewer },
      { $set: { deletedAt: opDate, updatedAt: opDate } },
    );
    return { id: op.id, status: removed.matchedCount ? 'applied' : 'skipped' };
  }

  const validPayload = syncSetPayloadSchema.safeParse(op.payload, apiValidation);
  if (!validPayload.success) {
    return {
      id: op.id,
      status: 'conflict',
      error: validPayload.error.issues[0]?.message ?? 'Invalid set payload',
    };
  }
  if (existing && isStaleEdit(existing, opDate)) return { id: op.id, status: 'skipped' };
  if (!parent || parent.deletedAt)
    throw new IdentityError('Could not resolve active parent session for set');
  const resolvedSessionId = parent._id;
  if (!existing) {
    const newSet = new SetLog({
      sessionId: resolvedSessionId,
      exercise: op.payload['exercise'],
      setIndex: op.payload['setIndex'],
      load: validPayload.data.load ?? undefined,
      loadUnit:
        op.payload['loadUnit'] ||
        (parent.prescription?.program === 'gym' ? gymUnit(String(op.payload.exercise)) : 'perHand'),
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
      return { id: op.id, status: 'applied' };
    }
    existing = await resolveSet(op.clientId);
    if (!existing || !existing.sessionId.equals(resolvedSessionId))
      throw new IdentityError('Set identity or parent mismatch');
    checkIdentity(op.clientId, op.payload, existing);
    if (isStaleEdit(existing, opDate)) return { id: op.id, status: 'skipped' };
  }

  checkSetEdit(
    parent,
    existing.exercise,
    op.payload.exercise,
    op.payload.mapping,
    op.payload.loadUnit,
  );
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
  applySkipFields(existing, op.payload);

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
  return { id: op.id, status: saved.matchedCount ? 'applied' : 'skipped' };
}
