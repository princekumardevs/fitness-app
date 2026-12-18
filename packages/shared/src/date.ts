export type PlanDayKey = 'D1' | 'D2' | 'D3' | 'D4' | 'D5' | 'D6' | 'D7';

function parseDateUTCNoon(dateStr: string): Date {
  const parts = dateStr.split('-').map(Number);
  const year = parts[0] ?? 2026;
  const month = (parts[1] ?? 1) - 1;
  const day = parts[2] ?? 1;
  return new Date(Date.UTC(year, month, day, 12, 0, 0));
}

function formatDateUTCFields(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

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
 * Shifts a YYYY-MM-DD calendar date by dayDelta days safely using UTC noon.
 */
export function shiftDateIST(dateStr: string, dayDelta: number): string {
  const d = parseDateUTCNoon(dateStr);
  d.setUTCDate(d.getUTCDate() + dayDelta);
  return formatDateUTCFields(d);
}

/**
 * Returns true if dateStr (YYYY-MM-DD) is strictly in the future relative to today in Asia/Kolkata.
 */
export function isFutureDateIST(dateStr: string, now: Date = new Date()): boolean {
  return dateStr > getTodayDateIST(now);
}

/**
 * Computes the Monday (start) and Sunday (end) YYYY-MM-DD dates for a given date.
 * Defaults to today in Asia/Kolkata when dateStr is omitted.
 */
export function getWeekRange(
  dateStr?: string,
  now: Date = new Date(),
): { weekStart: string; weekEnd: string } {
  const resolvedDate = dateStr ?? getTodayDateIST(now);
  const target = parseDateUTCNoon(resolvedDate);
  const dayOfWeek = target.getUTCDay(); // 0 is Sunday, 1 is Monday, ..., 6 is Saturday
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;

  const weekStart = shiftDateIST(resolvedDate, diffToMonday);
  const weekEnd = shiftDateIST(weekStart, 6);

  return { weekStart, weekEnd };
}

/**
 * Maps a YYYY-MM-DD date to its default training plan day:
 * Monday = D1, Tuesday = D2, ..., Saturday = D6, Sunday = D7 (Rest).
 */
export function getDayKeyFromDate(dateStr: string): PlanDayKey {
  const d = parseDateUTCNoon(dateStr);
  const dayOfWeek = d.getUTCDay(); // 0 is Sunday, 1 is Monday ... 6 is Saturday

  if (dayOfWeek === 0) return 'D7';
  return `D${dayOfWeek}` as PlanDayKey;
}

/**
 * Formats a YYYY-MM-DD date into human-readable string (e.g. "Mon, 2 Nov").
 */
export function formatDisplayDate(dateStr: string): string {
  const d = parseDateUTCNoon(dateStr);
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(d);
}

export function validLogDate(date: string) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    date <= getTodayDateIST() &&
    Number.isFinite(Date.parse(date)) &&
    new Date(date).toISOString().slice(0, 10) === date
  );
}
