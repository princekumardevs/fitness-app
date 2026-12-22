import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { IdentityError } from '../services/recordIdentity.js';
import { replaceExercise } from '../services/replacements.js';
import { apiValidation } from '../validation.js';
import { syncDaily } from './syncDaily.js';
import { syncSession, syncSet } from './syncWorkout.js';

export const syncRouter = Router();

const MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;

const syncFailure = {
  session: 'Could not sync session',
  set: 'Could not sync set',
  daily: 'Daily write failed',
  replacement: 'Could not save exercise choice',
};

const syncOperationSchema = z.object({
  id: z.string(),
  entity: z.enum(['session', 'set', 'daily', 'replacement']),
  action: z.enum(['upsert', 'delete']),
  clientId: z.string(),
  updatedAt: z.string(),
  payload: z.record(z.string(), z.unknown()),
});

export type SyncOperation = z.infer<typeof syncOperationSchema>;

const syncBatchSchema = z.object({
  operations: z.array(syncOperationSchema),
});

export interface SyncResult {
  id: string;
  status: 'applied' | 'skipped' | 'conflict';
  error?: string;
}

// Check the timestamp again in each write, including when two aliases
// for the same document arrive in different requests.
function writeGuards(opDate: Date) {
  const notNewer = {
    $or: [{ updatedAt: { $exists: false } }, { updatedAt: { $lte: opDate } }],
  };
  const writable = {
    $and: [notNewer, { $or: [{ deletedAt: null }, { deletedAt: { $lt: opDate } }] }],
  };
  return { opDate, notNewer, writable };
}

export type WorkoutGuards = ReturnType<typeof writeGuards>;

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

  // A later operation can depend on an earlier parent creation or restore.
  for (const op of operations) {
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

      const guards = writeGuards(opDate);
      if (op.entity === 'replacement') {
        await replaceExercise(op);
        results.push({ id: op.id, status: 'applied' });
      } else if (op.entity === 'session') {
        results.push(await syncSession(op, guards));
      } else if (op.entity === 'set') {
        results.push(await syncSet(op, guards));
      } else if (op.entity === 'daily') {
        results.push(await syncDaily(op, opDate, guards.notNewer));
      }
    } catch (err) {
      results.push({
        id: op.id,
        status: 'conflict',
        error:
          op.entity !== 'daily' && err instanceof IdentityError
            ? err.message
            : syncFailure[op.entity],
      });
    }
  }

  res.status(200).json({ results });
});
