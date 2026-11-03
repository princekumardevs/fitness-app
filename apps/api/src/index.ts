import dotenv from 'dotenv';
import { app } from './app.js';
import { connectDb } from './db.js';
import { seedIfEmpty } from './seed/seedPlan.js';

dotenv.config();

const PORT = process.env['PORT'] ?? process.env['API_PORT'] ?? 3001;

async function bootstrap(): Promise<void> {
  try {
    if (process.env['MONGODB_URI']) {
      await connectDb();
      console.log('[api] Connected to MongoDB');
      await seedIfEmpty();
    } else {
      console.warn('[api] MONGODB_URI not set; skipping database connection');
    }

    app.listen(PORT, () => {
      console.log(`[api] Listening on http://localhost:${PORT}`);
    });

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
    console.error('[api] Failed to start server:', err);
    process.exit(1);
  }
}

bootstrap();
