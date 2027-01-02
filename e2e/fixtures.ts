import { app } from '../apps/api/src/app.js';
import { test as base, expect, type Page } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { once } from 'node:events';
import { resolve } from 'node:path';
import bcrypt from 'bcryptjs';
import express from 'express';
import { MongoMemoryReplSet, MongoMemoryServer } from 'mongodb-memory-server';
import { createServer as createViteServer } from 'vite';
import { mongoose } from '../apps/api/src/db.js';
import { initializePlan } from '../apps/api/src/seed/seedPlan.js';

export { expect, type Page };

async function listen(server: Server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing loopback port');
  return `http://127.0.0.1:${address.port}`;
}

type Stack = { origin: string; passcode: string };

export const test = base.extend<object, { stack: Stack; transactions: boolean }>({
  transactions: [false, { scope: 'worker', option: true }],
  stack: [
    async ({ browser: _browser, transactions }, provide, workerInfo) => {
      const root = process.cwd();
      const passcode = randomBytes(16).toString('hex');
      Object.assign(process.env, {
        NODE_ENV: 'test',
        JWT_SECRET: randomBytes(32).toString('hex'),
        PASSCODE_HASH: bcrypt.hashSync(passcode, 4),
      });
      const binary = {
        version: '7.0.24',
        downloadDir: resolve(root, 'node_modules/.cache/mongodb-memory-server'),
      };
      const mongo = transactions
        ? new MongoMemoryReplSet({
            binary,
            replSet: { name: 'fittrack', count: 1, ip: '127.0.0.1', storageEngine: 'wiredTiger' },
          })
        : new MongoMemoryServer({ instance: { ip: '127.0.0.1' }, binary });
      const api = express();
      const backend = createServer(api);
      const frontend = createServer();
      let vite: Awaited<ReturnType<typeof createViteServer>> | undefined;
      try {
        await mongo.start().catch(() => {
          throw new Error('Disposable MongoDB startup failed');
        });
        const uri = mongo.getUri('fittrack_e2e');
        if (!/^mongodb:\/\/127\.0\.0\.1:\d+\/fittrack_e2e(?:\?replicaSet=fittrack)?$/.test(uri))
          throw new Error('Unsafe MongoDB target');
        await mongoose.connect(uri).catch(() => {
          throw new Error('Disposable database connection failed');
        });

        // Intercept both AI entry points before loading any provider configuration.
        api.post('/api/v1/log/parse', (_req, res) => res.json({ sets: [], warnings: [] }));
        api.post('/api/v1/coach/chat', (_req, res) =>
          res.type('text/event-stream').end('event: done\ndata: {}\n\n'),
        );
        api.use(app);
        if (workerInfo.project.use.serviceWorkers === 'allow') {
          const site = express();
          // A service worker can bypass browser routing. Constrain both the
          // document and worker scripts to this disposable origin.
          site.use((req, res, next) => {
            if (req.path.startsWith('/api/')) return api(req, res, next);
            res.setHeader(
              'Content-Security-Policy',
              "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:",
            );
            next();
          });
          site.use(express.static(resolve(root, 'test-results/pwa/site')));
          frontend.on('request', site);
          await provide({ origin: await listen(frontend), passcode });
          return;
        }
        const target = await listen(backend);
        // Tailwind resolves the app's content globs from the working directory.
        process.chdir(resolve(root, 'apps/web'));
        vite = await createViteServer({
          cacheDir: resolve(workerInfo.project.outputDir, 'vite-' + workerInfo.workerIndex),
          configFile: false,
          envFile: false,
          logLevel: 'error',
          esbuild: { jsx: 'automatic' },
          server: {
            middlewareMode: true,
            hmr: false,
            ws: false,
            watch: null,
            proxy: { '/api': { target } },
          },
        });
        frontend.on('request', vite.middlewares);
        const origin = await listen(frontend);
        await provide({ origin, passcode });
      } finally {
        process.chdir(root);
        const closed = [frontend, backend].map(async (server) => {
          if (!server.listening) return;
          const done = once(server, 'close');
          server.close();
          server.closeAllConnections();
          await done;
        });
        try {
          await Promise.all([...closed, vite?.close()]);
        } finally {
          await mongoose.disconnect().finally(() => mongo.stop());
        }
      }
    },
    { scope: 'worker', timeout: 120000 },
  ],
  baseURL: async ({ stack }, provide) => {
    await provide(stack.origin);
  },
  context: async ({ context, stack, transactions }, provide) => {
    for (const collection of Object.values(mongoose.connection.collections)) {
      await collection.deleteMany({});
    }
    // These collections use the native driver, outside Mongoose's model registry.
    await mongoose.connection.db!.collection('equipment').deleteMany({});
    if (transactions) await mongoose.connection.db!.collection('nutritiondecisions').deleteMany({});
    await initializePlan();
    await context.routeWebSocket(/.*/, (socket) => socket.close());
    await context.route('**/*', (route) =>
      new URL(route.request().url()).origin === stack.origin ? route.continue() : route.abort(),
    );
    const response = await context.request.post('/api/v1/auth/login', {
      data: { passcode: stack.passcode },
      maxRedirects: 0,
    });
    expect(response.status()).toBe(200);
    await provide(context);
  },
});

export async function openToday(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Plan day selector' })).toBeVisible();
}

export async function startWorkout(page: Page, day = 'D1') {
  await page
    .getByRole('navigation', { name: 'Plan day selector' })
    .getByRole('button', { name: day, exact: true })
    .click();
  const preview = page.getByText(/Use this routine today/);
  const start = page.getByRole('button', { name: /Start Workout|Train Anyway/ });
  // The day selector is interactive before Today finishes loading the routine.
  await expect(preview.or(start).first()).toBeVisible();
  if (await preview.isVisible()) await preview.click();
  await start.click();
  await expect(page.getByText(/Quick Log with AI/)).toBeVisible();
}
