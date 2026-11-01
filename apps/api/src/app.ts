import express from 'express';
import { healthRouter } from './routes/health.js';

export const app = express();

app.use(express.json());

// API v1 routes
app.use('/api/v1', healthRouter);

// 404 fallback
app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

