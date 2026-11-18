import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { app } from '../app.js';
import { validateJwtSecretStrength } from '../middleware/auth.js';

describe('Auth API', () => {
  const CORRECT_PASSCODE = 'mypasscode123';
  const WRONG_PASSCODE = 'wrongpasscode';

  beforeAll(() => {
    process.env['JWT_SECRET'] = 'test-jwt-secret-that-is-very-secure-32chars';
    process.env['PASSCODE_HASH'] = bcrypt.hashSync(CORRECT_PASSCODE, 10);
  });

  describe('validateJwtSecretStrength', () => {
    it('throws in production when JWT_SECRET is missing or empty', () => {
      expect(() => validateJwtSecretStrength(undefined, 'production')).toThrow(
        /at least 32 characters/,
      );
      expect(() => validateJwtSecretStrength('', 'production')).toThrow(/at least 32 characters/);
      expect(() => validateJwtSecretStrength('   ', 'production')).toThrow(
        /at least 32 characters/,
      );
    });

    it('throws in production when JWT_SECRET is shorter than 32 characters', () => {
      expect(() => validateJwtSecretStrength('short-secret-16', 'production')).toThrow(
        /at least 32 characters/,
      );
    });

    it('does not throw in production when JWT_SECRET is 32 characters or longer', () => {
      expect(() =>
        validateJwtSecretStrength('this-is-a-valid-secret-with-32ch', 'production'),
      ).not.toThrow();
    });

    it('does not throw in development even if secret is short or unset', () => {
      expect(() => validateJwtSecretStrength('short', 'development')).not.toThrow();
      expect(() => validateJwtSecretStrength(undefined, 'development')).not.toThrow();
    });
  });

  describe('POST /api/v1/auth/login', () => {
    it('returns 200 and sets httpOnly token cookie on correct passcode', async () => {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({ passcode: CORRECT_PASSCODE });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ ok: true });

      const cookies = res.headers['set-cookie'];
      expect(cookies).toBeDefined();
      const tokenCookie = Array.isArray(cookies)
        ? cookies.find((c: string) => c.startsWith('token=') || c.startsWith('token%3D'))
        : cookies;
      expect(tokenCookie).toBeDefined();
      expect(tokenCookie).toMatch(/HttpOnly/i);
      expect(tokenCookie).toMatch(/SameSite=Lax/i);
    });

    it('returns 401 on incorrect passcode', async () => {
      const res = await request(app).post('/api/v1/auth/login').send({ passcode: WRONG_PASSCODE });

      expect(res.status).toBe(401);
      expect(res.body).toHaveProperty('error');
    });

    it('returns 400 when passcode is missing or not a string', async () => {
      const res = await request(app).post('/api/v1/auth/login').send({});

      expect(res.status).toBe(400);
      expect(res.body).toHaveProperty('error');
    });

    it('enforces body size limit of 50kb and rejects oversized payloads with 413', async () => {
      const largePayload = { passcode: 'a'.repeat(60 * 1024) };
      const res = await request(app).post('/api/v1/auth/login').send(largePayload);

      expect(res.status).toBe(413);
    });
  });

  describe('POST /api/v1/auth/logout', () => {
    it('returns 200 and clears token cookie with aligned httpOnly and sameSite', async () => {
      const res = await request(app).post('/api/v1/auth/logout');
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ ok: true });

      const cookies = res.headers['set-cookie'];
      expect(cookies).toBeDefined();
      const tokenCookie = Array.isArray(cookies)
        ? cookies.find((c: string) => c.startsWith('token='))
        : cookies;
      expect(tokenCookie).toMatch(/token=;/);
      expect(tokenCookie).toMatch(/HttpOnly/i);
      expect(tokenCookie).toMatch(/SameSite=Lax/i);
    });
  });
});
