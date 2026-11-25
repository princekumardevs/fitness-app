import { test, expect, type Page } from '@playwright/test';
import jwt from 'jsonwebtoken';

const JWT_SECRET =
  process.env['JWT_SECRET'] ?? 'dc6a35e9194d5e8b9f8bc65da9bf49e755711d816d58cceba91973f534a35bb0';
const AUTH_TOKEN = jwt.sign({ sub: 'single-user' }, JWT_SECRET, { expiresIn: '30d' });
const API_BASE = 'http://localhost:3001/api/v1';

function daysAgo(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}

test.beforeEach(async ({ context }) => {
  await context.addCookies([
    {
      name: 'token',
      value: AUTH_TOKEN,
      domain: 'localhost',
      path: '/',
      httpOnly: true,
      sameSite: 'Lax',
    },
  ]);
});

async function loginIfNeeded(page: Page) {
  await page.waitForLoadState('domcontentloaded');
  const unlockHeading = page.locator('text=Enter your passcode');
  if (await unlockHeading.isVisible({ timeout: 1000 }).catch(() => false)) {
    await page.fill('input[type="password"]', '1234');
    await page.click('button[type="submit"]');
  }
  await page
    .locator('text=FITTRACK')
    .or(page.locator('nav[aria-label="Main navigation"]'))
    .first()
    .waitFor({ state: 'visible', timeout: 15000 });
}

test.describe('Pull-Up Variant Card History Isolation', () => {
  test('Pull A (D2) Weighted Pull-Up card shows only weighted history, never Pull B BW sets', async ({
    page,
  }) => {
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

    // 3. Open the app, select D2 (Pull A) on the Plan day selector, and start workout
    try {
      await page.goto('/');
      await loginIfNeeded(page);

      // If already inside an active workout, go back to Today dashboard
      const backBtn = page.locator('button:has-text("←")').first();
      if (await backBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
        await backBtn.click();
      }

      const daySelector = page.locator('nav[aria-label="Plan day selector"]');
      await daySelector.waitFor({ state: 'visible', timeout: 10000 });
      await daySelector.locator('button:has-text("D2")').click();

      const startOrResumeBtn = page
        .locator('button:has-text("Resume Workout")')
        .or(page.locator('button:has-text("Start Workout")'))
        .first();
      await startOrResumeBtn.waitFor({ state: 'visible', timeout: 10000 });
      await startOrResumeBtn.click();

      // 4. Locate the Weighted Pull-Up <article> card and assert its LAST line
      const weightedCard = page
        .locator('article')
        .filter({ hasText: /weighted pull[- ]up/i })
        .first();
      await expect(weightedCard).toBeVisible({ timeout: 15000 });

      const cardText = await weightedCard.innerText();
      expect(cardText).toContain('7.5kg');
      expect(cardText).not.toContain('BW × 10');

      // Capture screenshot of the verified card for review
      await weightedCard.screenshot({
        path: 'C:/Users/PRINCE/.gemini/antigravity/brain/007cc53b-1de5-410d-baff-9a4441e7b973/weighted-pull-up-card-after.png',
      });
    } finally {
      // Clean up seeded test sessions so local dev DB stays clean
      await page.request.delete(`${API_BASE}/sessions/${d5Session._id}`).catch(() => {});
      await page.request.delete(`${API_BASE}/sessions/${d2Session._id}`).catch(() => {});
    }
  });
});
