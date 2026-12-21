import { expect, type Page } from './fixtures.js';

export const equipmentPath = '/api/v1/settings/equipment';

export async function previousPress(page: Page) {
  const response = await page.request.post('/api/v1/sessions', {
    data: {
      date: '2026-12-10',
      planDayKey: 'D1',
      status: 'completed',
      finishedAt: '2026-12-10T07:00:00Z',
    },
  });
  expect(response.ok()).toBe(true);
  const { _id } = await response.json();
  for (const setIndex of [1, 2, 3]) {
    const result = await page.request.post(`/api/v1/sessions/${_id}/sets`, {
      data: {
        setIndex,
        clientId: `prior-${setIndex}`,
        exercise: 'incline-db-press',
        load: 10,
        loadUnit: 'perHand',
        reps: 15,
        rir: 2,
      },
    });
    expect(result.ok()).toBe(true);
  }
}

export async function setupHome(page: Page) {
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.getByText('Equipment · Default').click();
  await page.getByRole('button', { name: 'Set up Home' }).click();
  const input = page.getByLabel(/Dumbbells · kg per hand/);
  await expect(input).toHaveValue('2.5, 5, 5.6, 7.5, 10, 12.5, 15');
  await input.fill('15, 10, 5.6, 5, 5');
}
