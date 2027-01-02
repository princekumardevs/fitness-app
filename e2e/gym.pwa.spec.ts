import { gymDays, gymStart } from '@fitness-app/shared';
import { expect, openToday, startWorkout } from './fixtures.js';
import { button, selectGym, test } from './gym.js';
import { drained, offline, queue, session } from './workout.js';

test.use({ transactions: true });
test('offline Gym replacement, warm-up, paired work, rest, finish, restart, sync and History restore', async ({
  page,
  context,
  calendar,
}) => {
  test.setTimeout(90000);
  await calendar(gymStart);
  await page.setViewportSize({ width: 360, height: 800 });
  await openToday(page);
  await selectGym(page);
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker.controller?.scriptURL))
    .toMatch(/\/sw\.js$/);
  await startWorkout(page);
  const original = page.getByTestId('exercise-card-incline-smith-press');
  await expect(original.getByText('Replace for today')).toBeVisible();
  await offline(page);
  await original.getByText('Replace for today').click();
  await button(page, 'Confirm replacement').click();
  const press = page.getByTestId('exercise-card-incline-db-press');
  await press.getByText('Log a warm-up').click();
  await press.getByLabel('Warm-up load').fill('10');
  await press.getByLabel('Warm-up reps').fill('6');
  await button(page, 'Log warm-up 1').click();
  await expect(press.getByText('Undo replacement')).toHaveCount(0);
  await expect(page.getByText(/0\/10 sets/)).toBeVisible();
  await press.getByRole('button', { name: /Add Set/ }).click();
  const work = press.getByTestId(/^set-row-/).nth(1);
  await expect(work.getByLabel('Load (kg)')).toHaveValue('');
  await work.getByLabel('Load (kg)').fill('22.5');
  await work.getByLabel('Reps', { exact: true }).fill('10');
  await work.getByRole('button', { name: '4', exact: true }).click();
  const timer = page.getByRole('complementary', { name: 'Rest timer' });
  await timer.getByText(/Next: Incline DB Press/).click();
  await expect(timer).toContainText('22.5 kg per hand');
  await expect(timer).toContainText('6–10 reps · RIR 3–4');
  await expect(page.getByText(/1\/10 sets/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/Gym · Week 1\/12/)).toBeVisible();
  await button(page, 'Resume Workout').click();
  await expect(work.getByLabel('Load (kg)')).toHaveValue('22.5');
  await timer.getByRole('button', { name: 'Skip', exact: true }).click();
  await work.getByLabel('Copy set').click();
  const copy = page.getByRole('dialog');
  await expect(copy.getByRole('button', { name: 'Log set' })).toBeDisabled();
  await copy.getByRole('button', { name: '3', exact: true }).click();
  await copy.getByRole('button', { name: 'Log set' }).click();
  await expect(page.getByText(/2\/10 sets/)).toBeVisible();
  await timer.getByRole('button', { name: 'Skip', exact: true }).click();
  const lateral = page.getByTestId('exercise-card-single-arm-cable-lateral-raise');
  await lateral.getByRole('button', { name: /Add Set/ }).click();
  await lateral.getByLabel('Load (kg)').fill('6.25');
  await lateral.getByLabel('Reps per side').fill('14');
  await lateral.getByRole('button', { name: '3', exact: true }).click();
  await expect(page.getByText(/3\/10 sets/)).toBeVisible();
  await button(page, 'Finish').click();
  await button(page, 'Save & Finish').click();
  await expect
    .poll(async () => (await queue(page)).map((item) => item.entity))
    .toEqual(['replacement', 'set', 'set', 'set', 'set', 'session']);
  const id = (await queue(page))[0]!.clientId;
  await context.setOffline(false);
  await drained(page);
  const saved = await session(page, id);
  expect(saved.prescription).toEqual(gymDays(1)[0]);
  expect(saved.status).toBe('completed');
  expect(saved.replacements?.revision).toBe(1);
  expect(saved.sets).toHaveLength(4);
  expect(saved.sets.filter((s) => s.exercise === 'incline-db-press')).toMatchObject([
    { load: 10, isWarmup: true },
    { load: 22.5, loadUnit: 'perHand', reps: 10, rir: 4 },
    { load: 22.5, reps: 10, rir: 3 },
  ]);
  expect(saved.sets.find((s) => s.exercise === 'single-arm-cable-lateral-raise')).toMatchObject({
    loadUnit: 'total',
    load: 6.25,
    reps: 14,
    rir: 3,
  });
  await button(page, 'History').click();
  await page.getByTestId('history-session-' + id).click();
  await expect(page.getByText(/replaced Incline Smith Press/)).toBeVisible();
  await button(page, 'Edit Workout').click();
  const edit = page
    .getByTestId('session-detail-exercise-incline-db-press')
    .getByLabel('Reps', { exact: true })
    .last();
  await edit.fill('9');
  await edit.blur();
  await expect
    .poll(async () => (await session(page, id)).sets.some((s) => s.reps === 9))
    .toBe(true);
  await button(page, 'Delete').click();
  await button(page, 'Delete Workout').click();
  await expect(page.getByTestId('history-session-' + id)).toBeHidden();
  await button(page, 'Open Recycle Bin').click();
  const restore = page.getByRole('button', { name: /Restore .* workout/ });
  await restore.click();
  await expect(restore).toBeHidden();
  await drained(page);
  const restored = await session(page, id);
  expect(restored.replacements).toEqual(saved.replacements);
  expect(restored.sets.map((s) => s._id)).toEqual(saved.sets.map((s) => s._id));
});
