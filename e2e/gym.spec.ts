import { gymDays, gymStart, hybridDays, hybridTraining } from '@fitness-app/shared';
import { expect, openToday, startWorkout } from './fixtures.js';
import { button, checkLayout, selectGym, test } from './gym.js';
import { drained, queue, session } from './workout.js';

test.describe.configure({ timeout: 90000 });
test('keeps the confirmed fractional step legible and the load aligned with reps', async ({
  page,
  calendar,
}) => {
  await calendar(gymStart);
  await openToday(page);
  await selectGym(page);
  await button(page, 'More').click();
  await page
    .locator('summary')
    .filter({ hasText: /Equipment ·/ })
    .click();
  await button(page, 'Set up Gym').click();
  await expect(page.getByLabel('Smallest increase (kg)')).toHaveAccessibleDescription(
    /Exclude the Smith bar.*total across both sides.*1\.25 kg per side.*2\.5 kg/,
  );
  await page.getByLabel('Smallest increase (kg)').fill('1.25');
  await page.getByLabel('Setup notes (optional)').fill('Bench 3');
  await button(page, 'Save station and use Gym').click();
  await expect(page.getByText('Equipment · Gym', { exact: true })).toBeVisible();
  await button(page, 'Today').click();
  await startWorkout(page);
  const card = page.getByTestId('exercise-card-incline-smith-press');
  await expect(card.getByText(/Bench 3/)).toBeVisible();
  await card.getByRole('button', { name: /Add Set/ }).click();
  const load = card.getByLabel('Load (kg)');
  const step = card.getByRole('button', { name: '+1.25', exact: true });
  await load.fill('40');
  await load.press('Enter');
  await step.click();
  await expect(load).toHaveValue('41.25');
  await checkLayout(page);
  await page.setViewportSize({ width: 1280, height: 960 });
  expect(
    await step.evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return range.getClientRects().length;
    }),
  ).toBe(1);
  const reps = card.getByLabel('Reps', { exact: true });
  expect((await load.boundingBox())?.y).toBe((await reps.boundingBox())?.y);
  await drained(page);
  await page.reload();
  await button(page, 'Resume Workout').click();
  await expect(load).toHaveValue('41.25');
});

test('preview, deliberate selection, pre-start and all weekdays through completion', async ({
  page,
  calendar,
}) => {
  await calendar('2027-01-03');
  await openToday(page);
  const selection = async () => (await page.request.get('/api/v1/settings/training')).json();
  const before = await (await page.request.get('/api/v1/settings/block')).json();
  await button(page, 'More').click();
  await page.getByText('Preview all 12 weeks').press('Enter');
  const week = page.getByLabel('Gym preview week');
  for (let i = 1; i <= 12; i++) {
    await week.selectOption(String(i));
    await expect(
      page.getByText(new RegExp(`^${[46, 55, 66][i - 1] ?? 74} working sets · RIR`)),
    ).toBeVisible();
  }
  await page.getByText('Wed · Upper B · 18 sets').click();
  await checkLayout(page);
  await button(page, 'Select Gym program').click();
  await button(page, 'Cancel').first().click();
  expect(await selection()).toEqual({ revision: 0, choices: [] });
  await button(page, 'Today').click();
  await selectGym(page);
  expect(await selection()).toEqual({ revision: 1, choices: [{ from: gymStart, program: 'gym' }] });
  await expect(page.getByText(/Gym starts 4 Jan/)).toBeVisible();
  await expect(page.getByText('Next: Upper A')).toBeVisible();
  for (const [i, day] of gymDays(1).entries()) {
    await calendar('2027-01-' + String(i + 4).padStart(2, '0'));
    await page.reload();
    await expect(page.getByText(/Gym · Week 1\/12/)).toBeVisible();
    await expect(button(page, day.key)).toHaveAttribute('aria-pressed', 'true');
    if (day.kind === 'training') {
      await expect(page.getByRole('heading', { name: day.name })).toBeVisible();
      await expect(
        page.getByText(new RegExp(`${day.items.reduce((n, x) => n + x.sets, 0)} working sets$`)),
      ).toBeVisible();
      await expect(button(page, 'Skip Today')).toBeVisible();
      await page.getByText('View exercises').click();
      await expect(page.getByText(/RIR 3–4 · \d+s rest/)).toHaveCount(day.items.length);
    } else {
      await expect(page.getByText('Rest & Recover')).toBeVisible();
      await expect(button(page, 'Start Workout')).toHaveCount(0);
    }
    await checkLayout(page);
  }
  for (const [date, weekNo] of [
    ['2027-01-11', 2],
    ['2027-01-18', 3],
    ['2027-01-25', 4],
    ['2027-03-03', 9],
    ['2027-03-04', 9],
    ['2027-03-28', 12],
  ] as const) {
    await calendar(date);
    await page.reload();
    await expect(page.getByText(new RegExp(`Gym · Week ${weekNo}/12`))).toBeVisible();
  }
  await expect(button(page, 'Review week 12')).toBeVisible();
  await calendar('2027-03-29');
  await page.reload();
  await expect(page.getByText('Block complete', { exact: true })).toBeVisible();
  await button(page, 'Review block').click();
  await expect(page.getByText('2027-01-04 – 2027-03-28 IST · Complete')).toBeVisible();
  await expect(page.locator('.stats dd')).toHaveText(['0', '0', '0']);
  await page.getByText('Weekly breakdown').click();
  await expect(page.getByText(/Plan: 5 workouts, 74 sets/)).toHaveCount(9);
  await button(page, 'Today').click();
  await button(page, 'Choose next plan').click();
  await button(page, 'Use saved D1–D7 plan').click();
  await button(page, 'Confirm change').click();
  await expect(page.getByText('Selected · Saved D1–D7 plan')).toBeVisible();
  expect(await (await page.request.get('/api/v1/settings/block')).json()).toEqual(before);
  expect(await (await page.request.get('/api/v1/sessions')).json()).toEqual([]);
  expect(await queue(page)).toEqual([]);
});

