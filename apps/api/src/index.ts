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
  } catch (err) {
    console.error('[api] Failed to start server:', err);
    process.exit(1);
  }
}

bootstrap();
