import { test, expect, openToday, startWorkout, type Page } from './fixtures.js';
import { drained, offline } from './workout.js';

async function mobileLayouts(page: Page, selector: string) {
  for (const width of [320, 360, 390, 430]) {
    await page.setViewportSize({ width, height: 740 });
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      const fits = await page.locator(selector).evaluate((el) => {
        const rect = el.getBoundingClientRect();
        const controls = Array.from(el.querySelectorAll('button, summary'));
        return (
          document.documentElement.scrollWidth <= innerWidth &&
          rect.left >= 0 &&
          rect.right <= innerWidth &&
          el.scrollWidth <= el.clientWidth &&
          controls.every((control) => {
            const box = control.getBoundingClientRect();
            return box.width >= 44 && box.height >= 44 && box.right <= rect.right;
          })
        );
      });
      expect(fits, `${width}px ${colorScheme}`).toBe(true);
    }
  }
}

test('a routine selected while training settings load opens the requested workout', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2026-12-19T06:00:00Z'));
  const day = page
    .getByRole('navigation', { name: 'Plan day selector' })
    .getByRole('button', { name: 'D1', exact: true });
  await page.route('/api/v1/settings/training', async (route) => {
    await expect(day).toHaveAttribute('aria-pressed', 'true');
    await route.continue();
  });
  await openToday(page);
  await expect(page.getByText('Checking today’s workouts…')).toBeVisible();
  await startWorkout(page);
  await expect(page.getByTestId('exercise-card-incline-db-press')).toBeVisible();
});

test('rest preview follows the rated exercise through browsing, edits and pause', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2026-12-19T06:00:00Z'));
  await openToday(page);
  await startWorkout(page);
  const card = page.getByTestId('exercise-card-wall-handstand');
  await card.getByRole('button', { name: /Add Set/ }).click();
  const seconds = card.getByLabel('Seconds', { exact: true });
  await seconds.fill('20');
  await seconds.blur();
  const rating = card.getByRole('button', { name: '1', exact: true });
  await rating.click();
  const timer = page.getByRole('complementary', { name: 'Rest timer' });
  const summary = timer.locator('summary');
  await expect(summary).toHaveText('Next: Wall Handstand · Set 2 of 3');
  await timer.getByLabel('Pause rest timer').click();
  await timer.getByLabel('+15s').click();
  await summary.press('Enter');
  await expect(timer.getByText('15–30 seconds')).toBeVisible();
  await mobileLayouts(page, 'aside[aria-label="Rest timer"]');
  await expect(timer.getByText('01:45')).toBeVisible();
  await page.getByRole('button', { name: 'Next ›' }).click();
  await expect(page.getByText('Exercise 2 of 9')).toBeVisible();
  await expect(summary).toHaveText('Next: Wall Handstand · Set 2 of 3');
  await page.getByRole('button', { name: '‹ Previous' }).click();
  await seconds.fill('');
  await seconds.blur();
  await expect(summary).toHaveText('Next: Wall Handstand · Set 1 of 3');
  await expect(timer.getByText('01:45')).toBeVisible();
  await drained(page);
  await page.getByLabel('Back to Today').click();
  await expect(summary).toHaveCount(0);
  await page.reload();
  await expect(timer.getByText('01:45')).toBeVisible();
  await expect(summary).toHaveCount(0);
});

