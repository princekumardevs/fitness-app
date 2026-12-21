import { expect, openToday, test } from './fixtures.js';
import { previousPress } from './equipment.js';
import { offline, queue } from './workout.js';

test('offline Progress labels incomplete history after a restart and refreshes on reconnect', async ({
  page,
  context,
}) => {
  await page.clock.setFixedTime(new Date('2026-12-11T06:00:00Z'));
  await previousPress(page);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await openToday(page);
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker?.controller?.scriptURL))
    .toMatch(/\/sw\.js$/);
  await button('History').click();
  await page.locator('[data-testid^=history-session-]').first().click();
  await expect(button('Edit Workout')).toBeVisible();
  await offline(page);
  await page.reload();
  await button('Progress').click();
  await button('Activity').click();
  await expect(page.getByText(/Partial history/)).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Known: 1 training day · 1 session' }),
  ).toBeVisible();
  await page.getByRole('button', { name: /Week of .*Dec 7/ }).click();
  await page.getByRole('button', { name: /2026-12-10 · 1 session/ }).click();
  await expect(page.getByText('Workouts on 2026-12-10')).toBeVisible({ timeout: 10000 });
  await expect(page.getByRole('button', { name: /D1 · completed/ })).toBeVisible();
  await button('Progress').click();
  await button('Volume').click();
  await expect(page.getByText(/Partial history/)).toBeVisible();
  await expect(page.getByText(/below minimum/i)).toHaveCount(0);
  await context.setOffline(false);
  await expect(page.getByText(/Partial history/)).toHaveCount(0);
  await button('Map').click();
  await expect(page.getByText('Incline DB Press × 3')).toBeVisible();
  expect(await queue(page)).toEqual([]);
});
