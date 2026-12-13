import dotenv from 'dotenv';
import { app } from './app.js';
import { connectDb, databaseErrorSummary } from './db.js';
import { initializePlan } from './seed/seedPlan.js';
import { validateJwtSecretStrength } from './middleware/auth.js';
import { purgeSoftDeletedRecords } from './services/purgeService.js';
import { initLlmService } from './services/llm/index.js';

dotenv.config();

// Production guard: refuse startup unless JWT_SECRET is strong (>= 32 chars)
validateJwtSecretStrength(process.env['JWT_SECRET'], process.env['NODE_ENV']);

const PORT = process.env['PORT'] ?? process.env['API_PORT'] ?? 3001;

async function bootstrap(): Promise<void> {
  try {
    app.listen(Number(PORT), '0.0.0.0', () => {
      console.log(`[api] Listening on http://localhost:${PORT}`);
    });

    if (process.env['MONGODB_URI']) {
      await connectDb();
      console.log('[api] Connected to MongoDB');
      await initializePlan();
      await purgeSoftDeletedRecords();
      await initLlmService();

      // Daily maintenance: purge soft-deleted records older than 30 days
      const PURGE_INTERVAL = 24 * 60 * 60 * 1000;
      setInterval(async () => {
        try {
          const res = await purgeSoftDeletedRecords();
          if (res.purgedSessions > 0 || res.purgedSets > 0) {
            console.log(
              `[purge] Daily purge: removed ${res.purgedSessions} sessions, ${res.purgedSets} sets`,
            );
          }
        } catch (e) {
          console.warn('[purge] Scheduled purge notice:', databaseErrorSummary(e));
        }
      }, PURGE_INTERVAL);
    } else {
      console.warn('[api] MONGODB_URI not set; skipping database connection');
    }

    // Free Render tier keep-alive strategy: ping /health every 14 minutes to prevent spin-down
    const externalUrl = process.env['RENDER_EXTERNAL_URL'] || process.env['APP_URL'];
    if (externalUrl) {
      const PING_INTERVAL = 14 * 60 * 1000;
      setInterval(async () => {
        try {
          const pingRes = await fetch(`${externalUrl}/api/v1/health`);
          console.log(`[keepalive] Health ping: ${pingRes.status}`);
        } catch (e) {
          console.warn('[keepalive] Ping notice:', (e as Error).message);
        }
      }, PING_INTERVAL);
    }
  } catch (err) {
    console.error('[api] Failed to start server:', databaseErrorSummary(err));
    process.exit(1);
  }
}

bootstrap();
