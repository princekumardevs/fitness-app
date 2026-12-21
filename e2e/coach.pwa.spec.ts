import { expect, openToday, test } from './fixtures.js';
import { sampleBlock } from './block-report.js';
import { offline, queue } from './workout.js';

test('Coach opens offline with cached activity and restores chat on reconnect', async ({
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
  await button('History').click();
  await page.getByTestId(`history-session-${last}`).click();
  await expect(button('Edit Workout')).toBeVisible();
  await offline(page);
  await page.reload();
  await button('More').click();
  await button('AI Coach').click();
  await expect(page.getByText(/Partial history · Last seven days: 1 finished/)).toBeVisible();
  await expect(page.getByLabel('Ask Coach')).toBeDisabled();
  await context.setOffline(false);
  await expect(button("Today's briefing")).toBeEnabled();
  await expect(page.getByLabel('Ask Coach')).toBeEnabled();
  await expect(page.getByText(/Partial history/)).toHaveCount(0);
  expect(await queue(page)).toEqual([]);
});
