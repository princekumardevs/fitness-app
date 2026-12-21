import { expect, openToday, test, type Page } from './fixtures.js';
import { sampleBlock } from './block-report.js';
import { queue } from './workout.js';

async function checkLayout(page: Page) {
  for (const width of [320, 360, 390, 430]) {
    await page.setViewportSize({ width, height: 740 });
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      const issues = await page.evaluate(() => {
        const controls = [...document.querySelectorAll('main section :is(summary,button)')];
        const invalid = controls.filter((el) => {
          const box = el.getBoundingClientRect();
          return (
            box.width &&
            (box.width < 44 ||
              box.height < 44 ||
              box.left < 0 ||
              box.right > innerWidth ||
              el.scrollWidth > el.clientWidth + 1)
          );
        });
        return [
          document.documentElement.scrollWidth - innerWidth,
          ...invalid.map((el) => el.textContent),
        ];
      });
      expect(issues, `${width}px ${colorScheme}`).toEqual([0]);
    }
  }
}

test('both report entry points agree with History, Activity, Skills and Health without writes', async ({
  page,
}) => {
  test.setTimeout(60000);
  const { first } = await sampleBlock(page);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const settings = async () =>
    Promise.all(
      ['block', 'nutrition'].map(async (key) => {
        const response = await page.request.get(`/api/v1/settings/${key}`);
        expect(response.ok()).toBe(true);
        return response.json();
      }),
    );
  const before = await settings();
  const writes: string[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'GET' && request.url().includes('/api/')) {
      writes.push(new URL(request.url()).pathname);
    }
  });
  await page.clock.setFixedTime(new Date('2026-12-10T10:00:00Z'));
  await openToday(page);
  await button('More').click();
  await button('Review block').press('Enter');
  await expect(page.getByText('2026-09-21 – 2026-12-10 IST · In progress')).toBeVisible();
  await page.getByText('Weekly breakdown', { exact: true }).press('Enter');
  await expect(page.getByText('Week 12 · Mon, Dec 7 – Thu, Dec 10 · Partial')).toBeVisible();
  await page.getByRole('button', { name: /Back to training plan/ }).click();
  await expect(page.getByText('Hybrid · Week 12 of 12')).toBeVisible();
  await page.clock.setFixedTime(new Date('2026-12-14T06:00:00Z'));
  await page.reload();
  await button('Review block').click();
  await expect(page.getByRole('heading', { name: 'Block report' })).toBeVisible();
  await expect(page.getByText('2026-09-21 – 2026-12-13 IST · Complete')).toBeVisible();
  await expect(page.locator('.stats dd')).toHaveText(['3', '3', '0']);
  for (const label of [
    'Weekly breakdown',
    'Strength',
    'Skills',
    'Weight and measurements',
    'Training balance',
  ]) {
    await page.getByText(label, { exact: true }).press('Enter');
  }
  await expect(page.getByText('First: 8 reps · 2026-09-23')).toBeVisible();
  await expect(page.getByText('Latest: 11 reps · 2026-12-10')).toBeVisible();
  await expect(page.getByText('10 kg total · 1 workout')).toBeVisible();
  await expect(page.getByText('Best: 32 s · 2026-12-10')).toBeVisible();
  await expect(page.getByText('Milestone reached: 30 s')).toBeVisible();
  await expect(page.getByText('72.50 kg · 2 weigh-ins')).toBeVisible();
  await expect(page.getByText('70.00 kg · 1 weigh-in')).toBeVisible();
  await expect(page.getByText('83 cm · 2026-12-10 (-2.0 cm)')).toBeVisible();
  const weeks = page.locator('details.panel details summary');
  await expect(weeks).toHaveCount(12);
  await expect(weeks.nth(2)).toContainText('0 hard sets');
  await weeks.last().press('Enter');
  await expect(
    page
      .locator('details.panel details')
      .last()
      .getByText(/chest: 1 .*below/i),
  ).toBeVisible();
  await checkLayout(page);
  await page.getByRole('button', { name: /Back to Today/ }).click();
  await expect(button('Review block')).toBeVisible();
  expect(await settings()).toEqual(before);
  expect(writes).toEqual([]);
  expect(await queue(page)).toEqual([]);
  await button('Progress').click();
  await button('Activity').click();
  await button('Year').click();
  await expect(page.getByRole('heading', { name: '3 training days · 3 sessions' })).toBeVisible();
  await page.getByRole('button', { name: /September.*1 training day/ }).click();
  await page.getByRole('button', { name: /2026-09-23 · 1 session/ }).click();
  await expect(page.getByTestId(`history-session-${first}`)).toBeVisible();
  await button('Progress').click();
  await button('Skills').click();
  await expect(page.getByText('Milestone reached: 30 s hold')).toBeVisible();
  await button('Health').click();
  await page.getByLabel('Log date').fill('2026-12-10');
  await expect(page.getByLabel('Morning weight (kg)')).toHaveValue('70');
  await button('Trends').click();
  await expect(page.getByLabel('Waist (cm)')).toHaveValue('83');
  await page.getByText('Weekly logged averages').click();
  await expect(page.getByRole('cell', { name: '70.0', exact: true })).toBeVisible();
});
