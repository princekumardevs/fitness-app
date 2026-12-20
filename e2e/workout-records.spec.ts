import { test, expect, openToday, startWorkout, type Page } from './fixtures.js';
import { drained, offline } from './workout.js';

async function prior(page: Page, date: string, reps: number) {
  const workout = await page.request.post('/api/v1/sessions', {
    data: { date, planDayKey: 'D1', status: 'completed', clientId: `prior-${date}` },
  });
  expect(workout.ok()).toBe(true);
  const { _id } = await workout.json();
  const set = await page.request.post(`/api/v1/sessions/${_id}/sets`, {
    data: {
      exercise: 'incline-db-press',
      setIndex: 1,
      load: 15,
      loadUnit: 'perHand',
      reps,
      rir: 2,
      isWarmup: false,
      clientId: `press-${date}`,
      updatedAt: new Date().toISOString(),
    },
  });
  expect(set.ok()).toBe(true);
}

test('records follow confirmed sets, offline copies, corrections and Finish without sync replay', async ({
  page,
  context,
}) => {
  await page.clock.setFixedTime(new Date('2026-12-19T06:00:00Z'));
  await page.setViewportSize({ width: 320, height: 640 });
  await prior(page, '2026-12-07', 13);
  await prior(page, '2026-12-14', 10);
  // Keep the synthetic start and the browser on the same IST date for Resume.
  await page.route('/api/v1/sessions', (route) => {
    const request = route.request();
    if (request.method() !== 'POST') return route.continue();
    return route.continue({
      postData: JSON.stringify({
        ...request.postDataJSON(),
        startedAt: '2026-12-19T06:00:00Z',
      }),
    });
  });
  let downloads = 0;
  page.on('request', (request) => {
    if (request.url().endsWith('/insights/lifts?exercise=incline-db-press')) downloads++;
  });
  await openToday(page);
  await startWorkout(page);
  const card = page.getByTestId('exercise-card-incline-db-press');
  await card.getByRole('button', { name: /Add Set/ }).click();
  const rows = card.getByTestId(/^set-row-/);
  const row = rows.first();
  await row.getByLabel('Load (kg)').fill('15');
  await row.getByLabel('Reps').fill('14');
  await row.getByLabel('Reps').blur();
  await drained(page);
  await expect(card.getByTestId('set-record')).toHaveCount(0);
  await row.getByRole('button', { name: '0', exact: true }).click();
  const badge = row.getByTestId('set-record');
  await expect(badge).toHaveText('Best at 15 kg per hand: 14 reps · previous best 13');
  await drained(page);
  const timer = page.getByRole('complementary', { name: 'Rest timer' });
  await expect(timer).toBeVisible();
  const rating = await row.getByRole('button', { name: '0', exact: true }).boundingBox();
  expect(rating!.y + rating!.height).toBeLessThanOrEqual((await timer.boundingBox())!.y);
  await offline(page);
  await row.getByLabel('Copy set').click();
  const draft = page.getByRole('dialog', { name: 'Copy set 1' });
  await draft.getByLabel('Reps').fill('15');
  await draft.getByRole('button', { name: '2', exact: true }).click();
  await expect(card.getByTestId('set-record')).toHaveCount(1);
  await draft.getByRole('button', { name: 'Log set' }).click();
  const next = rows.nth(1).getByTestId('set-record');
  await expect(next).toContainText('15 reps · previous best 14');
  const element = await next.elementHandle();
  await context.setOffline(false);
  await drained(page);
  expect(await element.evaluate((el) => el.isConnected)).toBe(true);
  await expect(card.getByTestId('set-record')).toHaveCount(2);
  expect(downloads).toBe(1);
  await row.getByLabel('Reps').fill('13');
  await row.getByLabel('Reps').blur();
  await expect(badge).toHaveCount(0);
  await expect(next).toContainText('15 reps · previous best 13');
  await drained(page);
  await page.getByRole('button', { name: 'Back to Today' }).click();
  await page.getByRole('button', { name: 'Resume Workout', exact: true }).click();
  await expect(rows).toHaveCount(2);
  await expect(card.getByTestId('set-record')).toHaveCount(0);
  await page.locator('header button:has-text("Finish")').click();
  const highlights = page.getByRole('list', { name: 'Workout highlights' });
  await expect(highlights).toContainText('15 reps · previous best 13');
  await expect(highlights.getByRole('listitem')).toHaveCount(1);
  await page.getByRole('button', { name: 'Save & Finish' }).click();
  await expect(page.getByText('Workout saved')).toBeVisible();
  await expect(highlights).toContainText('Incline DB Press');
  await page.getByLabel('Dismiss workout summary').click();
  await expect(highlights).toHaveCount(0);
  await drained(page);
});

test('holds use a silent baseline and compare only the matching variation', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-19T06:00:00Z'));
  await openToday(page);
  await startWorkout(page);
  const card = page.getByTestId('exercise-card-wall-handstand');
  await card.getByRole('button', { name: /Add Set/ }).click();
  const input = card.getByLabel('Seconds', { exact: true });
  await input.fill('22');
  await input.blur();
  await card.getByLabel('Copy set').click();
  const draft = page.getByRole('dialog', { name: 'Copy set 1' });
  await draft.getByLabel('Seconds').fill('27');
  await expect(card.getByTestId('set-record')).toHaveCount(0);
  await draft.getByRole('button', { name: 'Log attempt' }).click();
  await expect(card.getByTestId('set-record')).toHaveText(
    'Best this session: 27 s · previous best 22 s',
  );
  await card.getByLabel('Assistance').last().fill('band');
  await card.getByLabel('Assistance').last().blur();
  await expect(card.getByTestId('set-record')).toHaveCount(0);
  await card.getByLabel('Delete set').last().click();
  await expect(card.getByTestId(/^set-row-/)).toHaveCount(1);
  await drained(page);
  await page.locator('header button:has-text("Finish")').click();
  await expect(page.getByRole('list', { name: 'Workout highlights' })).toHaveCount(0);
});
