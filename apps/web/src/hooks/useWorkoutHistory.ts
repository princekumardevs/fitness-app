import { useMemo, useState } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import type { PRTimelineEvent } from '@fitness-app/shared';
import { api } from '../api/client.ts';
import { fetchSession } from '../db/syncCache.ts';

export function useWorkoutHistory(
  enabled: boolean,
  sessionId: string | null,
  events: PRTimelineEvent[] | undefined,
) {
  const [planDay, setPlanDay] = useState('');
  const [exercise, setExercise] = useState('');
  const [dateRange, setDateRange] = useState<{ from?: string; to?: string }>({});
  const { from, to } = dateRange;
  const list = useInfiniteQuery({
    queryKey: ['history', planDay, exercise, from, to],
    queryFn: ({ pageParam }) =>
      api.getHistory({
        planDay: planDay || undefined,
        exercise: exercise || undefined,
        from: from || undefined,
        to: to || undefined,
        cursor: pageParam,
        limit: 50,
      }),
    initialPageParam: undefined as string | undefined,
    refetchOnReconnect: true,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled: enabled && !(from && to && from > to),
  });

  const sessions = useMemo(() => {
    const records = new Set(
      events?.filter((e) => !e.baseline && e.type !== 'first_recorded').map((e) => e.sessionId),
    );
    return (
      list.data?.pages.flatMap((page) =>
        page.sessions.map((s) => ({ ...s, hasPR: !!s._id && records.has(s._id) })),
      ) ?? []
    );
  }, [list.data, events]);

  const detail = useQuery({
    queryKey: ['session', sessionId],
    queryFn: () => fetchSession(sessionId!),
    enabled: enabled && Boolean(sessionId),
  });
  const recycleBin = useQuery({
    queryKey: ['recycle-bin'],
    queryFn: () => api.getRecycleBin(),
    enabled,
  });

  function filterByDate(date: string) {
    setPlanDay('');
    setExercise('');
    setDateRange({ from: date, to: date });
  }

  return {
    list,
    sessions,
    detail,
    recycleBin,
    planDay,
    setPlanDay,
    exercise,
    setExercise,
    dateRange,
    setDateRange,
    filterByDate,
    singleDate: from && from === to && !exercise && !planDay ? from : undefined,
  };
}
