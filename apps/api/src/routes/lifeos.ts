import { createHash, timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { loadLifeosSummary } from '../services/lifeosSummary.js';

export const lifeosRouter = Router();

const limit = rateLimit({
  windowMs: 60_000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests' },
});

lifeosRouter.all(
  '/integrations/lifeos/summary',
  (_req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    next();
  },
  limit,
  async (req, res) => {
    if (req.method !== 'GET') {
      return res.set('Allow', 'GET').status(405).json({ error: 'Method not allowed' });
    }
    const expected = process.env.LIFEOS_INTEGRATION_TOKEN_SHA256;
    if (!expected || !/^[a-f0-9]{64}$/i.test(expected)) {
      return res.status(503).json({ error: 'Summary unavailable' });
    }
    const token = /^Bearer ([a-f0-9]{64})$/i.exec(req.headers.authorization ?? '')?.[1];
    if (
      !token ||
      req.headersDistinct.authorization?.length !== 1 ||
      !timingSafeEqual(createHash('sha256').update(token).digest(), Buffer.from(expected, 'hex'))
    ) {
      return res.set('WWW-Authenticate', 'Bearer').status(401).json({ error: 'Unauthorized' });
    }
    if (
      req.originalUrl.includes('?') ||
      req.headers['transfer-encoding'] ||
      (req.headers['content-length'] ?? '0') !== '0'
    ) {
      return res.status(400).json({ error: 'Invalid request' });
    }
    try {
      return res.json(await loadLifeosSummary());
    } catch {
      return res.status(503).json({ error: 'Summary unavailable' });
    }
  },
);
