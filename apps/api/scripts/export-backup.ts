import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { connectDb, disconnectDb } from '../src/db.js';
import { Session } from '../src/models/Session.js';
import { SetLog } from '../src/models/SetLog.js';
import { DailyLog } from '../src/models/DailyLog.js';
import { Measurement } from '../src/models/Measurement.js';
import { Exercise } from '../src/models/Exercise.js';
import { PlanDay } from '../src/models/PlanDay.js';

dotenv.config();

/**
 * CLI utility to dump all database records to a local JSON file.
 * Useful for automated or manual disaster recovery backups.
 */
async function run(): Promise<void> {
  try {
    console.log('[backup] Connecting to database...');
    await connectDb();

    console.log('[backup] Fetching collections...');
    const [sessions, sets, dailyLogs, measurements, exercises, planDays] = await Promise.all([
      Session.find().lean(),
      SetLog.find().lean(),
      DailyLog.find().lean(),
      Measurement.find().lean(),
      Exercise.find().lean(),
      PlanDay.find().lean(),
    ]);

    const backupData = {
      version: '1.0.0',
      exportedAt: new Date().toISOString(),
      counts: {
        sessions: sessions.length,
        sets: sets.length,
        dailyLogs: dailyLogs.length,
        measurements: measurements.length,
        exercises: exercises.length,
        planDays: planDays.length,
      },
      sessions,
      sets,
      dailyLogs,
      measurements,
      exercises,
      planDays,
    };

    const outDir = path.resolve(process.cwd(), 'backups');
    if (!fs.existsSync(outDir)) {
      fs.mkdirSync(outDir, { recursive: true });
    }

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const outFile = path.join(outDir, `backup-${timestamp}.json`);

    fs.writeFileSync(outFile, JSON.stringify(backupData, null, 2), 'utf-8');

    console.log(`[backup] Successfully exported backup to ${outFile}`);
    console.log(
      `[backup] Counts: ${sessions.length} sessions, ${sets.length} sets, ${dailyLogs.length} daily logs, ${measurements.length} measurements`,
    );
  } catch (err) {
    console.error('[backup] Error creating backup:', err);
    process.exit(1);
  } finally {
    await disconnectDb();
  }
}

run();
