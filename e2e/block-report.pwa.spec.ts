import { expect, openToday, test } from './fixtures.js';
import { sampleBlock } from './block-report.js';
import { offline, queue } from './workout.js';

test('the unopened report works after offline restart and refreshes all sections on reconnect', async ({
  page,
  context,
}) => {
  const { last } = await sampleBlock(page);
  await page.clock.setFixedTime(new Date('2026-12-10T10:00:00Z'));
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await openToday(page);
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker?.controller?.scriptURL))
    .toMatch(/\/sw\.js$/);
  await button('Health').click();
  await expect(page.getByLabel('Morning weight (kg)')).toHaveValue('70');
  await button('History').click();
  await page.getByTestId(`history-session-${last}`).click();
  await expect(button('Edit Workout')).toBeVisible();
  await offline(page);
  await page.reload();
  await button('More').click();
  await button('Review block').click();
  await expect(page.getByText('Saved Hybrid plan · 12 weeks')).toBeVisible();
  await expect(page.getByText(/Only available workouts and skips/)).toBeVisible();
  await expect(page.locator('.stats dd')).toHaveText(['1', '1', '—']);
  for (const label of ['Strength', 'Skills', 'Weight and measurements', 'Training balance']) {
    await page.getByText(label, { exact: true }).click();
  }
  await expect(page.getByText('Latest: 11 reps · 2026-12-10')).toBeVisible();
  await expect(page.getByText(/Milestone reached|targets met/)).toHaveCount(0);
  await expect(page.getByText(/Cached weigh-ins only/)).toBeVisible();
  await expect(page.getByText('70.00 kg · 1 weigh-in')).toBeVisible();
  await expect(page.getByText(/Reconnect to view measurements/)).toBeVisible();
  await context.setOffline(false);
  await expect(page.locator('.stats dd')).toHaveText(['3', '3', '0']);
  await expect(page.getByText(/Partial history/)).toHaveCount(0);
  await expect(page.getByText('First: 8 reps · 2026-09-23')).toBeVisible();
  await expect(page.getByText('Milestone reached: 30 s')).toBeVisible();
  await expect(page.getByText('72.50 kg · 2 weigh-ins')).toBeVisible();
  await expect(page.getByText('83 cm · 2026-12-10 (-2.0 cm)')).toBeVisible();
  await expect(page.getByText(/targets met/).first()).toBeVisible();
  expect(await queue(page)).toEqual([]);
});
