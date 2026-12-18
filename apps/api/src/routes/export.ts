import { Settings } from '../models/Settings.js';
import { Router, Request, Response } from 'express';
import {
  serializeSetsToCSV,
  serializeDailyToCSV,
  serializeMeasurementsToCSV,
  getTodayDateIST,
} from '@fitness-app/shared';
import { requireAuth } from '../middleware/auth.js';
import { Session } from '../models/Session.js';
import { SetLog } from '../models/SetLog.js';
import { DailyLog } from '../models/DailyLog.js';
import { Measurement } from '../models/Measurement.js';

export const exportRouter = Router();

exportRouter.get('/export', requireAuth, async (req: Request, res: Response): Promise<void> => {
  const format = req.query['format'] === 'csv' ? 'csv' : 'json';
  const includeDeleted = req.query['includeDeleted'] === 'true';

  try {
    const sessionFilter = includeDeleted ? {} : { deletedAt: { $exists: false } };
    const [sessions, dailyLogs, measurements] = await Promise.all([
      Session.find(sessionFilter).sort({ date: 1 }).lean(),
      DailyLog.find().sort({ date: 1 }).lean(),
      Measurement.find().sort({ date: 1 }).lean(),
    ]);

    const setFilter = includeDeleted
      ? {}
      : {
          deletedAt: { $exists: false },
          sessionId: { $in: sessions.map((s) => s._id) },
        };
    const sets = await SetLog.find(setFilter).sort({ createdAt: 1 }).lean();

    if (format === 'csv') {
      const sessionDateMap = new Map<string, { date: string; planDayKey: string }>();
      sessions.forEach((s) => {
        sessionDateMap.set(String(s._id), { date: s.date, planDayKey: s.planDayKey });
      });

      const setExportRecords = sets.map((s) => {
        const sessionInfo = sessionDateMap.get(String(s.sessionId));
        return {
          sessionDate: sessionInfo?.date ?? '',
          planDayKey: sessionInfo?.planDayKey ?? '',
          exercise: s.exercise,
          setIndex: s.setIndex,
          load: s.load,
          reps: s.reps,
          seconds: s.seconds,
          assistance: s.assistance,
          loadUnit: s.loadUnit,
          rir: s.rir,
          isWarmup: s.isWarmup,
        };
      });

      const setsCSV = serializeSetsToCSV(setExportRecords);
      const dailyCSV = serializeDailyToCSV(dailyLogs);
      const measurementsCSV = serializeMeasurementsToCSV(measurements);

      const fullCSV = [
        '# --- FITTRACK WORKOUT SETS ---',
        setsCSV,
        '',
        '# --- FITTRACK DAILY LOGS & WEIGHT ---',
        dailyCSV,
        '',
        '# --- FITTRACK BODY MEASUREMENTS ---',
        measurementsCSV,
      ].join('\n');

      const filename = `fittrack-export-${getTodayDateIST()}.csv`;
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.status(200).send(fullCSV);
      return;
    }

    const settings = await Settings.findOne().lean();
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="fittrack-export-' + getTodayDateIST() + '.json"',
    );
    res.status(200).json({
      nutrition: settings?.nutrition,
      block: settings?.block,
      version: '1.0.0',
      exportedAt: new Date().toISOString(),
      sessions,
      sets,
      dailyLogs,
      measurements,
    });
  } catch {
    res.status(500).json({ error: 'Export unavailable' });
  }
});
