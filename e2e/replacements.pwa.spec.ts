import { expect, openToday, test } from './fixtures.js';
import { drained, offline, queue, session } from './workout.js';
import { getTodayDateIST, hybridDays, hybridTraining } from '@fitness-app/shared';

test.use({ transactions: true });

test('a competing first set holds the offline replacement for explicit review', async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 320, height: 720 });
  const response = await page.request.post('/api/v1/sessions', {
    data: {
      date: getTodayDateIST(),
      planDayKey: 'D1',
      prescription: hybridDays(hybridTraining, hybridTraining.start)[0],
    },
  });
  const { _id } = await response.json();
  await openToday(page);
  await page.getByRole('button', { name: 'Resume Workout' }).click();
  await page.getByText('Replace for today').click();
  await offline(page);
  await page.getByRole('button', { name: 'Confirm replacement' }).click();
  await page
    .getByTestId('exercise-card-db-pullover')
    .getByRole('button', { name: /Add Set/ })
    .click();
  await expect.poll(async () => (await queue(page)).length).toBe(2);
  const competing = await page.request.post(`/api/v1/sessions/${_id}/sets`, {
    data: { exercise: 'weighted-pull-up', setIndex: 1, clientId: 'competing', reps: 6 },
  });
  expect(competing.ok()).toBe(true);
  await context.setOffline(false);
  await page.getByRole('button', { name: '1 failed sync operations' }).first().click();
  await page.getByRole('button', { name: 'Review held work' }).click();
  await expect(page.getByText(/Set 1 · db-pullover/)).toBeVisible();
  await page.getByRole('button', { name: 'Discard listed changes and reload from server' }).click();
  await drained(page);
  await expect(page.getByTestId('exercise-card-weighted-pull-up')).toBeVisible();
  expect((await session(page, _id)).sets).toMatchObject([
    { exercise: 'weighted-pull-up', reps: 6 },
  ]);
});

test('replace, undo, restart offline, finish, edit and restore the performed exercise', async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const response = await page.request.post('/api/v1/sessions', {
    data: {
      date: getTodayDateIST(),
      planDayKey: 'D1',
      prescription: hybridDays(hybridTraining, hybridTraining.start)[0],
    },
  });
  expect(response.ok()).toBe(true);
  const { _id } = await response.json();
  await openToday(page);
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker?.controller?.scriptURL))
    .toMatch(/\/sw\.js$/);
  await page.getByRole('button', { name: 'Resume Workout' }).click();
  const original = page.getByTestId('exercise-card-weighted-pull-up');
  const replacement = page.getByTestId('exercise-card-db-pullover');
  await expect(original.getByText('Replace for today')).toBeVisible();
  await offline(page);
  async function swap() {
    await original.getByText('Replace for today').click();
    await expect(original.getByText(/DB Pullover · 3 × 12–20/)).toBeVisible();
    await original.getByRole('button', { name: 'Confirm replacement' }).click();
    await expect(replacement).toBeVisible();
  }
  await swap();
  await replacement.getByText('Undo replacement').click();
  await replacement.getByRole('button', { name: 'Restore original' }).click();
  await swap();
  expect(await queue(page)).toHaveLength(3);
  await page.reload();
  await page.getByRole('button', { name: 'D1', exact: true }).click();
  await page.getByRole('button', { name: 'Resume Workout' }).click();
  await replacement.getByRole('button', { name: /Add Set/ }).click();
  await expect(replacement.getByText('Undo replacement')).toHaveCount(0);
  const load = replacement.getByLabel('Load (kg)');
  await expect(load).toHaveValue('');
  await load.fill('10');
  await load.blur();
  const reps = replacement.getByLabel('Reps', { exact: true });
  await reps.fill('13');
  await reps.blur();
  await replacement.getByRole('button', { name: '2', exact: true }).click();
  await expect
    .poll(async () => (await queue(page)).at(-1)?.payload)
    .toMatchObject({ exercise: 'db-pullover', load: 10, reps: 13, loadUnit: 'total' });
  await expect(page.getByText('1/27 sets', { exact: false })).toBeVisible();
  await page.locator('header button:has-text("Finish")').click();
  await page.getByRole('button', { name: 'Save & Finish' }).click();
  await expect.poll(async () => (await queue(page)).length).toBe(5);
  await context.setOffline(false);
  await drained(page);
  const saved = await session(page, _id);
  expect(saved).toMatchObject({
    status: 'completed',
    replacements: { revision: 3 },
    sets: [{ exercise: 'db-pullover', reps: 13 }],
  });
  expect(saved.prescription?.items[1]?.exercise).toBe('weighted-pull-up');
  await page.getByRole('button', { name: 'History' }).click();
  await page.getByTestId('history-session-' + _id).click();
  await expect(page.getByText(/replaced Weighted Pull-Up/)).toBeVisible();
  await page.getByRole('button', { name: 'Edit Workout' }).click();
  const edit = page
    .getByTestId('session-detail-exercise-db-pullover')
    .getByLabel('Reps', { exact: true });
  await edit.fill('14');
  await edit.blur();
  await expect.poll(async () => (await session(page, _id)).sets[0]?.reps).toBe(14);
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('button', { name: 'Delete Workout' }).click();
  await expect(page.getByTestId('history-session-' + _id)).toBeHidden();
  await page.getByRole('button', { name: 'Open Recycle Bin' }).click();
  const restore = page.getByRole('button', { name: /Restore .* workout/ });
  await restore.click();
  await expect(restore).toBeHidden();
  await drained(page);
  expect(await session(page, _id)).toMatchObject({
    replacements: saved.replacements,
    sets: [{ _id: saved.sets[0]!._id, exercise: 'db-pullover', reps: 14 }],
  });
});
