import { expect, test, openToday, startWorkout } from './fixtures.js';
import { equipmentPath, previousPress, setupHome } from './equipment.js';
import { drained, queue } from './workout.js';

test('confirmed profiles constrain the card, first working row and timer on small screens', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2026-12-19T06:00:00Z'));
  await previousPress(page);
  await openToday(page);
  await setupHome(page);
  const form = page.locator('form').filter({ hasText: 'Save and use Home' });
  async function layouts(target: typeof form) {
    for (const width of [320, 360, 390, 430]) {
      await page.setViewportSize({ width, height: 660 });
      for (const colorScheme of ['dark', 'light'] as const) {
        await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
        expect(
          await target.evaluate(
            (el) =>
              el.scrollWidth <= el.clientWidth &&
              document.documentElement.scrollWidth <= innerWidth &&
              Array.from(
                el.querySelectorAll(
                  'input:not([type=checkbox]),select,button,label:has(input[type=checkbox])',
                ),
              ).every(
                (control) =>
                  control.getBoundingClientRect().height >= 44 &&
                  control.getBoundingClientRect().width >= 44,
              ),
          ),
        ).toBe(true);
      }
    }
  }
  await layouts(form);
  await page.getByRole('button', { name: 'Save and use Home' }).click();
  await expect(page.getByText('Equipment · Home', { exact: true })).toBeVisible();
  const saved = await (await page.request.get(equipmentPath)).json();
  expect(saved.settings.Home.perHand).toEqual([5, 5.6, 10, 15]);
  await page.getByRole('button', { name: 'Set up Park' }).click();
  await page.getByRole('button', { name: 'Save and use Park' }).click();
  await expect(page.getByText('Equipment · Park', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Use Home' }).click();
  await expect(page.getByText('Equipment · Home', { exact: true })).toBeVisible();
  expect(await (await page.request.get('/api/v1/settings/block')).json()).toBeNull();
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await startWorkout(page);
  const card = page.getByTestId('exercise-card-incline-db-press');
  await expect(card.getByText(/15 kg per hand × 12 reps/)).toBeVisible();
  await card.getByText('Preview warm-up').click();
  await layouts(card.locator('details'));
  expect(await queue(page)).toEqual([]);
  await card.getByRole('button', { name: /Add Set/ }).click();
  await expect(card.getByText('Preview warm-up')).toHaveCount(0);
  await expect(card.getByLabel('Load (kg)')).toHaveValue('15');
  await card.getByLabel('Reps').fill('12');
  await card.getByLabel('Reps').blur();
  await card.getByRole('button', { name: '2', exact: true }).click();
  await drained(page);
  const timer = page.getByRole('complementary', { name: 'Rest timer' });
  await timer.getByText(/Next: Incline DB Press/).click();
  const suggestion = card.locator('p').filter({ hasText: 'Suggested:' });
  await expect(suggestion).toContainText('15 kg per hand × 12–20 reps');
  await expect(timer.getByText(/Suggested:/)).toHaveText(await suggestion.innerText());
  await expect(timer.getByText(/Last time/)).toHaveCount(0);
});

test('offline settings survive a competing remote update until the user resolves the conflict', async ({
  page,
  context,
}) => {
  await openToday(page);
  await setupHome(page);
  await context.setOffline(true);
  await expect(page.getByText('Offline', { exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Save and use Home' }).click();
  await expect(page.getByText(/Waiting to sync/)).toBeVisible();
  expect(await queue(page)).toEqual([]);
  const park = {
    perHand: [],
    total: [],
    added: [5],
    bench: false,
    pullUpBar: true,
    parallelBars: true,
  };
  const result = await page.request.put(equipmentPath, {
    data: { revision: 0, settings: { active: 'Park', Park: park, Home: null } },
  });
  expect(result.ok()).toBe(true);
  await context.setOffline(false);
  await expect(page.getByText(/Equipment changed elsewhere/)).toBeVisible();
  await page.getByRole('button', { name: 'Use server copy' }).click();
  await expect(page.getByText('Equipment · Park', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Reset equipment' }).click();
  await page.getByRole('button', { name: 'Clear both profiles' }).click();
  await expect(page.getByText('Equipment · Default', { exact: true })).toBeVisible();
  expect(await (await page.request.get(equipmentPath)).json()).toEqual({
    revision: 2,
    settings: { Home: null, Park: null, active: null },
  });
});