test('a saved Hybrid session survives Gym selection and a return to the prior schedule', async ({
  page,
  calendar,
}) => {
  await calendar(gymStart);
  const prescription = hybridDays(hybridTraining, gymStart)[0]!;
  const created = await page.request.post('/api/v1/sessions', {
    data: { date: gymStart, planDayKey: 'D1', prescription },
  });
  expect(created.ok()).toBe(true);
  const { _id } = await created.json();
  await openToday(page);
  await selectGym(page);
  await page.reload();
  await expect(page.getByText(/Saved hybrid workout/i)).toBeVisible();
  await button(page, 'Resume Workout').click();
  await expect(page.getByTestId('exercise-card-incline-db-press')).toBeVisible();
  await expect(page.getByTestId('exercise-card-incline-smith-press')).toHaveCount(0);
  await button(page, 'Back to Today').click();
  await button(page, 'More').click();
  await button(page, 'Return to previous schedule').click();
  await button(page, 'Confirm change').click();
  await expect(button(page, 'Select Gym program')).toBeVisible();
  expect((await session(page, _id)).prescription).toEqual(prescription);
});

test('Saturday counts after skip, undo, resume and completion without transactional replacements', async ({
  page,
  calendar,
}) => {
  await calendar(gymStart);
  await openToday(page);
  await selectGym(page);
  await calendar('2027-01-09');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Lower B' })).toBeVisible();
  await button(page, 'Skip Today').click();
  await expect(page.getByText(/Gym days stay fixed/)).toBeVisible();
  await expect(page.getByText('Shift Week')).toHaveCount(0);
  await page.getByText('Travel', { exact: true }).click();
  await button(page, 'Confirm Skip').click();
  await button(page, 'Undo Skip for today').click();
  await startWorkout(page, 'D6');
  await expect(page.getByText(/Replacements need a server/)).toBeVisible();
  const card = page.getByTestId('exercise-card-smith-rdl');
  await card.getByRole('button', { name: /Add Set/ }).click();
  const load = card.getByLabel('Load (kg)');
  const reps = card.getByLabel('Reps', { exact: true });
  await expect(load).toHaveAttribute('inputmode', 'decimal');
  await expect(reps).toHaveAttribute('inputmode', 'numeric');
  await page.setViewportSize({ width: 360, height: 490 });
  await load.fill('41.25');
  await load.press('Enter');
  await reps.fill('8');
  await reps.press('Enter');
  await expect(reps).not.toBeFocused();
  await expect(load).toHaveValue('41.25');
  await page.setViewportSize({ width: 360, height: 800 });
  await checkLayout(page);
  await card.getByRole('button', { name: '4', exact: true }).click();
  const timer = page.getByRole('complementary', { name: 'Rest timer' });
  await expect(timer).toBeVisible();
  await checkLayout(page);
  await expect(page.getByText(/1\/7 sets/)).toBeVisible();
  await drained(page);
  await page.reload();
  await button(page, 'Resume Workout').click();
  await expect(card.getByLabel('Load (kg)')).toHaveValue('41.25');
  await button(page, 'Finish').click();
  await button(page, 'Save & Finish').click();
  await expect(page.getByText('Workout saved')).toBeVisible();
  await drained(page);
  await expect(button(page, 'Resume Workout')).toHaveCount(0);
  const result = await page.request.get('/api/v1/insights/adherence?weeks=1');
  expect(await result.json()).toMatchObject({ plannedSessions: 5, completedSessions: 1 });
  await button(page, 'Progress').click();
  await button(page, 'Volume').click();
  await expect(page.getByText(/1 working set logged · 46 planned/)).toBeVisible();
  await expect(page.getByText(/RIR 3–4.*Zero hard sets can be on plan/)).toBeVisible();
  await expect(page.getByText(/below minimum/)).toHaveCount(0);
  await button(page, 'More').click();
  await button(page, 'Review block').click();
  await expect(
    page.getByText('1 working set · 0 hard sets').filter({ visible: true }),
  ).toBeVisible();
});
