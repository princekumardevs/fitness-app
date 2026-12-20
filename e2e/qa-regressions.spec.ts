import { getTodayDateIST, type ISession } from '@fitness-app/shared';
import { test, expect, openToday, startWorkout, type Page } from './fixtures.js';
import { drained, offline, queue } from './workout.js';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

async function exported(page: Page) {
  const response = await page.request.get('/api/v1/export');
  expect(response.ok()).toBe(true);
  return response.json();
}

test('an idle queue shows no upload time in either sync badge', async ({ page }) => {
  const uploads: string[] = [];
  page.on('request', (request) => {
    if (request.url().endsWith('/sync') && request.method() === 'POST') uploads.push(request.url());
  });
  await openToday(page);
  await drained(page);
  await button(page, 'More').click();
  await page.getByText('Sync status', { exact: true }).click();
  await expect(page.getByText('Synced', { exact: true })).toHaveCount(2);
  await expect(page.locator('time')).toHaveCount(0);
  expect(uploads).toEqual([]);
});

test('selecting a range cancels Shift Week and undo changes one day', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-07T06:00:00Z'));
  await openToday(page);
  await button(page, 'Skip Today').click();
  await page.getByText('Travel', { exact: true }).click();
  const shift = page.getByRole('button', { name: /Shift Week/ });
  await shift.click();
  await page.getByLabel(/Skip multiple days/).check();
  await expect(shift).toBeDisabled();
  await expect(button(page, 'Confirm Skip')).toBeDisabled();
  await page.getByLabel('Through', { exact: true }).fill('2026-12-09');
  await button(page, 'Confirm Skip').click();
  const undo = button(page, 'Undo Skip for today');
  await expect(undo).toBeVisible();
  const statuses = async () => {
    const rows: ISession[] = await (await page.request.get('/api/v1/sessions')).json();
    return rows.sort((a, b) => a.date.localeCompare(b.date)).map((row) => row.status);
  };
  expect(await statuses()).toEqual(['skipped', 'skipped', 'skipped']);
  await undo.click();
  await expect.poll(statuses).toEqual(['planned', 'skipped', 'skipped']);
});

