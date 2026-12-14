import { Router } from 'express';
import { mongoose } from '../db.js';

export const healthRouter = Router();

healthRouter.get('/health', (_req, res) => {
  res.json({ status: 'ok', ts: new Date().toISOString() });
});

healthRouter.get('/ready', async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  const { db, readyState } = mongoose.connection;
  if (readyState === 1 && db) {
    try {
      await db.command({ ping: 1 }, { timeoutMS: 1500 });
      res.json({ status: 'ready' });
      return;
    } catch {
      // Driver errors can contain credentials and host details.
    }
  }
  res.status(503).json({ status: 'unavailable' });
});
