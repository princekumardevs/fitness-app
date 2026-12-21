import { expect, openToday, test, type Page } from './fixtures.js';
import { getTodayDateIST } from '@fitness-app/shared';
import { previousPress } from './equipment.js';
import { drained, queue, session } from './workout.js';

async function layout(page: Page) {
  for (const width of [320, 360, 390, 430]) {
    await page.setViewportSize({ width, height: 720 });
    for (const colorScheme of ['dark', 'light'] as const) {
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      expect(
        await page.evaluate(() => {
          const bad = [
            ...document.querySelectorAll(
              'main button, .progress-sections button, .activity-day, .skill-list button',
            ),
          ].filter((button) => {
            const rect = button.getBoundingClientRect();
            return (
              rect.width &&
              (rect.width < 44 ||
                rect.height < 44 ||
                rect.right > innerWidth ||
                button.scrollWidth > button.clientWidth + 1)
            );
          });
          return [
            document.documentElement.scrollWidth - innerWidth,
            ...bad.map((el) => {
              const { width, height, right } = el.getBoundingClientRect();
              return {
                label: el.textContent,
                width,
                height,
                right,
                overflow: el.scrollWidth - el.clientWidth,
              };
            }),
          ];
        }),
        `${width} ${colorScheme}`,
      ).toEqual([0]);
    }
  }
}

test('activity opens the selected History date and shows the same work in Skills and weekly volume', async ({
  page,
}) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const tab = (name: string) => page.locator('header').getByRole('button', { name, exact: true });
  await page.clock.setFixedTime(new Date('2026-12-11T06:00:00Z'));
  await previousPress(page);
  const response = await page.request.post('/api/v1/sessions', {
    data: {
      date: '2026-12-10',
      planDayKey: 'D2',
      status: 'completed',
      finishedAt: '2026-12-10T09:00:00Z',
    },
  });
  const { _id } = await response.json();
  expect(
    (
      await page.request.post(`/api/v1/sessions/${_id}/sets`, {
        data: {
          exercise: 'wall-handstand',
          loadUnit: 'total',
          seconds: 32,
          setIndex: 1,
          clientId: 'wall',
        },
      })
    ).ok(),
  ).toBe(true);
  let reads = 0;
  page.on('request', (r) => {
    if (r.url().includes('/insights/activity')) reads++;
  });
  await openToday(page);
  expect(reads).toBe(0);
  await button('Progress').click();
  await tab('Activity').click();
  await expect(page.getByRole('heading', { name: '1 training day · 2 sessions' })).toBeVisible();
  await button('Year').click();
  const december = page.getByRole('button', { name: /December.*1 training day/ });
  await december.focus();
  await page.keyboard.press('Enter');
  const day = page.getByRole('button', { name: /2026-12-10 · 2 sessions/ });
  await expect(day).toBeVisible();
  await layout(page);
  await day.click();
  await expect(page.getByText('Workouts on 2026-12-10')).toBeVisible();
  await expect(page.getByTestId('history-session-' + _id)).toBeVisible();
  await button('Progress').click();
  await tab('Skills').click();
  await expect(page.getByText('Milestone reached: 30 s hold')).toBeVisible();
  await layout(page);
  await tab('Volume').click();
  await button('Map').click();
  await expect(page.getByText('Incline DB Press × 3')).toBeVisible();
  await expect(page.getByText('Days since last session: 1')).toBeVisible();
  await layout(page);
  const effort = page.getByText('Effort and movement balance', { exact: true });
  await effort.click();
  await expect(page.getByRole('button', { name: 'How?', exact: true })).toHaveCount(2);
  await layout(page);
  await effort.click();
  await page.locator('[data-muscle=lats]').first().click();
  await expect(page.getByText('Last trained: Unknown')).toBeVisible();
  await page.getByRole('button', { name: /chest · 3/i }).click();
  await button('List').click();
  await expect(page.getByRole('button', { name: /^chest$/i })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(await queue(page)).toEqual([]);
});

test('History corrections, deletion and restore update weekly totals and activity', async ({
  page,
}) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  // Keep the browser and server on the same clock for conditional sync writes.
  const workout = await page.request.post('/api/v1/sessions', {
    data: {
      date: getTodayDateIST(),
      planDayKey: 'D1',
      status: 'completed',
      finishedAt: new Date().toISOString(),
    },
  });
  expect(workout.ok()).toBe(true);
  const { _id } = await workout.json();
  for (const setIndex of [1, 2, 3]) {
    const set = await page.request.post(`/api/v1/sessions/${_id}/sets`, {
      data: {
        exercise: 'incline-db-press',
        setIndex,
        clientId: `prior-${setIndex}`,
        load: 10,
        reps: 10,
        rir: 2,
      },
    });
    expect(set.ok()).toBe(true);
  }
  await openToday(page);
  await button('Progress').click();
  await button('Volume').click();
  await expect(page.getByText('Incline DB Press × 3')).toBeVisible();
  await button('History').click();
  const row = page.getByTestId('history-session-' + _id);
  await row.click();
  await button('Edit Workout').click();
  await page.getByTestId('set-row-prior-1').getByRole('button', { name: 'Set as warmup' }).click();
  await expect
    .poll(async () => (await session(page, _id)).sets.filter((s) => s.isWarmup).length)
    .toBe(1);
  await button('Progress').click();
  await button('Volume').click();
  await expect(page.getByText('Incline DB Press × 2')).toBeVisible();
  await button('Map').click();
  await expect(page.getByRole('button', { name: /chest · 2/i })).toBeVisible();
  await button('History').click();
  await button('Edit Workout').click();
  await button('Delete').click();
  await button('Delete Workout').click();
  await expect(button('Open Recycle Bin')).toBeVisible();
  await expect(row).toBeHidden();
  await drained(page);
  await button('Progress').click();
  await button('Activity').click();
  await expect(page.getByRole('heading', { name: '0 training days · 0 sessions' })).toBeVisible();
  await button('History').click();
  await button('Open Recycle Bin').click();
  const restore = page.getByRole('button', { name: /Restore .* workout/ });
  await restore.click();
  await expect(restore).toBeHidden();
  await drained(page);
  await button('Progress').click();
  await button('Activity').click();
  await expect(page.getByRole('heading', { name: '1 training day · 1 session' })).toBeVisible();
});
