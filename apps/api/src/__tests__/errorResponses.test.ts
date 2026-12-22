import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterEach, beforeEach, it, vi } from 'vitest';
import { app } from '../app.js';
import { DailyLog } from '../models/DailyLog.js';
import { Measurement } from '../models/Measurement.js';
import { PlanDay } from '../models/PlanDay.js';
import { Session } from '../models/Session.js';
import { SetLog } from '../models/SetLog.js';

const secret = 'synthetic-test-secret-for-error-responses';
const cookie = `token=${jwt.sign({ sub: 'single-user' }, secret)}`;
const fail = () => {
  throw new Error('private database detail');
};

beforeEach(() => {
  vi.stubEnv('JWT_SECRET', secret);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

it.each([
  ['/plan', 'Could not load plan'],
  ['/today', 'Could not load today’s workout'],
  ['/insights/readiness', 'Could not load insights'],
  ['/measurements', 'Failed to fetch measurements'],
])('hides storage exceptions on GET %s', async (path, error) => {
  vi.spyOn(PlanDay, 'find').mockImplementation(fail);
  vi.spyOn(DailyLog, 'find').mockImplementation(fail);
  vi.spyOn(Measurement, 'find').mockImplementation(fail);
  await request(app).get(`/api/v1${path}`).set('Cookie', cookie).expect(500, { error });
});

it('hides storage exceptions on workout and measurement writes', async () => {
  vi.spyOn(Session, 'find').mockImplementation(fail);
  vi.spyOn(Session, 'findOne').mockImplementation(fail);
  vi.spyOn(Measurement, 'findOneAndUpdate').mockImplementation(fail);
  await request(app)
    .post('/api/v1/sessions')
    .set('Cookie', cookie)
    .send({ date: '2025-01-01', planDayKey: 'D1', clientId: 'session' })
    .expect(500, { error: 'Could not save session' });
  await request(app)
    .post('/api/v1/sessions/123456789012345678901234/sets')
    .set('Cookie', cookie)
    .send({ exercise: 'press', setIndex: 1, clientId: 'set' })
    .expect(500, { error: 'Could not save set' });
  await request(app)
    .put('/api/v1/measurements/2025-01-01')
    .set('Cookie', cookie)
    .send({ waist: 80 })
    .expect(500, { error: 'Failed to save measurement' });
});

it('keeps sync conflicts ordered and preserves actionable identity errors', async () => {
  vi.spyOn(Session, 'find').mockImplementation(fail);
  vi.spyOn(SetLog, 'find').mockImplementation(fail);
  const op = {
    action: 'upsert',
    clientId: 'record',
    updatedAt: '2025-01-01T00:00:00Z',
    payload: {},
  };
  await request(app)
    .post('/api/v1/sync')
    .set('Cookie', cookie)
    .send({
      operations: [
        { ...op, id: 'a', entity: 'session' },
        { ...op, id: 'b', entity: 'set' },
        { ...op, id: 'c', entity: 'session', payload: { replacements: [] } },
      ],
    })
    .expect(200, {
      results: [
        { id: 'a', status: 'conflict', error: 'Could not sync session' },
        { id: 'b', status: 'conflict', error: 'Could not sync set' },
        { id: 'c', status: 'conflict', error: 'Use a replacement operation' },
      ],
    });
});

it('rejects malformed JSON without echoing the parser exception or request body', async () => {
  await request(app)
    .post('/api/v1/sync')
    .type('json')
    .send('{"private": invalid}')
    .expect(400, { error: 'Invalid request' });
});

it('keeps authentication configuration details private', async () => {
  vi.stubEnv('PASSCODE_HASH', undefined);
  vi.stubEnv('JWT_SECRET', undefined);
  await request(app)
    .post('/api/v1/auth/login')
    .send({ passcode: 'test' })
    .expect(500, { error: 'Authentication unavailable' });
  await request(app)
    .get('/api/v1/plan')
    .set('Cookie', cookie)
    .expect(500, { error: 'Authentication unavailable' });
});

it('preserves the request size limit status', async () => {
  await request(app)
    .post('/api/v1/sync')
    .send({ data: 'x'.repeat(51 * 1024) })
    .expect(413, { error: 'Request too large' });
});
