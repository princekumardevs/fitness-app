import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { apiValidation } from '../validation.js';

export const authRouter = Router();

const loginSchema = z.object({
  passcode: z.string().min(1, 'Passcode is required'),
});

authRouter.post('/auth/login', (req, res) => {
  const result = loginSchema.safeParse(req.body, apiValidation);
  if (!result.success) {
    res.status(400).json({ error: result.error.issues[0]?.message ?? 'Invalid input' });
    return;
  }

  const { passcode } = result.data;
  const storedHash = process.env['PASSCODE_HASH'];

  if (!storedHash) {
    res.status(500).json({ error: 'PASSCODE_HASH is not configured' });
    return;
  }

  const matches = bcrypt.compareSync(passcode, storedHash);
  if (!matches) {
    res.status(401).json({ error: 'Invalid passcode' });
    return;
  }

  const secret = process.env['JWT_SECRET'];
  if (!secret) {
    res.status(500).json({ error: 'JWT_SECRET is not configured' });
    return;
  }

  // Issue 30-day token
  const token = jwt.sign({ sub: 'single-user' }, secret, { expiresIn: '30d' });

  res.cookie('token', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 30 * 24 * 60 * 60 * 1000,
  });

  res.status(200).json({ ok: true });
});

authRouter.post('/auth/logout', (_req, res) => {
  res.clearCookie('token', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
  });
  res.status(200).json({ ok: true });
});
