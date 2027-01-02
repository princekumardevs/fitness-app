import { useMemo, useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { TrainingSelection } from '@fitness-app/shared';
import { api } from '../api/client.ts';

const key = ['settings', 'training'];
const cache = 'training-selection';

function valid(value: TrainingSelection | null): value is TrainingSelection {
  return (
    !!value &&
    Number.isSafeInteger(value.revision) &&
    value.revision >= 0 &&
    Array.isArray(value.choices) &&
    value.choices.every(
      (c) =>
        c &&
        ['previous', 'gym', 'original'].includes(c.program) &&
        /^\d{4}-\d{2}-\d{2}$/.test(c.from),
    )
  );
}

// This small cache is only for offline scheduling. Choosing a plan always
// requires an acknowledged settings write; session snapshots take precedence.
export function useTraining(enabled: boolean, onChange: () => void) {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: key,
    queryFn: api.getTraining,
    enabled,
    retry: false,
    staleTime: 0,
    refetchOnReconnect: true,
    refetchOnWindowFocus: true,
  });
  const selection = useMemo(() => {
    if (!enabled) return;
    if (valid(query.data ?? null)) return query.data;
    try {
      const cached = JSON.parse(localStorage.getItem(cache) ?? 'null');
      if (valid(cached)) return cached;
    } catch {
      /* Storage may be unavailable. */
    }
  }, [enabled, query.data]);
  useEffect(() => {
    if (enabled && query.isSuccess && valid(query.data)) {
      try {
        localStorage.setItem(cache, JSON.stringify(query.data));
      } catch {
        /* Online reads remain available. */
      }
    }
  }, [enabled, query.isSuccess, query.data]);
  const save = useMutation({
    mutationFn: api.selectTraining,
    networkMode: 'always',
    onSuccess: async (saved) => {
      // A focus/reconnect read may have started just before the confirmed PUT.
      await client.cancelQueries({ queryKey: key }, { revert: false });
      client.setQueryData<TrainingSelection>(key, (current) =>
        current && current.revision > saved.revision ? current : saved,
      );
      void client.invalidateQueries({ queryKey: ['insights'] });
      void client.invalidateQueries({ queryKey: ['progression'] });
      onChange();
    },
    onError: () => void query.refetch(),
  });
  return { query, selection, save };
}