test('offline strength targets follow pending sets and stay visible after sync', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.clock.setFixedTime(new Date('2026-12-19T06:00:00Z'));
  await openToday(page);
  await startWorkout(page);
  const card = page.getByTestId('exercise-card-incline-db-press');
  await offline(page);
  const timer = page.getByRole('complementary', { name: 'Rest timer' });
  for (const n of [1, 2]) {
    await card.getByRole('button', { name: /Add Set/ }).click();
    const row = card.getByTestId(/^set-row-/).nth(n - 1);
    for (const [index, value] of ['15', '12'].entries()) {
      const input = row.getByRole('spinbutton').nth(index);
      await input.fill(value);
      await input.blur();
    }
    await row.getByRole('button', { name: '2', exact: true }).click();
    await expect(timer.locator('summary')).toHaveText(`Next: Incline DB Press · Set ${n + 1} of 3`);
  }
  await timer.locator('summary').click();
  await expect(timer.getByText(/12–20 reps/)).toBeVisible();
  await expect(timer.getByText('Suggested: 15 kg per hand')).toBeVisible();
  await expect(timer.getByText('Coach: Aim for 12 reps at this load.')).toBeInViewport();
  await page.screenshot({ path: info.outputPath('strength.png'), scale: 'css' });
  const active = card.getByTestId(/^set-row-/).last();
  const bounds = await active.boundingBox();
  expect(bounds!.y + bounds!.height).toBeLessThanOrEqual((await timer.boundingBox())!.y);
  const header = await page.locator('header.sticky').boundingBox();
  const load = await active.getByLabel('Load (kg)').boundingBox();
  expect(load!.y).toBeGreaterThanOrEqual(header!.y + header!.height);
  await page.context().setOffline(false);
  await drained(page);
  await expect(timer.locator('summary')).toHaveText('Next: Incline DB Press · Set 3 of 3');
  await expect(card.getByTestId(/^set-row-/)).toHaveCount(2);
});

test('rest day shows a saved shift without selecting it or writing a session', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-23T06:00:00Z'));
  await page.route('**/api/v1/sessions?from=2026-12-24&to=2026-12-30', (route) =>
    route.fulfill({
      json: [
        {
          date: '2026-12-24',
          status: 'planned',
          planDayKey: 'D2',
          prescription: {
            program: 'hybrid',
            key: 'D2',
            name: 'Moved lower body',
            kind: 'training',
            items: [
              {
                exercise: 'db-reverse-lunge',
                sets: 2,
                repMin: 8,
                repMax: 15,
                restSec: 90,
                perSide: true,
              },
            ],
          },
        },
      ],
    }),
  );
  await openToday(page);
  const next = page.getByRole('region', { name: 'Next workout' });
  await expect(next.getByText('Next: Moved lower body')).toBeVisible();
  await next.locator('summary').press('Enter');
  await expect(next.getByText(/8–15 reps per side/)).toBeVisible();
  await mobileLayouts(page, 'section[aria-label="Next workout"]');
  await expect(page.getByRole('button', { name: 'D3' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: /Start Workout/ })).toHaveCount(0);
  await page.getByRole('button', { name: /Log Weight & Daily Metrics/ }).click();
  await expect(page.getByRole('heading', { name: 'Health', exact: true })).toBeVisible();
  expect(await (await page.request.get('/api/v1/sessions')).json()).toEqual([]);
});

test('unavailable future sessions leave a planned Sunday-to-Monday preview', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-20T18:29:59Z'));
  await page.route('**/api/v1/sessions?from=2026-12-21&to=2026-12-27', (route) => route.abort());
  const failed = page.waitForEvent('requestfailed', (request) =>
    request.url().endsWith('to=2026-12-27'),
  );
  await openToday(page);
  await failed;
  const next = page.getByRole('region', { name: 'Next workout' });
  await expect(next.getByText('Planned · Mon, Dec 21')).toBeVisible();
  await expect(next.getByText('Next: Upper A')).toBeVisible();
  await next.getByText('Preview workout').click();
  await expect(next.getByText(/3 × 15–30 seconds/)).toBeVisible();
  await page.clock.setFixedTime(new Date('2026-12-20T18:30:00Z'));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(next).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Start Workout/ })).toBeVisible();
});

test('the last recovery weekend offers review without a thirteenth week', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-03-14T06:00:00Z'));
  await openToday(page);
  await page.getByRole('button', { name: /Review training plan/ }).click();
  await expect(page.getByText('Training plan', { exact: true })).toBeVisible();
  await expect(page.getByText('Hybrid · Week 12 of 12')).toBeVisible();
});
