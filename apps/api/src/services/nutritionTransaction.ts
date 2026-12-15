import { type ClientSession } from 'mongoose';
import { mongoose } from '../db.js';
import { Settings } from '../models/Settings.js';

export const transactionOptions = {
  readConcern: { level: 'snapshot' },
  writeConcern: { w: 'majority' },
  readPreference: 'primary',
} as const;

const capabilities = new WeakMap<object, boolean>();
export async function supportsDecisions() {
  const db = mongoose.connection.db!;
  const cached = capabilities.get(db);
  if (cached !== undefined) return cached;
  const hello = await db.admin().command({ hello: 1 });
  const supported = Boolean(hello.setName || hello.msg === 'isdbgrid');
  capabilities.set(db, supported);
  return supported;
}

// Serialize daily writes (including a formerly missing day) with decisions.
// The internal version key is never part of the nutrition fingerprint.
export async function withDailyWrite<T>(
  write: (session?: ClientSession) => Promise<T>,
): Promise<T> {
  if (!(await supportsDecisions())) return write();
  return mongoose.connection.transaction(async (session) => {
    await Settings.updateOne(
      { 'nutrition.enabled': true },
      { $inc: { __v: 1 } },
      { session, timestamps: false },
    );
    return write(session);
  }, transactionOptions);
}
