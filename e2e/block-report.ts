import { expect, type Page } from './fixtures.js';

export async function sampleBlock(page: Page) {
  const start = '2026-09-21';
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
  async function workout(date: string, reps: number, loadUnit: string, seconds: number) {
    const response = await page.request.post('/api/v1/sessions', {
      data: { date, planDayKey: 'D1', status: 'completed', finishedAt: `${date}T08:00:00Z` },
    });
    expect(response.ok()).toBe(true);
    const { _id } = await response.json();
    for (const set of [
      { exercise: 'incline-db-press', load: 10, loadUnit, reps, rir: 2 },
      { exercise: 'wall-handstand', loadUnit: 'total', seconds },
    ]) {
      const created = await page.request.post(`/api/v1/sessions/${_id}/sets`, {
        data: { ...set, setIndex: 1, clientId: `${date}-${set.exercise}` },
      });
      expect(created.ok()).toBe(true);
    }
    return _id as string;
  }
  const first = await workout(start, 8, 'perHand', 22);
  const moved = await page.request.patch(`/api/v1/sessions/${first}`, {
    data: { date: '2026-09-23' },
  });
  expect(moved.ok()).toBe(true);
  const deleted = await workout('2026-10-05', 19, 'perHand', 44);
  expect((await page.request.delete(`/api/v1/sessions/${deleted}`)).ok()).toBe(true);
  await workout('2026-11-02', 14, 'total', 24);
  const last = await workout('2026-12-10', 11, 'perHand', 32);
  for (const [date, weightKg, waist] of [
    [start, 72, 85],
    ['2026-09-23', 73, undefined],
    ['2026-12-10', 70, 83],
  ] as const) {
    expect((await page.request.put(`/api/v1/daily/${date}`, { data: { weightKg } })).ok()).toBe(
      true,
    );
    if (waist) {
      expect(
        (await page.request.put(`/api/v1/measurements/${date}`, { data: { waist } })).ok(),
      ).toBe(true);
    }
  }
  return { first, last };
}
