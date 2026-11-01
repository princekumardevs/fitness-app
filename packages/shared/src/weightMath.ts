export interface DailyWeightEntry {
  date: string; // YYYY-MM-DD
  weightKg?: number | null;
}

export type BulkingStatus = 'on_track' | 'gaining_fast' | 'stalled' | 'insufficient_data';

export interface WeightTrendPoint {
  date: string;
  weightKg: number | null;
  movingAverage: number | null;
  weeklyRate: number | null;
  status: BulkingStatus;
}

function parseDateUTC(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, d ?? 1, 12, 0, 0));
}

function formatDateUTC(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function shiftDate(dateStr: string, dayDelta: number): string {
  const d = parseDateUTC(dateStr);
  d.setUTCDate(d.getUTCDate() + dayDelta);
  return formatDateUTC(d);
}

/**
 * Computes 7-day moving averages, weekly rates of change, and bulking status flags.
 */
export function computeWeightTrend(entries: DailyWeightEntry[]): WeightTrendPoint[] {
  if (entries.length === 0) return [];

  // Sort chronologically
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date));

  // Map by date
  const entryMap = new Map<string, number>();
  for (const item of sorted) {
    if (typeof item.weightKg === 'number' && !isNaN(item.weightKg)) {
      entryMap.set(item.date, item.weightKg);
    }
  }

  // 1. Calculate 7-day moving averages
  const movingAvgMap = new Map<string, number>();

  for (const item of sorted) {
    const windowValues: number[] = [];
    // Inspect 7-day window [D-6, D]
    for (let offset = -6; offset <= 0; offset++) {
      const dayKey = shiftDate(item.date, offset);
      const val = entryMap.get(dayKey);
      if (val !== undefined) {
        windowValues.push(val);
      }
    }

    // Must have at least 4 entries in the 7-day window
    if (windowValues.length >= 4) {
      const sum = windowValues.reduce((acc, v) => acc + v, 0);
      const avg = Math.round((sum / windowValues.length) * 100) / 100;
      movingAvgMap.set(item.date, avg);
    }
  }

  // 2. Calculate weekly rate and status
  const rateMap = new Map<string, number>();

  for (const item of sorted) {
    const currentAvg = movingAvgMap.get(item.date);
    const date7DaysAgo = shiftDate(item.date, -7);
    const prevAvg = movingAvgMap.get(date7DaysAgo);

    if (currentAvg !== undefined && prevAvg !== undefined) {
      const rate = Math.round((currentAvg - prevAvg) * 100) / 100;
      rateMap.set(item.date, rate);
    }
  }

  // 3. Assemble points with status flags
  return sorted.map((item) => {
    const weight = entryMap.get(item.date) ?? null;
    const movingAverage = movingAvgMap.get(item.date) ?? null;
    const weeklyRate = rateMap.get(item.date) ?? null;

    let status: BulkingStatus = 'insufficient_data';

    if (weeklyRate !== null) {
      if (weeklyRate > 0.35) {
        status = 'gaining_fast';
      } else {
        // Check for sustained stall: < 0.10 kg/week for 2 weeks running (14 consecutive days of rate history)
        let isStalledFor2Weeks = true;
        let checksCount = 0;

        for (let offset = -13; offset <= 0; offset++) {
          const checkDate = shiftDate(item.date, offset);
          const pastRate = rateMap.get(checkDate);
          if (pastRate === undefined || pastRate >= 0.1) {
            isStalledFor2Weeks = false;
            break;
          }
          checksCount++;
        }

        if (isStalledFor2Weeks && checksCount === 14) {
          status = 'stalled';
        } else {
          status = 'on_track';
        }
      }
    }

    return {
      date: item.date,
      weightKg: weight,
      movingAverage,
      weeklyRate,
      status,
    };
  });
}
