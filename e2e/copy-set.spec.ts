import { test, expect, openToday, startWorkout, type Page } from './fixtures.js';
import { drained, queue, session } from './workout.js';

async function start(page: Page) {
  await page.clock.setFixedTime(new Date('2026-12-19T06:00:00Z'));
  await openToday(page);
  await startWorkout(page);
  const [workout] = await (await page.request.get('/api/v1/sessions')).json();
  return workout._id as string;
}

test('a hold copy stays a draft until Log attempt, even on a slow connection', async ({
  page,
}, info) => {
  const id = await start(page);
  const card = page.getByTestId('exercise-card-wall-handstand');
  await card.getByRole('button', { name: /Add Set/ }).click();
  const input = card.getByLabel('Seconds', { exact: true });
  await input.fill('20');
  await input.blur();
  const copy = card.getByRole('button', { name: 'Copy set' }).first();
  await expect(copy).toBeVisible();
  await drained(page);
  await copy.click();
  const draft = page.getByRole('dialog', { name: 'Copy set 1' });
  await expect(draft.getByLabel('Seconds')).toHaveValue('20');
  await draft.getByLabel('Seconds').fill('25');
  await page.keyboard.press('Escape');
  await expect(draft).toBeHidden();
  await expect(copy).toBeFocused();
  await expect(page.getByText(/1\/27 sets/)).toBeVisible();
  await copy.click();
  await expect(draft.getByLabel('Seconds')).toHaveValue('20');
  for (const width of [320, 360, 390, 430]) {
    await page.setViewportSize({ width, height: 660 });
    for (const colorScheme of ['dark', 'light'] as const) {
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      expect(
        await draft.evaluate(
          (form) =>
            form.scrollWidth <= form.clientWidth &&
            document.documentElement.scrollWidth <= innerWidth &&
            Array.from(form.querySelectorAll('button,input')).every(
              (el) => el.clientWidth >= 44 && el.clientHeight >= 44,
            ),
        ),
      ).toBe(true);
    }
  }
  await page.screenshot({ path: info.outputPath('hold-draft.png'), scale: 'css' });
  await draft.getByLabel('Seconds').fill('23');
  await draft.getByLabel('Assistance (optional)').fill('Wall');
  expect(await queue(page)).toEqual([]);
  expect((await session(page, id)).sets).toMatchObject([{ seconds: 20 }]);
  await expect(page.getByLabel('Rest timer', { exact: true })).toHaveCount(0);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('/api/v1/sync', async (route) => {
    await gate;
    await route.continue();
  });
  try {
    await draft.getByRole('button', { name: 'Log attempt' }).click();
    await expect(draft).toBeHidden();
    await expect(card.getByTestId(/^set-row-/)).toHaveCount(2);
    await expect(page.getByText(/2\/27 sets/)).toBeVisible();
    await expect(page.getByText('Next: Wall Handstand · Set 3 of 3')).toBeVisible();
    expect(await queue(page)).toHaveLength(1);
  } finally {
    release();
  }
  await drained(page);
  const { sets } = await session(page, id);
  expect(sets).toMatchObject([{ seconds: 20 }, { setIndex: 2, seconds: 23, assistance: 'Wall' }]);
  expect(sets[1]?.reps).toBeUndefined();
  expect(sets[1]?.rir).toBeUndefined();
});

test('copying an earlier strength set after deletion keeps its unit, source and a fresh index', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const id = await start(page);
  const card = page.getByTestId('exercise-card-incline-db-press');
  const rows = card.getByTestId(/^set-row-/);
  for (const n of [0, 1, 2]) {
    await card.getByRole('button', { name: /Add Set/ }).click();
    await expect(rows).toHaveCount(n + 1);
    const row = rows.nth(n);
    await row.getByLabel('Load (kg)').fill(n ? '10' : '12.5');
    await row.getByLabel('Reps').fill(n ? '8' : '10');
    await row.getByLabel('Reps').blur();
    await row.getByRole('button', { name: '2', exact: true }).click();
    await expect(row.getByRole('button', { name: 'Copy set' })).toBeVisible();
    await drained(page);
    await page.getByRole('complementary', { name: 'Rest timer' }).getByLabel('Skip').click();
  }
  await rows.nth(1).getByLabel('Delete set').click();
  await expect(rows).toHaveCount(2);
  await drained(page);
  await rows.first().getByRole('button', { name: 'Copy set' }).click();
  const dialog = page.getByRole('dialog', { name: 'Copy set 1' });
  await expect(dialog.getByLabel('kg per hand')).toHaveValue('12.5');
  await expect(dialog.getByLabel('Reps')).toHaveValue('10');
  await expect(dialog.getByRole('button', { pressed: true })).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Log set' })).toBeDisabled();
  await page.screenshot({ path: info.outputPath('strength-draft.png'), scale: 'css' });
  await dialog.getByLabel('Reps').fill('11');
  await dialog.getByRole('button', { name: '1', exact: true }).click();
  await dialog.getByRole('button', { name: 'Log set' }).evaluate((button) => {
    (button as HTMLButtonElement).click();
    (button as HTMLButtonElement).click();
  });
  await expect(rows).toHaveCount(3);
  await drained(page);
  expect((await session(page, id)).sets).toMatchObject([
    { setIndex: 1, loadUnit: 'perHand', load: 12.5, reps: 10, rir: 2 },
    { setIndex: 3, loadUnit: 'perHand', load: 10, reps: 8, rir: 2 },
    { setIndex: 4, loadUnit: 'perHand', load: 12.5, reps: 11, rir: 1 },
  ]);
});
