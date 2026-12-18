import { useState } from 'react';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { shiftDateIST } from '@fitness-app/shared';
import { api } from '../api/client.ts';
import { db } from '../db/index.ts';
import { operation, write } from '../db/queuedWrites.ts';
import { Button } from './ui/index.ts';
export function HistoricalReview({
  today,
  onSelectDate,
}: {
  today: string;
  onSelectDate: (date: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const client = useQueryClient();
  const from = shiftDateIST(today, -28);
  const query = useQuery({
    queryKey: ['insights', 'review-days', today],
    queryFn: () => api.getDailyLogs(from, today),
    enabled: open,
    staleTime: 0,
  });
  const save = useMutation({
    mutationFn: async () => {
      const days = (query.data ?? []).filter((d) =>
        selected.includes(d.date + '-' + d.calorieRevision + '-' + d.calories),
      );
      for (const d of days) {
        if (
          d.calories == null ||
          d.caloriesComplete ||
          (await db.syncQueue
            .where('clientId')
            .equals('daily-' + d.date)
            .count())
        )
          throw Error();
        const result = await write(
          client,
          operation('daily', 'daily-' + d.date, {
            date: d.date,
            caloriesComplete: true,
            confirmedCalories: d.calories,
            calorieRevision: d.calorieRevision,
          }),
        );
        if (result === 'conflict') throw Error();
      }
    },
    onSettled: () => {
      setSelected([]);
      void query.refetch();
    },
  });
  return (
    <details
      onToggle={(e) => {
        setOpen(e.currentTarget.open);
        setSelected([]);
      }}
    >
      <summary className="min-h-11 cursor-pointer">Review previous 28 days</summary>
      <p>Check only complete full-day totals. Use the date to edit a log.</p>
      {open &&
        (query.isError ? (
          <p>Reconnect to review logs.</p>
        ) : !query.data ? (
          <p>Loading days…</p>
        ) : (
          Array.from({ length: 28 }, (_, i) => {
            const date = shiftDateIST(today, -1 - i),
              row = query.data.find((d) => d.date === date);
            const id = date + '-' + row?.calorieRevision + '-' + row?.calories;
            return (
              <div className="flex gap-3 items-center text-sm" key={date}>
                <button
                  className="min-h-11 underline"
                  onClick={() => {
                    onSelectDate(date);
                    window.scrollTo(0, 0);
                  }}
                >
                  {date}
                </button>
                {row?.calories == null ? (
                  'Missing'
                ) : row.caloriesComplete ? (
                  'Complete'
                ) : (
                  <label className="py-3">
                    <input
                      type="checkbox"
                      checked={selected.includes(id)}
                      disabled={save.isPending}
                      onChange={(e) =>
                        setSelected(
                          e.target.checked ? [...selected, id] : selected.filter((k) => k !== id),
                        )
                      }
                    />{' '}
                    {row.calories} kcal
                  </label>
                )}
              </div>
            );
          })
        ))}
      {save.isError && <p role="alert">Check pending sync and review any remaining days.</p>}
      <Button
        disabled={!selected.length || save.isPending || query.isFetching || query.isError}
        onClick={() => save.mutate()}
      >
        Confirm selected days ({selected.length})
      </Button>
    </details>
  );
}
