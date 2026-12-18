import { getTodayDateIST, getWeekRange } from '@fitness-app/shared';
import { test, expect, openToday, startWorkout } from './fixtures.js';
import { session, drained } from './workout.js';

for (const entry of ['Today', 'History']) {
  test('Undo from ' + entry + ' persists through reload and finish', async ({ page }) => {
    const date = getTodayDateIST();
    const response = await page.request.post('/api/v1/sessions', {
      data: {
        date,
        status: 'skipped',
        planDayKey: 'D1',
        skipReason: 'other',
        skipNote: 'obsolete',
        notes: 'keep',
      },
    });
    const id = (await response.json())._id;
    await openToday(page);
    if (entry === 'History') {
      await page.getByRole('button', { name: 'History', exact: true }).click();
      await page.getByTestId('history-session-' + id).click();
    } else await page.getByRole('button', { name: 'D1', exact: true }).click();
    await page.getByRole('button', { name: 'Undo Skip' }).click();
    await expect.poll(async () => (await session(page, id)).status).toBe('planned');
    const restored = await session(page, id);
    expect(restored.skipReason).toBeUndefined();
    expect(restored.skipNote).toBeUndefined();
    expect(restored.startedAt).toBeUndefined();
    expect(restored.notes).toBe('keep');
    await page.reload();
    await startWorkout(page);
    const active = await session(page, id);
    expect(active.status).toBe('in_progress');
    expect(active.startedAt).toBeTruthy();
    await page.locator('header button:has-text("Finish")').click();
    await page.getByRole('button', { name: 'Save & Finish' }).click();
    await expect.poll(async () => (await session(page, id)).status).toBe('completed');
    expect((await session(page, id)).startedAt).toBe(active.startedAt);
    expect(await (await page.request.get('/api/v1/sessions')).json()).toHaveLength(1);
  });
}
test('private switch, timed practice, and exports', async ({ page }) => {
  await openToday(page);
  await page.getByText('Preview new plan', { exact: true }).click();
  await page.getByLabel('First Monday').fill(getWeekRange().weekStart);
  await page.getByLabel('Private meal reference').setInputFiles({
    name: 'synthetic.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        kcal: 2000,
        protein: 100,
        fat: 60,
        meals: ['A', 'B', 'C', 'D', 'E', 'F'],
        estimates: ['X', 'Y', 'Z'],
        notes: 'private fixture',
      }),
    ),
  });
  await page.getByRole('button', { name: 'Confirm plan and targets' }).click();
  await expect(page.getByText(/Hybrid · Week 1 of 12/)).toBeVisible();
  await startWorkout(page);
  await page
    .getByRole('button', { name: /Add Set/ })
    .first()
    .click();
  const input = page.getByRole('spinbutton', { name: 'Seconds' });
  await input.fill('22');
  await input.blur();
  await expect
    .poll(async () => (await (await page.request.get('/api/v1/export')).json()).sets[0]?.seconds)
    .toBe(22);
  await drained(page);
  const json = await (await page.request.get('/api/v1/export')).json();
  expect(json.block.diet.notes).toBe('private fixture');
  expect(json.sets[0].reps).toBeUndefined();
  expect(json.sessions[0].prescription.name).toBe('Upper A');
  expect(await (await page.request.get('/api/v1/export?format=csv')).text()).toContain(
    'seconds,assistance,loadUnit',
  );
});
