import {
  computeWeeklyRateHistory,
  computeWeeklyRows,
  computeWeightTrend,
} from '@fitness-app/shared';
import { DailyLog } from '../models/DailyLog.js';

// Calculate over the full history before callers apply their display windows.
export async function loadWeightTrend() {
  const logs = await DailyLog.find().select('date weightKg').sort({ date: 1 }).lean();
  return computeWeightTrend(logs);
}

export async function loadWeeklyStats() {
  const logs = await DailyLog.find()
    .select('date weightKg calories proteinG steps sleepHours')
    .sort({ date: 1 })
    .lean();
  const trendPoints = computeWeightTrend(logs);
  return {
    rows: computeWeeklyRows(logs),
    trendPoints,
    rateHistory: computeWeeklyRateHistory(trendPoints),
  };
}
