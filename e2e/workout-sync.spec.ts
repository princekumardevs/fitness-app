import { expect, openToday, test } from './fixtures.js';
import { drained, logOffline, offline, queue, session } from './workout.js';
import type { api } from '../apps/web/src/api/client.js';

type Batch = Parameters<typeof api.sync>[0];

const sync = '/api/v1/sync';

test('rapid edits survive the delayed acknowledgment of an offline set', async ({
  page,
  context,
}) => {
  const { load, reps, item, sessionId } = await logOffline(page);
  const sent: string[][] = [];
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(sync, async (route) => {
    const response = await route.fetch({ maxRedirects: 0 });
    const batch: Batch = route.request().postDataJSON().operations;
    sent.push(batch.map((op) => op.id));
    await gate;
    await route.fulfill({ response });
  });
  try {
    await context.setOffline(false);
    await expect.poll(() => sent).toEqual([[item.opId]]);
    await reps.fill('11');
    await reps.blur();
    await load.fill('20');
    await load.blur();
    await reps.fill('13');
    await reps.blur();
    await expect
      .poll(() => queue(page))
      .toMatchObject([{ id: item.id, clientId: item.clientId, payload: { reps: 13, load: 20 } }]);
    const [latest] = await queue(page);
    expect(latest!.opId).not.toBe(item.opId);
    release();
    await drained(page);
    expect(sent).toEqual([[item.opId], [latest!.opId]]);
  } finally {
    release();
  }
  expect((await session(page, sessionId)).sets).toMatchObject([
    { clientId: item.clientId, load: 20, reps: 13 },
  ]);
  await expect(load).toHaveValue('20');
  await expect(reps).toHaveValue('13');
});

test('a rejected set survives reload and Retry submits the original operation', async ({
  page,
  context,
}) => {
  const { item, sessionId } = await logOffline(page);
  await page.route(sync, (route) => route.fulfill({ status: 422, json: {} }), { times: 1 });
  await context.setOffline(false);
  const failed = page.getByRole('button', { name: '1 failed sync operations' });
  await expect(failed).toBeVisible();
  await page.reload();
  await failed.click();
  await expect(page.getByText(/HTTP 422/)).toBeVisible();
  expect(await queue(page)).toMatchObject([
    { status: 'failed', opId: item.opId, payload: item.payload },
  ]);
  expect((await session(page, sessionId)).sets).toEqual([]);
  const retry = page.waitForRequest(sync);
  await page.getByRole('button', { name: 'Retry' }).click();
  expect((await retry).postDataJSON().operations).toMatchObject([{ id: item.opId }]);
  await drained(page);
  await expect(failed).toBeHidden();
  expect((await session(page, sessionId)).sets).toMatchObject([
    { clientId: item.clientId, reps: 9, load: 17.5 },
  ]);
});

test('a lost parent acknowledgment retries once before any prefilled sets are sent', async ({
  page,
  context,
}) => {
  await openToday(page);
  await page.getByRole('button', { name: 'History' }).click();
  await page
    .getByRole('button', { name: /Log Past Workout/ })
    .first()
    .click();
  await expect(page.getByRole('checkbox')).toBeChecked();
  await offline(page);
  await page.getByRole('button', { name: 'Save Workout' }).click();
  await expect(page.getByRole('button', { name: 'Save Workout' })).toBeHidden();
  const [parent, ...children] = await queue(page);
  expect(parent).toMatchObject({ entity: 'session', isNew: true });
  expect(children.length).toBeGreaterThan(0);
  for (const child of children) {
    expect(child).toMatchObject({ entity: 'set', payload: { sessionId: parent!.clientId } });
  }

  const batches: Batch[] = [];
  await page.route(sync, async (route) => {
    batches.push(route.request().postDataJSON().operations);
    if (batches.length > 1) return route.continue();
    // Commit on the real test API, then lose that response on the way back.
    const response = await route.fetch({ maxRedirects: 0 });
    expect((await response.json()).results).toEqual([{ id: parent!.opId, status: 'applied' }]);
    await route.fulfill({ status: 503, json: {} });
  });
  await context.setOffline(false);
  await expect.poll(async () => (await queue(page))[0]?.retryCount).toBe(1);
  await drained(page);
  expect(batches.map((batch) => batch.map((op) => op.id))).toEqual([
    [parent!.opId],
    [parent!.opId],
    children.map((child) => child.opId),
  ]);
  const sessions = await (await page.request.get('/api/v1/sessions')).json();
  expect(sessions).toMatchObject([{ clientId: parent!.clientId }]);
  const { sets } = await session(page, sessions[0]._id);
  expect(sets.map((set) => set.clientId).sort()).toEqual(
    children.map((child) => child.clientId).sort(),
  );
  for (const set of sets) expect(set.sessionId).toBe(sessions[0]._id);
});