test('failed measurement stays on its date through reload and retry saves once', async ({
  page,
}) => {
  await openToday(page);
  await button(page, 'Health').click();
  await button(page, 'Trends').click();
  const waist = page.getByLabel('Waist (cm)');
  await waist.fill('80');
  await page.route(
    '**/api/v1/measurements/*',
    (route) => route.fulfill({ status: 503, json: {} }),
    { times: 1 },
  );
  await button(page, 'Save Measurements').click();
  await expect(page.getByRole('alert')).toContainText('Couldn’t save measurements');
  expect((await exported(page)).measurements).toHaveLength(0);
  expect(await queue(page)).toEqual([]);
  await page.reload();
  await button(page, 'Health').click();
  await button(page, 'Trends').click();
  await expect(waist).toHaveValue('80');
  await button(page, 'Yesterday').click();
  await expect(waist).toHaveValue('');
  await expect(button(page, 'Retry Save Measurements')).toHaveCount(0);
  await button(page, 'Log today').click();
  await button(page, 'Retry Save Measurements').click();
  await expect(page.getByText('✓ Saved', { exact: true })).toBeVisible();
  expect((await exported(page)).measurements).toMatchObject([
    { date: getTodayDateIST(), waist: 80 },
  ]);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('Daily preserves untouched values and replays explicit clears offline', async ({
  page,
  context,
}) => {
  const values = {
    weightKg: 65,
    steps: 8500,
    sleepHours: 7,
    calories: 2300,
    proteinG: 99,
    note: 'Remove this note',
  };
  const response = await page.request.put('/api/v1/daily/' + getTodayDateIST(), { data: values });
  expect(response.ok()).toBe(true);
  await openToday(page);
  await button(page, 'Health').click();
  await expect(page.getByLabel('Steps', { exact: true })).toHaveValue('8500');
  await page.getByLabel('Steps', { exact: true }).clear();
  await page.getByLabel('Protein (g)').fill('0');
  await button(page, 'Save Daily Log').click();
  await expect
    .poll(async () => (await exported(page)).dailyLogs)
    .toMatchObject([{ ...values, steps: null, proteinG: 0 }]);
  await drained(page);
  await page.reload();
  await button(page, 'Health').click();
  await expect(page.getByLabel('Protein (g)')).toHaveValue('0');
  await expect(page.getByLabel('Steps', { exact: true })).toHaveValue('');
  await offline(page);
  await page.getByText('Optional note', { exact: true }).click();
  for (const field of [
    'Morning weight (kg)',
    'Sleep (hrs)',
    'Calories (kcal)',
    'Protein (g)',
    'Daily Note',
  ]) {
    await page.getByLabel(field, { exact: true }).clear();
  }
  await button(page, 'Save Daily Log').click();
  const clears = { weightKg: null, sleepHours: null, calories: null, proteinG: null, note: null };
  await expect.poll(() => queue(page)).toMatchObject([{ entity: 'daily', payload: clears }]);
  expect((await queue(page))[0]?.payload).not.toHaveProperty('steps');
  await context.setOffline(false);
  await drained(page);
  expect((await exported(page)).dailyLogs).toMatchObject([{ ...clears, steps: null }]);
  expect(await (await page.request.get('/api/v1/export?format=csv')).text()).not.toContain(
    values.note,
  );
  await page.reload();
  await button(page, 'Health').click();
  await expect(page.getByLabel('Morning weight (kg)')).toHaveValue('');
});

test('Shift Week starts the saved workout after reload, including on a recovery day', async ({
  page,
}) => {
  const start = '2026-12-14';
  const setup = await page.request.put('/api/v1/settings/block', {
    data: {
      action: 'activate',
      confirm: true,
      block: {
        start,
        bars: true,
        pike: false,
        diet: {
          kcal: 2000,
          protein: 100,
          fat: 60,
          meals: ['a', 'b', 'c', 'd', 'e', 'f'],
          estimates: ['a', 'b', 'c'],
          notes: '',
        },
      },
    },
  });
  expect(setup.ok()).toBe(true);
  await page.clock.setFixedTime(new Date(start + 'T06:00:00Z'));
  await openToday(page);
  await button(page, 'Skip Today').click();
  await page.getByText('Shift Week', { exact: true }).click();
  await button(page, 'Confirm Skip').click();
  await expect(page.getByText('Workout Skipped', { exact: true })).toBeVisible();
  const rows: ISession[] = await (await page.request.get('/api/v1/sessions')).json();
  for (const [date, title] of [
    ['2026-12-15', 'Upper A'],
    ['2026-12-16', 'Lower A'],
  ] as const) {
    const planned = rows.find((s) => s.date === date);
    expect(planned).toMatchObject({ status: 'planned', prescription: { name: title } });
    await page.clock.setFixedTime(new Date(date + 'T06:00:00Z'));
    await page.reload();
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    await expect(page.getByText('Use this routine today')).toHaveCount(0);
    await button(page, 'Start Workout').click();
    await expect(page.getByText(/Quick Log with AI/)).toBeVisible();
    const sessions: ISession[] = await (await page.request.get('/api/v1/sessions')).json();
    expect(sessions.filter((s) => s.date === date)).toMatchObject([
      { _id: planned!._id, status: 'in_progress', prescription: { name: title } },
    ]);
  }
});

test('an immediate History edit survives the first set acknowledgement', async ({ page }) => {
  const created = await page.request.post('/api/v1/sessions', {
    data: {
      date: '2026-11-02',
      planDayKey: 'D1',
      status: 'completed',
      finishedAt: '2026-11-02T06:00:00Z',
    },
  });
  const id = (await created.json())._id;
  await openToday(page);
  await button(page, 'History').click();
  await page.getByTestId('history-session-' + id).click();
  await button(page, 'Edit Workout').click();
  await button(page, '+ Add Exercise').click();
  await page.getByLabel('Select exercise to add').selectOption('incline-db-press');
  // Hold the create reply until typing starts, then let the server ID arrive
  // while the input still owns the pending edit.
  let acknowledge!: () => void;
  const typed = new Promise<void>((resolve) => {
    acknowledge = resolve;
  });
  await page.route(
    '**/api/v1/sync',
    async (route) => {
      const response = await route.fetch();
      await typed;
      await route.fulfill({ response });
    },
    { times: 1 },
  );
  await button(page, 'Confirm add exercise').click();
  try {
    await page.getByLabel('Reps', { exact: true }).fill('9');
  } finally {
    acknowledge();
  }
  await expect.poll(async () => (await exported(page)).sets[0]?.reps).toBe(9);
});

test('a stale Progress script offers a manual reload and keeps navigation available', async ({
  page,
}) => {
  await page.route(
    '**/components/ProgressView.tsx*',
    (route) =>
      route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: '<!doctype html>',
      }),
    { times: 1 },
  );
  await openToday(page);
  await button(page, 'Progress').click();
  await expect(button(page, 'Today')).toBeVisible();
  await button(page, 'Reload FitTrack').click();
  await expect(page.getByRole('navigation', { name: 'Plan day selector' })).toBeVisible();
  await button(page, 'Progress').click();
  await expect(page.getByLabel('Search exercises')).toBeVisible();
});

