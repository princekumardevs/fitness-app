export type PlanDayKey = 'D1' | 'D2' | 'D3' | 'D4' | 'D5' | 'D6' | 'D7';

/**
 * Returns the current date in Asia/Kolkata as a YYYY-MM-DD string.
 */
export function getTodayDateIST(now: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(now);
}

/**
 * Maps a YYYY-MM-DD date to its default training plan day:
 * Monday = D1, Tuesday = D2, ..., Saturday = D6, Sunday = D7 (Rest).
 */
export function getDayKeyFromDate(dateStr: string): PlanDayKey {
  const parts = dateStr.split('-').map(Number);
  const year = parts[0] ?? 2026;
  const month = (parts[1] ?? 1) - 1;
  const day = parts[2] ?? 1;

  const d = new Date(Date.UTC(year, month, day, 12, 0, 0));
  const dayOfWeek = d.getUTCDay(); // 0 is Sunday, 1 is Monday ... 6 is Saturday

  if (dayOfWeek === 0) return 'D7';
  return `D${dayOfWeek}` as PlanDayKey;
}

/**
 * Formats a YYYY-MM-DD date into human-readable string (e.g. "Mon, 2 Nov").
 */
export function formatDisplayDate(dateStr: string): string {
  const parts = dateStr.split('-').map(Number);
  const year = parts[0] ?? 2026;
  const month = (parts[1] ?? 1) - 1;
  const day = parts[2] ?? 1;

  const d = new Date(Date.UTC(year, month, day, 12, 0, 0));
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(d);
}
