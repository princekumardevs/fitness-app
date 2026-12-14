import { expect, openToday, startWorkout, test, type Page } from './fixtures.js';
import { drained, logFromToday, offline, queue, session } from './workout.js';

async function controlledPage(page: Page) {
  await openToday(page);
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker?.controller?.scriptURL), {
      timeout: 10000,
    })
    .toMatch(/\/sw\.js$/);
}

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
  await reopened.getByRole('button', { name: 'Weight', exact: true }).click();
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
