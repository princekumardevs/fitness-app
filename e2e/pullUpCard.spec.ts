import { test, expect, openToday, startWorkout } from './fixtures.js';
const API_BASE = '/api/v1';
function daysAgo(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}

test.describe('Pull-Up Variant Card History Isolation', () => {
  test('Upper A inherits Pull A (D2) Weighted Pull-Up card shows only weighted history, never Pull B BW sets', async ({
    page,
  }, testInfo) => {
    const uid = Date.now();

    // 1. Seed a completed D2 (Pull A) session 4 days ago with 7.5kg x 5
    const d2Res = await page.request.post(`${API_BASE}/sessions`, {
      data: {
        date: daysAgo(4),
        planDayKey: 'D2',
        clientId: `pw-d2-${uid}`,
        status: 'completed',
      },
    });
    expect(d2Res.ok()).toBeTruthy();
    const d2Session = (await d2Res.json()) as { _id: string };

    for (let i = 1; i <= 4; i++) {
      const setRes = await page.request.post(`${API_BASE}/sessions/${d2Session._id}/sets`, {
        data: {
          exercise: 'weighted-pull-up',
          setIndex: i,
          load: 7.5,
          loadUnit: 'total',
          reps: 5,
          rir: 1,
          isWarmup: false,
          clientId: `pw-d2-set-${uid}-${i}`,
          updatedAt: new Date().toISOString(),
        },
      });
      expect(setRes.ok()).toBeTruthy();
    }

    // 2. Seed a MORE RECENT D5 (Pull B) session 1 day ago with BW x 10
    const d5Res = await page.request.post(`${API_BASE}/sessions`, {
      data: {
        date: daysAgo(1),
        planDayKey: 'D5',
        clientId: `pw-d5-${uid}`,
        status: 'completed',
      },
    });
    expect(d5Res.ok()).toBeTruthy();
    const d5Session = (await d5Res.json()) as { _id: string };

    for (let i = 1; i <= 4; i++) {
      const setRes = await page.request.post(`${API_BASE}/sessions/${d5Session._id}/sets`, {
        data: {
          exercise: 'pull-up-bw',
          setIndex: i,
          load: 0,
          loadUnit: 'total',
          reps: 10,
          rir: 1,
          isWarmup: false,
          clientId: `pw-d5-set-${uid}-${i}`,
          updatedAt: new Date().toISOString(),
        },
      });
      expect(setRes.ok()).toBeTruthy();
    }

    // 3. The new Upper A day should carry over legacy weighted history.
    await openToday(page);
    await startWorkout(page, 'D1');
    // 4. Locate the Weighted Pull-Up <article> card and assert its LAST line
    const weightedCard = page
      .locator('article')
      .filter({ hasText: /weighted pull[- ]up/i })
      .first();
    await expect(weightedCard).toBeVisible({ timeout: 15000 });

    await expect(weightedCard).toContainText('7.5kg');
    await expect(weightedCard).not.toContainText('BW × 10');
    await weightedCard.screenshot({ path: testInfo.outputPath('weighted-pull-up.png') });
  });
});
