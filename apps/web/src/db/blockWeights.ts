import type { IDailyLog } from '@fitness-app/shared';
import { api } from '../api/client.ts';
import { db } from './index.ts';
import { applyDailyEdit, readWithEdits } from './syncCache.ts';

export function fetchBlockWeights(from: string, to: string) {
  return readWithEdits(
    async () => {
      if (navigator.onLine) {
        try {
          return await api.getDailyLogs(from, to);
        } catch (error) {
          if (!(error instanceof TypeError)) throw error;
        }
      }
      return null;
    },
    async (remote, edits) => {
      const logs =
        remote ?? (await db.cachedDailyLogs.where('date').between(from, to, true, true).toArray());
      const days = new Map<string, IDailyLog>(logs.map((log) => [log.date, log]));
      for (const edit of edits) {
        if (edit.entity !== 'daily') continue;
        const date = edit.payload.date ?? edit.clientId.replace(/^daily-/, '');
        if (typeof date !== 'string' || date < from || date > to) continue;
        if (edit.action === 'delete') days.delete(date);
        else days.set(date, applyDailyEdit(days.get(date), edit.payload, date));
      }
      return {
        complete: remote !== null,
        logs: Array.from(days.values(), ({ date, weightKg }) => ({ date, weightKg })),
      };
    },
  );
}
