import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { app } from '../app.js';

describe('Auth API', () => {
  const CORRECT_PASSCODE = 'mypasscode123';
  const WRONG_PASSCODE = 'wrongpasscode';

  beforeAll(() => {
    process.env['JWT_SECRET'] = 'test-jwt-secret-that-is-very-secure-32chars';
    process.env['PASSCODE_HASH'] = bcrypt.hashSync(CORRECT_PASSCODE, 10);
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
    });

    it('returns 401 on incorrect passcode', async () => {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({ passcode: WRONG_PASSCODE });

      expect(res.status).toBe(401);
      expect(res.body).toHaveProperty('error');
    });

    it('returns 400 when passcode is missing or not a string', async () => {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({});

      expect(res.status).toBe(400);
      expect(res.body).toHaveProperty('error');
    });
  });

  describe('POST /api/v1/auth/logout', () => {
    it('returns 200 and clears token cookie', async () => {
      const res = await request(app).post('/api/v1/auth/logout');
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ ok: true });

      const cookies = res.headers['set-cookie'];
      expect(cookies).toBeDefined();
      const tokenCookie = Array.isArray(cookies)
        ? cookies.find((c: string) => c.startsWith('token='))
        : cookies;
      expect(tokenCookie).toMatch(/token=;/);
    });
  });
});