test('Skills reveals its selected exercise after Lower, Recent and a search', async ({ page }) => {
  await openToday(page);
  await button(page, 'Progress').click();
  const picker = page.locator('.exercise-picker');
  await button(page, 'Upper').click();
  await expect(picker.getByText('Hammer Curl')).toBeVisible();
  for (const group of ['Lower', 'Recent']) {
    await button(page, group).click();
    await expect(picker.getByText('Hammer Curl')).toHaveCount(0);
    await page.getByLabel('Search exercises').fill('squat');
    await page.locator('header').getByRole('button', { name: 'Skills' }).click();
    const skill = page.locator('.skill-list button').first();
    const title = await skill.locator('strong').innerText();
    await skill.click();
    await expect(page.getByLabel('Search exercises')).toHaveValue('');
    await expect(picker.locator('[aria-pressed=true]')).toHaveText(title);
  }
});

test('Finish and recap agree for unrated reps and only the matching deletion dismisses the recap', async ({
  page,
}) => {
  const older = await page.request.post('/api/v1/sessions', {
    data: {
      date: '2026-11-02',
      planDayKey: 'D1',
      status: 'completed',
      finishedAt: '2026-11-02T06:00:00Z',
    },
  });
  const otherId = (await older.json())._id;
  await openToday(page);
  await startWorkout(page);
  await page
    .getByTestId('exercise-card-incline-db-press')
    .getByRole('button', { name: /Add Set/ })
    .click();
  const reps = page.getByLabel('Reps', { exact: true });
  await reps.fill('10');
  await reps.blur();
  await expect.poll(async () => (await exported(page)).sets[0]?.reps).toBe(10);
  const current = (await exported(page)).sets[0].sessionId;
  await button(page, 'Finish').click();
  const summary = /1 set logged · 0 of \d+ planned sets complete/;
  await expect(page.getByRole('dialog').getByText(summary)).toBeVisible();
  await button(page, 'Save & Finish').click();
  await expect(page.getByText(summary)).toBeVisible();
  for (const id of [otherId, current]) {
    await button(page, 'History').click();
    const card = page.getByTestId('history-session-' + id);
    await card.click();
    await button(page, 'Edit Workout').click();
    await button(page, 'Delete').click();
    await button(page, 'Delete Workout').click();
    await expect(card).toBeHidden();
    await drained(page);
    await button(page, 'Today').click();
    await expect(page.getByText('Workout saved', { exact: true })).toHaveCount(
      id === current ? 0 : 1,
    );
  }
});
