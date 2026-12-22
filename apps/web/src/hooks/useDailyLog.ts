import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { liveQuery } from 'dexie';
import { validLogDate, type IDailyLog } from '@fitness-app/shared';
import { db } from '../db/index.ts';
import { operation, write } from '../db/queuedWrites.ts';
import { fetchDailyLog } from '../db/syncCache.ts';

export function useDailyLog(selectedDate: string, enabled: boolean) {
  const qc = useQueryClient();
  const [syncState, setSyncState] = useState<'pending' | 'failed'>();
  useEffect(() => {
    let hadFailure = false;
    const subscription = liveQuery(() =>
      db.syncQueue
        .where('clientId')
        .equals('daily-' + selectedDate)
        .toArray(),
    ).subscribe((rows) => {
      const daily = rows.filter((row) => row.entity === 'daily');
      const failed = daily.some((row) => row.status === 'failed');
      if (hadFailure && !failed) void qc.invalidateQueries({ queryKey: ['daily', selectedDate] });
      hadFailure = failed;
      setSyncState(failed ? 'failed' : daily.length ? 'pending' : undefined);
    });
    return () => subscription.unsubscribe();
  }, [selectedDate, qc]);

  const query = useQuery({
    queryKey: ['daily', selectedDate],
    staleTime: 0,
    queryFn: async () => {
      if (navigator.onLine) return fetchDailyLog(selectedDate);
      const cached = await db.cachedDailyLogs.get(selectedDate);
      return cached ? [cached] : [];
    },
    enabled,
  });
  const log = query.data?.find((row) => row.date === selectedDate) ?? null;

  const save = useMutation({
    mutationFn: (data: Partial<IDailyLog>) => {
      const date = data.date ?? selectedDate;
      if (!validLogDate(date)) throw new Error('Invalid date');
      const patch = { ...data, date };
      // A save of other metrics must not replay an unchanged calorie value.
      if (patch.calories === undefined || (log?.date === date && patch.calories === log.calories))
        delete patch.calories;
      else patch.calorieRevision = crypto.randomUUID();
      for (const key of ['weightKg', 'steps', 'sleepHours', 'proteinG', 'note'] as const) {
        if (patch[key] === undefined || patch[key] === log?.[key]) delete patch[key];
      }
      const id = 'daily-' + date;
      if ('caloriesComplete' in patch && 'calories' in data) {
        const { caloriesComplete, confirmedCalories, ...metrics } = patch;
        return write(qc, operation('daily', id, metrics), [
          operation('daily', id, {
            date,
            caloriesComplete,
            confirmedCalories,
            calorieRevision: patch.calorieRevision ?? log?.calorieRevision,
          }),
        ]);
      }
      return write(qc, operation('daily', id, patch));
    },
  });

  return {
    log,
    loading: query.isLoading,
    error: query.isError,
    retry: query.refetch,
    syncState:
      save.isError && save.variables?.date === selectedDate ? ('failed' as const) : syncState,
    save: save.mutate,
    saving: save.isPending,
  };
}
