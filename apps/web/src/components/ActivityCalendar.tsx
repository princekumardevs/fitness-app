import React, { useState } from 'react';
import { formatDisplayDate, getWeekRange, shiftDateIST } from '@fitness-app/shared';
import { calendarDays, totals, type CalendarDay } from '../activity.ts';
import { useActivity } from '../db/activity.ts';
import './activity.css';

function description(day: CalendarDay) {
  if (!day.count) return day.state;
  return `${day.count} session${day.count === 1 ? '' : 's'}${day.skipped ? ' · skipped too' : ''}`;
}

function DayList({ days, open }: { days: CalendarDay[]; open: (date: string) => void }) {
  return (
    <div>
      {days.map((day) => (
        <button
          key={day.date}
          className="activity-day"
          onClick={() => open(day.date)}
          aria-label={`${day.date} · ${description(day)} · Open History`}
        >
          <span className="flex items-center gap-2">
            <i className="day-mark" data-state={day.state} />
            {formatDisplayDate(day.date)}
          </span>
          <span className={day.count ? 'font-semibold' : 'text-muted'}>{description(day)} ›</span>
        </button>
      ))}
    </div>
  );
}

function Summary({ days, complete }: { days: CalendarDay[]; complete: boolean }) {
  const count = totals(days);
  if (days.every((day) => day.state === 'Future')) return <span>Future</span>;
  if (!complete && !count.days) return <span>Unknown</span>;
  return (
    <span>
      {!complete && 'Known: '}
      {count.days} training {count.days === 1 ? 'day' : 'days'} · {count.sessions}{' '}
      {count.sessions === 1 ? 'session' : 'sessions'}
    </span>
  );
}

export function ActivityCalendar({
  today,
  open,
  scheduledRest,
}: {
  today: string;
  open: (date: string) => void;
  scheduledRest: (date: string) => boolean;
}) {
  const current = Number(today.slice(0, 4));
  const [selected, setSelected] = useState<number | null>(null);
  const year = selected ?? current;
  const [recent, setRecent] = useState(true);
  const [expanded, setExpanded] = useState('');
  const start = `${year}-01-01`;
  const recentStart = shiftDateIST(getWeekRange(today).weekStart, -21);
  const { data, isLoading, isError, refetch } = useActivity({
    scope: 'range',
    from: recent ? recentStart : start,
    to: year === current ? today : `${year}-12-31`,
  });
  const days =
    data && calendarDays(data.sessions, year, today, data.complete, scheduledRest, recent);
  const groups = recent
    ? Array.from(
        { length: 4 },
        (_, index) => days?.recent.slice(index * 7, index * 7 + 7) ?? [],
      ).reverse()
    : Array.from(
        { length: 12 },
        (_, index) => days?.year.filter((day) => Number(day.date.slice(5, 7)) === index + 1) ?? [],
      );
  const changeYear = (next: number) => {
    setSelected(next === current ? null : next);
    setExpanded('');
  };
  return (
    <section className="max-w-xl mx-auto grid gap-3 text-sm">
      <div className="switcher">
        <button
          aria-pressed={recent}
          onClick={() => {
            setRecent(true);
            changeYear(current);
          }}
        >
          Recent weeks
        </button>
        <button
          aria-pressed={!recent}
          onClick={() => {
            setRecent(false);
            setExpanded('');
          }}
        >
          Year
        </button>
      </div>
      {!recent && (
        <div className="flex items-center justify-between">
          <button
            aria-label="Previous year"
            className="size-12"
            disabled={year <= 1000}
            onClick={() => changeYear(year - 1)}
          >
            ←
          </button>
          <strong className="text-lg">{year}</strong>
          <button
            aria-label="Next year"
            className="size-12"
            disabled={year >= current}
            onClick={() => changeYear(year + 1)}
          >
            →
          </button>
        </div>
      )}
      {isLoading ? (
        <p role="status">Loading activity…</p>
      ) : !data || isError ? (
        <button className="menu-row" onClick={() => void refetch()}>
          Activity unavailable · Retry
        </button>
      ) : (
        days && (
          <>
            <div className="panel grid gap-2">
              <h2 className="text-lg font-semibold">
                <Summary days={recent ? days.recent : days.year} complete={data.complete} />
              </h2>
              <p className="text-muted">
                Completed workouts with recorded work, including skills. Dates use IST. Rest follows
                the schedule unless a workout was saved.
              </p>
              {!data.complete && (
                <p role="status">
                  Partial history · Cached workouts may be out of date. Other days are unknown.
                </p>
              )}
              <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
                {[
                  'Trained',
                  'Scheduled rest',
                  'Skipped',
                  'In progress',
                  'No workout',
                  'Future',
                  'Unknown',
                ].map((state) => (
                  <span className="flex gap-1 items-center" key={state}>
                    <i className="day-mark" data-state={state} />
                    {state}
                  </span>
                ))}
              </div>
            </div>
            <p className="text-muted">
              {recent ? 'Select a week' : 'Select a month'} to open a date in History.
            </p>
            {groups.map((group) => {
              const first = group[0]!.date;
              const name = recent
                ? `Week of ${formatDisplayDate(first)}`
                : new Date(first).toLocaleString('en', { month: 'long', timeZone: 'UTC' });
              return (
                <section key={first} className="rounded-lg bg-surface px-3">
                  <button
                    className="w-full text-left py-3 grid gap-2"
                    aria-expanded={expanded === first}
                    onClick={() => setExpanded(expanded === first ? '' : first)}
                  >
                    <span className="flex justify-between">
                      <strong>{name}</strong>
                      <span aria-hidden>{expanded === first ? '−' : '+'}</span>
                    </span>
                    <span className={recent ? 'week-strip' : 'month-strip'} aria-hidden>
                      {group.map((day, i) => (
                        <span key={day.date}>
                          {recent && <span>{'MTWTFSS'[i]}</span>}
                          <i className="day-mark" data-state={day.state} />
                        </span>
                      ))}
                    </span>
                    <Summary days={group} complete={data.complete} />
                  </button>
                  {expanded === first && <DayList days={group} open={open} />}
                </section>
              );
            })}
          </>
        )
      )}
    </section>
  );
}

export function CachedDay({
  date,
  select,
  retry,
}: {
  date: string;
  select: (id: string) => void;
  retry: () => void;
}) {
  const { data, isLoading } = useActivity({ scope: 'range', from: date, to: date });
  return (
    <section className="grid gap-3 max-w-xl mx-auto">
      <h1>History</h1>
      <p>Workouts on {date}</p>
      <p role="status">
        {isLoading
          ? 'Checking local history…'
          : 'Partial history · Reconnect for the complete day.'}
      </p>
      {data?.sessions
        .filter((s) => s._id && !s.deletedAt && s.sets.length)
        .map((s) => (
          <button key={s._id} className="menu-row" onClick={() => select(s._id!)}>
            {s.planDayKey} · {s.status ?? 'Saved workout'} ›
          </button>
        ))}
      <button className="menu-row" onClick={retry}>
        Retry History
      </button>
    </section>
  );
}
