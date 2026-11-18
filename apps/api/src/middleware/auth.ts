import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';

/**
 * Validates that JWT_SECRET exists and meets the minimum length requirements in production.
 * Refuses startup if secret is missing or too weak (< 32 characters) in production.
 */
export function validateJwtSecretStrength(secret?: string, nodeEnv?: string): void {
  if (nodeEnv === 'production') {
    if (!secret || secret.trim().length < 32) {
      throw new Error('JWT_SECRET must be configured with at least 32 characters in production');
    }
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const token =
    req.cookies?.['token'] ??
    (req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null);

  if (!token) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  const secret = process.env['JWT_SECRET'];
  if (!secret) {
    res.status(500).json({ error: 'JWT_SECRET is not configured' });
    return;
  }

  try {
    jwt.verify(token, secret);
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
}
