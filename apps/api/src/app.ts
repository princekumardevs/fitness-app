import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import express from 'express';
import compression from 'compression';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { healthRouter } from './routes/health.js';
import { authRouter } from './routes/auth.js';
import { planRouter } from './routes/plan.js';
import { equipmentRouter } from './routes/equipment.js';
import { todayRouter } from './routes/today.js';
import { sessionsRouter } from './routes/sessions.js';
import { setsRouter } from './routes/sets.js';
import { nutritionRouter } from './routes/nutrition.js';
import { dailyRouter } from './routes/daily.js';
import { insightsRouter } from './routes/insights.js';
import { syncRouter } from './routes/sync.js';
import { logParserRouter } from './routes/logParser.js';
import { measurementsRouter } from './routes/measurements.js';
import { exportRouter } from './routes/export.js';
import { coachRouter } from './routes/coach.js';
import { lifeosRouter } from './routes/lifeos.js';

export const app = express();

// Trust first proxy hop (e.g. Render, reverse proxy) for accurate client IP in rate limiters
app.set('trust proxy', 1);

// Gzip / Brotli compression for high performance responses
app.use(compression());

// Security headers
app.use(helmet());

// Server-to-server only. Reject bodies and unsupported methods before CORS and parsers.
app.use('/api/v1', lifeosRouter);

// CORS configuration
const allowedOrigins = process.env['CORS_ORIGIN']
  ? process.env['CORS_ORIGIN'].split(',').map((o) => o.trim())
  : ['http://localhost:5173'];

app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
  }),
);

// Explicit body size limits to prevent abuse
app.use(express.json({ limit: '50kb' }));
app.use(express.urlencoded({ extended: true, limit: '50kb' }));
app.use(cookieParser());

// Rate limiting on auth endpoints (skipped in tests)
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5, // 5 requests per window
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env['NODE_ENV'] === 'test',
  message: { error: 'Too many login attempts, please try again later' },
});

app.use('/api/v1/auth/login', authLimiter);

// API v1 routes
app.use('/api/v1', healthRouter);
app.use('/api/v1', authRouter);
app.use('/api/v1', planRouter);
app.use('/api/v1', equipmentRouter);
app.use('/api/v1', todayRouter);
app.use('/api/v1', sessionsRouter);
app.use('/api/v1', setsRouter);
app.use('/api/v1', dailyRouter);
app.use('/api/v1', nutritionRouter);
app.use('/api/v1', insightsRouter);
app.use('/api/v1', syncRouter);
app.use('/api/v1', logParserRouter);
app.use('/api/v1', measurementsRouter);
app.use('/api/v1', exportRouter);
app.use('/api/v1', coachRouter);

// Express's default error page can include parser details and stack traces.
const apiErrorHandler: express.ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) return next(err);
  const status = err?.status ?? err?.statusCode;
  if (Number.isInteger(status) && status >= 400 && status < 500) {
    res.status(status).json({ error: status === 413 ? 'Request too large' : 'Invalid request' });
    return;
  }
  res.status(500).json({ error: 'Internal server error' });
};
app.use('/api/v1', apiErrorHandler);

// Serve frontend in production / single-service deployment if built
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const webDistPath = path.resolve(__dirname, '../../web/dist');

if (fs.existsSync(webDistPath)) {
  app.use(express.static(webDistPath));
  app.get('*', (req, res, next) => {
    if (
      req.path.startsWith('/api') ||
      req.path.startsWith('/assets/') ||
      req.path.startsWith('/fonts/')
    ) {
      return next();
    }
    res.sendFile(path.join(webDistPath, 'index.html'));
  });
}

// 404 fallback for unmatched API endpoints
app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});
