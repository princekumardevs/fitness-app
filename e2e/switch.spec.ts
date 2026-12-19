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
test('Hybrid starts without importing diet or replacing stored targets', async ({ page }, info) => {
  const before = await (await page.request.get('/api/v1/settings/block')).json();
  for (const date of ['19', '20']) {
    await page.clock.setFixedTime(new Date('2026-12-' + date + 'T05:00:00Z'));
    await openToday(page);
    await expect(page.getByRole('heading', { name: 'Rest & Recover' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Hybrid · .*Dec 21/ })).toBeVisible();
  }
  await page.screenshot({ path: info.outputPath('hybrid-rest.png'), scale: 'css' });
  await page.clock.setFixedTime(new Date('2026-12-21T05:00:00Z'));
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Upper A' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start Workout' })).toBeInViewport();
  await page.getByText('View exercises').click();
  await expect(page.getByText(/weighted pull-up/i).first()).toBeVisible();
  await page.screenshot({ path: info.outputPath('hybrid-monday.png'), scale: 'css' });
  await page.getByRole('button', { name: 'D4', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Upper B' })).toBeVisible();
  const view = page.getByText('View exercises');
  if (!(await view.locator('..').evaluate((e) => e.hasAttribute('open')))) await view.click();
  await expect(page.getByText('Pull-Up (BW)', { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/Seated DB Shoulder Press/i).first()).toBeVisible();
  await expect(page.getByText(/pike push-up/i)).toHaveCount(0);
  expect(await (await page.request.get('/api/v1/sessions')).json()).toEqual([]);
  // The API uses its own clock and correctly rejects future sessions.
  await page.clock.setFixedTime(new Date('2026-12-19T05:00:00Z'));
  await page.reload();
  await startWorkout(page);
  await expect(page.getByTestId('exercise-card-weighted-pull-up')).toBeVisible();
  await drained(page);
  const exported = await (await page.request.get('/api/v1/export')).json();
  expect(exported.sessions[0].prescription).toMatchObject({ name: 'Upper A', program: 'hybrid' });
  expect(await (await page.request.get('/api/v1/settings/block')).json()).toEqual(before);
});
test('private switch, timed practice, and exports', async ({ page }) => {
  await openToday(page);
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.getByText('Optional meal reference and targets', { exact: true }).click();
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
  await page.getByRole('button', { name: 'Today', exact: true }).click();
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

test('IST rollover updates a saved block without writing sessions or settings', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2026-12-20T18:29:59Z'));
  let reads = 0;
  const writes: string[] = [];
  page.on('request', (req) => {
    if (req.method() !== 'GET' && /sessions|settings|decisions|sync/.test(req.url()))
      writes.push(req.method());
  });
  await page.route('**/api/v1/settings/block', async (route) => {
    reads++;
    await route.fulfill({
      json: {
        start: '2026-12-21',
        bars: false,
        pike: false,
        diet: {
          kcal: 2000,
          protein: 100,
          fat: 50,
          meals: ['a', 'b', 'c', 'd', 'e', 'f'],
          notes: '',
          estimates: ['a', 'b', 'c'],
        },
      },
    });
  });
  await openToday(page);
  await expect(page.getByRole('button', { name: /Hybrid · .*Dec 21/ })).toBeVisible();
  const before = reads;
  await page.clock.setFixedTime(new Date('2026-12-20T18:30:00Z'));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.getByRole('heading', { name: 'Upper A' })).toBeVisible();
  await expect.poll(() => reads).toBeGreaterThan(before);
  await expect(page.getByRole('button', { name: 'Start Workout' })).toBeInViewport();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Upper A' })).toBeVisible();
  await page.getByText('Health', { exact: true }).click();
  await page.getByText('Nutrition', { exact: true }).click();
  await expect(page.getByText(/Mini-cut · Actual/)).toBeVisible();
  expect(writes).toEqual([]);
});