test('offline session deletion and recycle bin restore keep only the cascaded sets', async ({
  page,
  context,
}) => {
  const { sessionId, item } = await logOffline(page);
  await page
    .getByTestId('exercise-card-incline-db-press')
    .getByRole('button', { name: /Add Set/ })
    .click();
  await expect(page.getByTestId(/^set-row-/)).toHaveCount(2);
  await context.setOffline(false);
  await drained(page);
  const { sets } = await session(page, sessionId);
  expect(sets).toHaveLength(2);
  const retained = sets.find((set) => set.clientId === item.clientId)!;
  await offline(page);
  await page.getByRole('button', { name: 'Delete set' }).last().click();
  await expect(page.getByTestId(/^set-row-/)).toHaveCount(1);
  await context.setOffline(false);
  await drained(page);
  expect((await session(page, sessionId)).sets).toMatchObject([{ _id: retained._id }]);

  await page.getByRole('button', { name: 'History' }).click();
  const card = page.getByTestId('history-session-' + sessionId);
  await card.click();
  await page.getByRole('button', { name: 'Edit Workout' }).click();
  await expect(page.getByRole('button', { name: 'Delete', exact: true })).toBeVisible();
  await offline(page);
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('button', { name: 'Delete Workout' }).click();
  await expect(page.getByText('Workout deletion queued')).toBeVisible();
  expect(await queue(page)).toMatchObject([
    { entity: 'session', clientId: sessionId, action: 'delete' },
  ]);
  await context.setOffline(false);
  await drained(page);
  await expect(card).toBeHidden();
  expect((await page.request.get('/api/v1/sessions/' + sessionId)).status()).toBe(404);
  const deleted = await page.request.get('/api/v1/sessions/' + sessionId + '?includeDeleted=true');
  expect(await deleted.json()).toMatchObject({ deletedAt: expect.any(String), sets: [] });
  await page.getByRole('button', { name: 'Open Recycle Bin' }).click();
  const restore = page.getByRole('button', { name: /Restore .* workout/ });
  await expect(restore).toBeVisible();
  await offline(page);
  await restore.click();
  await expect
    .poll(() => queue(page))
    .toMatchObject([
      { entity: 'session', clientId: sessionId, action: 'upsert', payload: { deletedAt: null } },
    ]);
  await context.setOffline(false);
  await drained(page);
  await expect(restore).toBeHidden();
  await page.getByRole('button', { name: 'Back to History', exact: true }).click();
  await expect(card).toBeVisible();
  expect((await session(page, sessionId)).sets).toMatchObject([
    { _id: retained._id, clientId: item.clientId, load: 17.5, reps: 9 },
  ]);
});

test('two tabs reconnecting together flush a shared set only once with Web Locks', async ({
  page,
  context,
}) => {
  const other = await context.newPage();
  await openToday(other);
  test.skip(!(await other.evaluate(() => !!navigator.locks)), 'Web Locks unavailable');
  const { sessionId, item } = await logOffline(page);
  await expect(other.getByText('Offline', { exact: true })).toBeVisible();
  expect(await queue(other)).toEqual([item]);
  const batches: Batch[] = [];
  context.on('request', (request) => {
    if (request.url().endsWith('/api/v1/sync')) batches.push(request.postDataJSON().operations);
  });
  // Hold the shared lock until both managers have tried to acquire it.
  const lock = 'FitnessAppDB:sync';
  await other.evaluate(
    (name) =>
      new Promise<void>((ready) => {
        void navigator.locks.request(
          name,
          () =>
            new Promise<void>((release) => {
              window.addEventListener('unlock', () => release(), { once: true });
              ready();
            }),
        );
      }),
    lock,
  );
  try {
    await context.setOffline(false);
    await expect
      .poll(() =>
        page.evaluate(
          async (name) =>
            (await navigator.locks.query()).pending?.filter((entry) => entry.name === name).length,
          lock,
        ),
      )
      .toBe(2);
  } finally {
    await other.evaluate(() => window.dispatchEvent(new Event('unlock')));
  }
  await Promise.all([drained(page), drained(other)]);
  expect(batches).toMatchObject([[{ id: item.opId }]]);
  expect((await session(page, sessionId)).sets).toMatchObject([
    { clientId: item.clientId, reps: 9 },
  ]);
});
