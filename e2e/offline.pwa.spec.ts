import { expect, openToday, startWorkout, test, type Page } from './fixtures.js';
import { drained, logFromToday, offline, queue, session } from './workout.js';
import { equipmentPath, previousPress, setupHome } from './equipment.js';
import { hybridDays, hybridTraining } from '@fitness-app/shared';

async function controlledPage(page: Page) {
  await openToday(page);
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker?.controller?.scriptURL), {
      timeout: 10000,
    })
    .toMatch(/\/sw\.js$/);
}

test('offline profiles and editable warm-ups resume and replay once without advancing work', async ({
  page,
  context,
}) => {
  await page.clock.setFixedTime(new Date('2026-12-19T06:00:00Z'));
  await previousPress(page);
  const response = await page.request.post('/api/v1/sessions', {
    data: {
      date: '2026-12-19',
      startedAt: '2026-12-19T06:00:00Z',
      planDayKey: 'D1',
      prescription: hybridDays(hybridTraining, hybridTraining.start)[0],
    },
  });
  expect(response.ok()).toBe(true);
  const active = await response.json();
  await controlledPage(page);
  await page.getByRole('button', { name: 'Resume Workout' }).click();
  await expect(page.getByText('Quick Log with AI')).toBeVisible();
  await page.getByLabel('Back to Today').click();
  await setupHome(page);
  await context.setOffline(true);
  await expect(page.getByText('Offline', { exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Save and use Home' }).click();
  await expect(page.getByText(/Waiting to sync/)).toBeVisible();
  async function resume() {
    await page.reload();
    await expect(page.getByText('Offline', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'D1', exact: true }).click();
    await page.getByRole('button', { name: 'Resume Workout' }).click();
    await page.getByText('Preview warm-up').click();
  }
  await resume();
  await page.getByLabel('Warm-up 1 kg per hand').selectOption('5.6');
  await page.getByLabel('Warm-up 1 reps').fill('7');
  expect(await queue(page)).toEqual([]);
  await page.getByRole('button', { name: 'Log warm-up 1' }).evaluate((button) => {
    (button as HTMLButtonElement).click();
    (button as HTMLButtonElement).click();
  });
  await expect(page.getByRole('button', { name: 'Log warm-up 2' })).toBeVisible();
  expect(await queue(page)).toHaveLength(1);
  await resume();
  await expect(page.getByRole('button', { name: 'Log warm-up 1' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Log warm-up 2' }).click();
  await expect(page.getByText('Preview warm-up')).toHaveCount(0);
  expect(await queue(page)).toHaveLength(2);
  await expect(page.getByText('0/27 sets', { exact: false })).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'Rest timer' })).toHaveCount(0);
  await context.setOffline(false);
  await drained(page);
  await expect
    .poll(async () => (await (await page.request.get(equipmentPath)).json()).settings.active)
    .toBe('Home');
  expect((await session(page, active._id)).sets).toMatchObject([
    { setIndex: 1, isWarmup: true, load: 5.6, reps: 7 },
    { setIndex: 2, isWarmup: true, load: 10, reps: 5 },
  ]);
  const card = page.getByTestId('exercise-card-incline-db-press');
  await card.getByRole('button', { name: /Add Set/ }).click();
  await expect(card.getByLabel('Load (kg)').last()).toHaveValue('15');
  await expect(card.getByLabel('Reps', { exact: true }).last()).toHaveValue('');
});

test('offline recovery day keeps the planned preview and restores only the timer', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2026-12-20T06:00:00Z'));
  await controlledPage(page);
  await expect(page.getByText('Next: Upper A')).toBeVisible();
  await page.evaluate(() => localStorage.setItem('rest_timer_ends_at', 'paused:65000'));
  await offline(page);
  await page.reload();
  const timer = page.getByRole('complementary', { name: 'Rest timer' });
  await expect(timer.getByText('01:05')).toBeVisible();
  await expect(timer.getByText(/Next:/)).toHaveCount(0);
  const preview = page.getByRole('region', { name: 'Next workout' });
  await expect(preview.getByText('Planned · Mon, Dec 21')).toBeVisible();
  await preview.getByText('Preview workout').click();
  await expect(preview.getByText('Wall Handstand', { exact: true })).toBeVisible();
  expect(await queue(page)).toEqual([]);
});

test('offline restart recovers an existing workout on reconnect with an empty queue', async ({
  page,
  context,
}) => {
  await controlledPage(page);
  await startWorkout(page);
  await offline(page);
  await page.reload();
  await expect(page.getByText('Offline', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'D1', exact: true }).click();
  expect(await queue(page)).toEqual([]);
  await context.setOffline(false);
  await page.getByRole('button', { name: 'Resume Workout' }).click();
  await expect(page.getByText(/Quick Log with AI/)).toBeVisible();
});

test('an offline set copy survives reload and reconnect exactly once', async ({
  page,
  context,
}) => {
  await controlledPage(page);
  const { item, sessionId } = await logFromToday(page);
  const source = page.getByTestId('set-row-' + item.clientId);
  await source.getByRole('button', { name: '2', exact: true }).click();
  await source.getByRole('button', { name: 'Copy set' }).click();
  const dialog = page.getByRole('dialog', { name: 'Copy set 1' });
  await expect(dialog.getByLabel('kg per hand')).toHaveValue('17.5');
  await expect(dialog.getByLabel('Reps')).toHaveValue('9');
  await expect(dialog.getByRole('button', { name: 'Log set' })).toBeDisabled();
  await dialog.getByLabel('kg per hand').fill('12.5');
  await dialog.getByLabel('Reps').fill('10');
  await dialog.getByRole('button', { name: '0', exact: true }).click();
  expect(await queue(page)).toHaveLength(1);
  await dialog.getByRole('button', { name: 'Log set' }).click();
  await expect(dialog).toBeHidden();
  const pending = await queue(page);
  expect(pending).toMatchObject([
    { clientId: item.clientId, payload: { setIndex: 1, load: 17.5, reps: 9, rir: 2 } },
    {
      isNew: true,
      payload: { sessionId, setIndex: 2, load: 12.5, loadUnit: 'perHand', reps: 10, rir: 0 },
    },
  ]);
  const copy = pending[1]!;
  expect(copy.clientId).not.toBe(item.clientId);
  expect(copy.opId).not.toBe(copy.clientId);
  await page.reload();
  await expect(page.getByText('Offline', { exact: true })).toBeVisible();
  expect(await queue(page)).toEqual(pending);
  await page.getByRole('button', { name: 'D1', exact: true }).click();
  await page.getByRole('button', { name: 'Resume Workout' }).click();
  const copied = page.getByTestId('set-row-' + copy.clientId);
  await expect(copied.getByLabel('Reps')).toHaveValue('10');
  await copied.getByLabel('Reps').fill('11');
  await copied.getByLabel('Reps').blur();
  await expect
    .poll(() => queue(page))
    .toMatchObject([
      { clientId: item.clientId, payload: { reps: 9 } },
      { clientId: copy.clientId, payload: { reps: 11 } },
    ]);
  await context.setOffline(false);
  await drained(page);
  expect((await session(page, sessionId)).sets).toMatchObject([
    { clientId: item.clientId, setIndex: 1, load: 17.5, reps: 9, rir: 2 },
    { clientId: copy.clientId, setIndex: 2, loadUnit: 'perHand', load: 12.5, reps: 11, rir: 0 },
  ]);
  await expect(page.getByTestId(/^set-row-/)).toHaveCount(2);
});

test('an offline improvement stays session-only and never replays on restart or sync', async ({
  page,
  context,
}) => {
  await controlledPage(page);
  const { item } = await logFromToday(page);
  const source = page.getByTestId('set-row-' + item.clientId);
  await source.getByRole('button', { name: '0', exact: true }).click();
  await source.getByLabel('Copy set').click();
  const draft = page.getByRole('dialog', { name: 'Copy set 1' });
  await draft.getByLabel('Reps').fill('10');
  await draft.getByRole('button', { name: '1', exact: true }).click();
  await draft.getByRole('button', { name: 'Log set' }).click();
  await expect(page.getByTestId('set-record')).toHaveText(
    'Best this session at 17.5 kg per hand: 10 reps · previous best 9',
  );
  await page.reload();
  await expect(page.getByText('Offline', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'D1', exact: true }).click();
  await page.getByRole('button', { name: 'Resume Workout' }).click();
  await expect(page.getByTestId(/^set-row-/)).toHaveCount(2);
  await expect(page.getByTestId('set-record')).toHaveCount(0);
  await context.setOffline(false);
  await drained(page);
  await expect(page.getByTestId('set-record')).toHaveCount(0);
});

test('production precache boots offline after reload and a new page preserves the workout', async ({
  page,
  context,
  browserName,
}) => {
  await controlledPage(page);
  const paths = await page.evaluate(async () => {
    const keys = await caches.keys();
    const requests = await Promise.all(keys.map(async (key) => (await caches.open(key)).keys()));
    return requests.flat().map((request) => new URL(request.url).pathname);
  });
  expect(paths).toEqual(
    expect.arrayContaining([
      '/index.html',
      expect.stringMatching(/^\/assets\/index-.*\.js$/),
      expect.stringMatching(/^\/assets\/.*\.css$/),
      expect.stringMatching(/DailyView-.*\.js$/),
      '/fonts/Geist-Variable.woff2',
    ]),
  );
  expect(paths.some((path) => path.startsWith('/api/'))).toBe(false);

  const { item, sessionId } = await logFromToday(page);
  const reload = await page.reload();
  expect(reload?.ok()).toBe(true);
  if (browserName === 'chromium') expect(reload?.fromServiceWorker()).toBe(true);
  await expect(page.getByText('Offline', { exact: true })).toBeVisible();
  expect(await queue(page)).toEqual([item]);

  await page.close();
  const reopened = await context.newPage();
  await openToday(reopened);
  await expect(reopened.getByText('Offline', { exact: true })).toBeVisible();
  expect(await queue(reopened)).toEqual([item]);
  // This lazy chunk was never requested by the online page.
  await reopened.getByRole('button', { name: 'Health', exact: true }).click();
  await expect(reopened.getByText('Daily Metrics', { exact: true })).toBeVisible();
  await context.setOffline(false);
  await drained(reopened);
  expect((await session(reopened, sessionId)).sets).toMatchObject([
    { clientId: item.clientId, load: 17.5, reps: 9 },
  ]);
  await reopened.getByRole('button', { name: 'Today', exact: true }).click();
  await reopened.getByRole('button', { name: 'D1', exact: true }).click();
  await reopened.getByRole('button', { name: 'Resume Workout' }).click();
  await expect(
    reopened.getByTestId('set-row-' + item.clientId).locator('input[inputmode="numeric"]'),
  ).toHaveValue('9');
});

test('durable finish survives offline restart before ordered replay', async ({ page, context }) => {
  await controlledPage(page);
  const { item, sessionId } = await logFromToday(page);
  await page.locator('header button:has-text("Finish")').click();
  await page.getByRole('button', { name: 'Save & Finish' }).click();
  await expect.poll(async () => (await queue(page)).length).toBe(2);
  const saved = await queue(page);
  expect(saved[1]?.payload).toMatchObject({
    status: 'completed',
    finishedAt: expect.any(String),
    fatigue: 3,
  });
  await page.reload();
  await expect(page.getByText('Offline', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('rest_timer_ends_at'))).toBeNull();
  await expect(page.getByRole('button', { name: /Resume Workout/ })).toHaveCount(0);
  expect(await queue(page)).toEqual(saved);
  await context.setOffline(false);
  await drained(page);
  expect(await session(page, sessionId)).toMatchObject({
    ...saved[1]!.payload,
    sets: [{ clientId: item.clientId, reps: 9 }],
  });
});

test('built app downloads both dated exports at 360 px', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await controlledPage(page);
  await page.getByRole('button', { name: 'Health', exact: true }).click();
  await expect(page.getByText('Daily Metrics', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Next Day' })).toBeDisabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.getByText('Data & backups').click();
  for (const format of ['JSON', 'CSV']) {
    const wait = page.waitForEvent('download');
    await page.getByRole('link', { name: 'Export ' + format }).click();
    const file = await wait;
    expect(file.suggestedFilename()).toMatch(/^fittrack-export-\d{4}-\d{2}-\d{2}\.(csv|json)$/);
    const chunks = [];
    for await (const chunk of await file.createReadStream()) chunks.push(chunk);
    const content = Buffer.concat(chunks).toString();
    if (format === 'JSON')
      expect(JSON.parse(content)).toMatchObject({
        sets: expect.any(Array),
        sessions: expect.any(Array),
      });
    else expect(content).toContain('FITTRACK WORKOUT SETS');
  }
});
