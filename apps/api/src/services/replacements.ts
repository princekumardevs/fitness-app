import { z } from 'zod';
import { Types, type HydratedDocument } from 'mongoose';
import {
  changeReplacement,
  alternativesFor,
  gymUnit,
  mappingKey,
  performedPlan,
} from '@fitness-app/shared';
import { mongoose } from '../db.js';
import { Session, type ISession } from '../models/Session.js';
import { SetLog, type ISetLog } from '../models/SetLog.js';
import { IdentityError, insertIfAbsent, resolveSession } from './recordIdentity.js';
import {
  supportsDecisions as supportsTransactions,
  transactionOptions,
} from './nutritionTransaction.js';

const request = z.strictObject({
  original: z.string().min(1),
  index: z.number().int().min(0).max(99),
  target: z.string().min(1),
  mapping: z.string().optional(),
});
const conflict = 'Exercise choice changed or already logged. Review this session.';

export function alternatives(session: ISession) {
  const day = session.prescription;
  return day?.items.flatMap((_, i) => alternativesFor(day, i).map((item) => item.exercise)) ?? [];
}

export async function replacementAccess(session: ISession & { _id: Types.ObjectId }) {
  if (session.status !== 'in_progress' || !alternatives(session).length) return;
  const enabled = await supportsTransactions();
  const locked = enabled ? await SetLog.distinct('exercise', { sessionId: session._id }) : [];
  return { enabled, locked };
}

export async function replaceExercise(op: {
  id: string;
  clientId: string;
  action: string;
  payload: unknown;
}) {
  const parsed = request.safeParse(op.payload);
  if (op.action !== 'upsert' || !parsed.success || op.id.length > 128)
    throw new IdentityError('Invalid exercise choice');
  const input = parsed.data;
  if (!(await supportsTransactions()))
    throw new IdentityError('Session replacements are unavailable');
  const parent = await resolveSession(op.clientId);
  if (!parent) throw new IdentityError('Unknown session');
  await mongoose.connection.transaction(async (tx) => {
    const session = await Session.findById(parent._id).session(tx).lean();
    if (!session) throw new IdentityError('Unknown session');
    const changes = session.replacements?.changes ?? [];
    const index = changes.findIndex((c) => c.id === op.id);
    const receipt = changes[index];
    if (receipt) {
      const base = index ? `${index}:${changes[index - 1]!.id}` : undefined;
      if (
        receipt.index !== input.index ||
        receipt.original !== input.original ||
        (receipt.item?.exercise ?? receipt.original) !== input.target ||
        base !== input.mapping
      )
        throw new IdentityError(conflict);
      return;
    }
    // Include warm-ups, skips and deleted rows. All eligible inserts write
    // the parent in their transaction too, preventing a phantom first set.
    const rows = await SetLog.find({ sessionId: parent._id }).select('exercise').session(tx).lean();
    const replacements = changeReplacement(
      session,
      rows.map((r) => r.exercise),
      op.id,
      input,
    );
    if (!replacements) throw new IdentityError(conflict);
    await Session.updateOne(
      { _id: parent._id },
      { $set: { replacements } },
      { session: tx, timestamps: false },
    );
  }, transactionOptions);
}

export function checkExercise(session: ISession, slug: string, mapping: unknown) {
  if (
    session.prescription?.program === 'gym' &&
    !performedPlan(session)?.items.some((i) => i.exercise === slug)
  )
    throw new IdentityError(conflict);
  if (!session.replacements) {
    if (mapping !== undefined) throw new IdentityError(conflict);
    return;
  }
  const affected = session.replacements.changes.some(
    (c) => c.original === slug || c.item?.exercise === slug,
  );
  if (
    affected &&
    (mappingKey(session) !== mapping ||
      !performedPlan(session)?.items.some((i) => i.exercise === slug))
  )
    throw new IdentityError(conflict);
}

export function checkSessionEdit(session: ISession, patch: Record<string, unknown>) {
  if (
    session.prescription?.program === 'gym' &&
    patch.planDayKey !== undefined &&
    patch.planDayKey !== session.planDayKey
  )
    throw new IdentityError('Cannot change a saved Gym day');
  if (!alternatives(session).length) return;
  if (
    ('exercises' in patch && (session.replacements || session.exercises?.length)) ||
    (('finishedAt' in patch || patch.status === 'completed') &&
      mappingKey(session) !== patch.mapping)
  )
    throw new IdentityError(conflict);
}

export function checkSetEdit(
  session: ISession,
  exercise: string,
  next: unknown,
  mapping: unknown,
  unit?: unknown,
) {
  if (session.prescription?.program !== 'hybrid' && session.prescription?.program !== 'gym') return;
  if (session.prescription.program === 'gym' && unit !== undefined && unit !== gymUnit(exercise))
    throw new IdentityError('Check the load unit for this Gym exercise');
  if (next !== undefined && next !== exercise)
    throw new IdentityError('Cannot change a saved exercise');
  checkExercise(session, exercise, mapping);
}

export async function insertWorkoutSet(
  parent: ISession,
  row: HydratedDocument<ISetLog>,
  mapping: unknown,
) {
  const filter = { clientId: row.clientId };
  checkExercise(parent, row.exercise, mapping);
  if (parent.prescription?.program === 'gym' && row.loadUnit !== gymUnit(row.exercise))
    throw new IdentityError('Check the load unit for this Gym exercise');
  const day = parent.prescription;
  if (
    !day ||
    !day.items.some((item, i) => {
      const options = alternativesFor(day, i);
      return (
        options.length &&
        (item.exercise === row.exercise || options.some((o) => o.exercise === row.exercise))
      );
    }) ||
    !(await supportsTransactions())
  )
    return insertIfAbsent(SetLog, filter, row);
  return mongoose.connection.transaction(async (tx) => {
    const current = await Session.findOneAndUpdate(
      { _id: row.sessionId, deletedAt: null },
      { $inc: { __v: 1 } },
      { session: tx, timestamps: false, returnDocument: 'after' },
    ).lean();
    if (!current) throw new IdentityError('Unknown parent session');
    checkExercise(current, row.exercise, mapping);
    return insertIfAbsent(SetLog, filter, row, tx);
  }, transactionOptions);
}
