import {
  type ClientSession,
  Types,
  type QueryFilter,
  type HydratedDocument,
  type Model,
} from 'mongoose';
import { Session, type ISession } from '../models/Session.js';
import { SetLog } from '../models/SetLog.js';

export class IdentityError extends Error {}

// Older history operations put the persisted _id in the clientId slot.
// Check both namespaces together, including soft-deleted documents.
function identityFilter(key: string) {
  if (!key.trim()) throw new IdentityError('Missing record identifier');
  return Types.ObjectId.isValid(key)
    ? { $or: [{ _id: new Types.ObjectId(key) }, { clientId: key }] }
    : { clientId: key };
}

function unique<T>(matches: T[]) {
  if (matches.length > 1) throw new IdentityError('Ambiguous record identifier');
  return matches[0];
}

export async function resolveSession(key: string) {
  return unique(await Session.find(identityFilter(key)).limit(2));
}

export async function resolveSet(key: string) {
  return unique(await SetLog.find(identityFilter(key)).limit(2));
}

export function checkIdentity(
  key: string,
  payload: Record<string, unknown>,
  record?: { _id: Types.ObjectId; clientId?: string },
) {
  if (payload._id !== undefined && (!record || payload._id !== String(record._id))) {
    throw new IdentityError('Mismatched document ID');
  }
  if (payload.clientId !== undefined && payload.clientId !== (record ? record.clientId : key)) {
    throw new IdentityError('Mismatched client ID');
  }
  // An unknown history ID must never turn a stale edit into a new record.
  if (!record && Types.ObjectId.isValid(key) && payload.clientId !== key) {
    throw new IdentityError('Unknown document ID');
  }
}

export function duplicateKey(error: unknown, field: string): boolean {
  if (!error || typeof error !== 'object' || !('code' in error) || error.code !== 11000)
    return false;
  return (
    'keyPattern' in error &&
    !!error.keyPattern &&
    typeof error.keyPattern === 'object' &&
    Object.keys(error.keyPattern).length === 1 &&
    field in error.keyPattern
  );
}

// A losing writer must re-resolve the winner and apply ordinary identity and
// timestamp checks. Never replay an unrelated duplicate-key error as success.
export async function insertIfAbsent<T>(
  model: Model<T>,
  filter: QueryFilter<T>,
  candidate: HydratedDocument<T>,
  session?: ClientSession,
): Promise<boolean> {
  await candidate.validate();
  try {
    const result = await model.updateOne(
      filter,
      { $setOnInsert: candidate.toObject() },
      { upsert: true, timestamps: false, session },
    );
    return result.upsertedCount === 1;
  } catch (error) {
    if (!session && duplicateKey(error, Object.keys(filter)[0]!)) return false;
    throw error;
  }
}

// Session.clientId is indexed but not unique. Serialize first inserts from
// both routes in this API process. This cannot fence other server processes.
const creating = new Map<string, Promise<boolean>>();

export async function insertSession(candidate: HydratedDocument<ISession>) {
  const clientId = candidate.clientId;
  if (!clientId?.trim()) throw new IdentityError('Missing session client ID');
  const previous = creating.get(clientId);
  if (previous) {
    await previous;
    return false;
  }
  const insert = insertIfAbsent(Session, { clientId }, candidate);
  creating.set(clientId, insert);
  try {
    return await insert;
  } finally {
    creating.delete(clientId);
  }
}
