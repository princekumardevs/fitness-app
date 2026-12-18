function escapeCSV(val: unknown): string {
  if (val === null || val === undefined) return '';
  let str = String(val);
  // Neutralize spreadsheet formula injection (=, +, -, @, tab, CR)
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export interface SetExportRecord {
  sessionDate: string;
  planDayKey: string;
  exercise: string;
  setIndex: number;
  load?: number;
  reps?: number;
  rir?: number;
  isWarmup?: boolean;
  seconds?: number;
  assistance?: string;
  loadUnit?: string;
}

export function serializeSetsToCSV(records: SetExportRecord[]): string {
  const headers = ['date', 'planDayKey', 'exercise', 'setIndex', 'load', 'reps', 'rir', 'isWarmup'];
  const extended = records.some((r) => r.seconds != null || r.assistance != null || r.loadUnit);
  if (extended) headers.push('seconds', 'assistance', 'loadUnit');
  const rows = records.map((r) =>
    [
      escapeCSV(r.sessionDate),
      escapeCSV(r.planDayKey),
      escapeCSV(r.exercise),
      escapeCSV(r.setIndex),
      escapeCSV(r.load ?? ''),
      escapeCSV(r.reps ?? ''),
      escapeCSV(r.rir ?? ''),
      escapeCSV(Boolean(r.isWarmup)),
      ...(extended ? [escapeCSV(r.seconds), escapeCSV(r.assistance), escapeCSV(r.loadUnit)] : []),
    ].join(','),
  );

  return [headers.join(','), ...rows].join('\n');
}

export interface DailyExportRecord {
  date: string;
  weightKg?: number;
  steps?: number;
  sleepHours?: number;
  calories?: number | null;
  proteinG?: number;
  note?: string;
}

export function serializeDailyToCSV(records: DailyExportRecord[]): string {
  const headers = ['date', 'weightKg', 'steps', 'sleepHours', 'calories', 'proteinG', 'note'];
  const rows = records.map((r) =>
    [
      escapeCSV(r.date),
      escapeCSV(r.weightKg ?? ''),
      escapeCSV(r.steps ?? ''),
      escapeCSV(r.sleepHours ?? ''),
      escapeCSV(r.calories ?? ''),
      escapeCSV(r.proteinG ?? ''),
      escapeCSV(r.note ?? ''),
    ].join(','),
  );

  return [headers.join(','), ...rows].join('\n');
}

export interface MeasurementExportRecord {
  date: string;
  waist?: number;
  chest?: number;
  arm?: number;
  shoulders?: number;
  notes?: string;
}

export function serializeMeasurementsToCSV(records: MeasurementExportRecord[]): string {
  const headers = ['date', 'waist', 'chest', 'arm', 'shoulders', 'notes'];
  const rows = records.map((r) =>
    [
      escapeCSV(r.date),
      escapeCSV(r.waist ?? ''),
      escapeCSV(r.chest ?? ''),
      escapeCSV(r.arm ?? ''),
      escapeCSV(r.shoulders ?? ''),
      escapeCSV(r.notes ?? ''),
    ].join(','),
  );

  return [headers.join(','), ...rows].join('\n');
}
