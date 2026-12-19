import { getTodayDateIST, getWeekRange, shiftDateIST } from '@fitness-app/shared';
import { DailyLog } from '../apps/api/src/models/DailyLog.js';
import { expect, openToday, test, type Page } from './fixtures.js';
import { drained, offline, queue } from './workout.js';

test.use({ transactions: true });
// Each workflow includes two app launches and a fresh transaction-capable stack.
test.describe.configure({ timeout: 90000 });

const decisions = '/api/v1/nutrition/decisions';
const settings = '/api/v1/settings/nutrition';
const previousSunday = shiftDateIST(getWeekRange().weekStart, -1);

async function openDaily(page: Page) {
  await openToday(page);
  await page.locator('button:has-text("Health")').click();
  await page.getByRole('button', { name: 'Nutrition', exact: true }).click();
  await page.getByRole('button', { name: 'Lean bulk' }).click();
}

async function enable(page: Page, missingDay = false) {
  // The sparse fixture needs Sunday's explicit confirmation to reach five days.
  await DailyLog.insertMany(
    Array.from({ length: 21 }, (_, i) => ({
      date: shiftDateIST(previousSunday, i - 20),
      weightKg: 60,
      calories: missingDay && i === 20 ? 2400 : 2500,
      ...(!missingDay || i < 18 ? { caloriesComplete: true, confirmedCalories: 2500 } : {}),
    })),
  );
  await openDaily(page);
  await expect(page.getByText('Adaptive nutrition off')).toBeVisible();
  await page.getByRole('button', { name: 'Trends', exact: true }).click();
  await expect(page.getByText('Weight & 7-Day Trend')).toBeVisible();
  await expect(page.getByText('21 weigh-ins')).toBeVisible();
  await page.getByRole('button', { name: 'Nutrition', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Review change' })).toHaveCount(0);
  expect(await (await page.request.get(decisions)).json()).toEqual([]);
  await page.getByLabel('Current kcal/day').fill('2500');
  await page.getByLabel('Minimum kcal').fill('1900');
  await page.getByLabel('Maximum kcal').fill('3000');
  await page.getByRole('button', { name: 'Confirm target and enable' }).click();
  await expect(page.getByText(/Adaptive nutrition enabled/)).toBeVisible();
}

test('offline historical intake unlocks an online adjustment that survives reload', async ({
  page,
  context,
}) => {
  await enable(page, true);
  await expect(page.getByText(/Confirm at least five full calorie days/)).toBeVisible();
  await expect(page.getByText(/4\/7 confirmed days/)).toBeVisible();
  for (let date = getTodayDateIST(); date > previousSunday; date = shiftDateIST(date, -1)) {
    await page.getByRole('button', { name: 'Previous Day' }).click();
  }
  await page.getByRole('button', { name: 'Daily', exact: true }).click();
  const intake = page.getByLabel('Calories (kcal)');
  const fullDay = page.getByRole('checkbox', { name: 'Full day of calories logged' });
  await expect(intake).toHaveValue('2400');
  await expect(fullDay).not.toBeChecked();
  await offline(page);
  await page.getByRole('button', { name: 'Nutrition', exact: true }).click();
  await expect(page.getByText(/Stale settings/)).toBeVisible();
  await page.getByRole('button', { name: 'Daily', exact: true }).click();
  await intake.fill('2500');
  await page.getByRole('button', { name: 'Save Daily Log' }).click();
  await fullDay.click();
  await expect(fullDay).toBeChecked();
  await expect
    .poll(() => queue(page))
    .toMatchObject([
      { status: 'pending', payload: { date: previousSunday, calories: 2500 } },
      { status: 'pending', payload: { date: previousSunday, caloriesComplete: true } },
    ]);
  await page.getByRole('button', { name: 'Nutrition', exact: true }).click();
  const [edit, confirmation] = await queue(page);
  expect(edit!.payload.calorieRevision).toEqual(expect.any(String));
  expect(confirmation!.payload.calorieRevision).toBe(edit!.payload.calorieRevision);
  await expect(page.getByRole('button', { name: 'Review change' })).toHaveCount(0);

  await context.setOffline(false);
  await drained(page);
  const day = await page.request.get('/api/v1/daily', {
    params: { from: previousSunday, to: previousSunday },
  });
  expect(await day.json()).toMatchObject([
    { calories: 2500, confirmedCalories: 2500, caloriesComplete: true },
  ]);
  await expect(page.getByText(/5\/7 confirmed days/)).toBeVisible();
  await expect(page.getByRole('heading', { name: '+100 kcal/day' })).toBeVisible();
  await page.getByRole('button', { name: 'Review change' }).click();
  await expect(page.getByText(/Change 2500 to 2600 kcal\/day/)).toBeVisible();
  expect(await (await page.request.get(decisions)).json()).toEqual([]);
  await page.getByRole('button', { name: 'Confirm target change' }).click();
  await expect(page.getByText(/Cooldown. Wait for 14 full IST days/)).toBeVisible();

  await openDaily(page);
  await expect(page.getByText(/Cooldown. Wait for 14 full IST days/)).toBeVisible();
  await expect(page.getByText('2600 kcal/day', { exact: true })).toBeVisible();
  await page.getByText('Decision history').click();
  await expect(page.getByText(/Accepted · 2500 → 2600 kcal/)).toBeVisible();
  await page.getByRole('button', { name: /Trajectory & weekly reviews/ }).click();
  await expect(page.getByText('Trajectory · kg')).toBeVisible();
  await expect(page.locator('svg').getByText('2600', { exact: true })).toBeVisible();
  await expect(page.getByText('Weekly reviews · IST')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await drained(page);
});

test('stale review, dismissal, manual recalibration and disabling preserve history', async ({
  page,
}) => {
  await enable(page);
  await page.getByRole('button', { name: 'Review change' }).click();
  for (const weightKg of [61, 60]) {
    const edit = await page.request.put('/api/v1/daily/' + previousSunday, { data: { weightKg } });
    expect(edit.status()).toBe(200);
  }
  await page.getByRole('button', { name: 'Confirm target change' }).click();
  await expect(page.getByText(/recommendation is out of date/)).toBeVisible();
  expect(await (await page.request.get(decisions)).json()).toEqual([]);
  await page.getByRole('button', { name: 'Refresh recommendation' }).click();
  await page.getByRole('button', { name: 'Dismiss', exact: true }).click();
  await expect(page.getByText(/Dismissed for this evidence. Current target 2500/)).toBeVisible();
  await openDaily(page);
  await expect(page.getByText(/Dismissed for this evidence/)).toBeVisible();
  await page.getByRole('button', { name: 'Edit goal' }).click();
  await page.getByLabel('Current kcal/day').fill('2450');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText(/Calibration needs three full IST weeks/)).toBeVisible();
  await page.getByRole('button', { name: 'Disable', exact: true }).click();
  await expect(page.getByText('Adaptive nutrition off')).toBeVisible();
  expect(await (await page.request.get(settings)).json()).toMatchObject({
    enabled: false,
    config: { acceptedKcal: 2450 },
  });
  expect(await (await page.request.get(decisions)).json()).toMatchObject([
    { outcome: 'manual', previousKcal: 2500, proposedKcal: 2450 },
    { outcome: 'dismissed', previousKcal: 2500, proposedKcal: 2600 },
  ]);
});
