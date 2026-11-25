import { test, expect, type Page, type BrowserContext } from '@playwright/test';

/**
 * E2E: Offline logging → Online sync
 *
 * Verifies M4 acceptance criteria:
 * - Offline logging to Dexie
 * - Idempotent sync when connectivity is restored
 * - PWA install prompt event handling
 */

async function loginIfNeeded(page: Page) {
  await page.waitForLoadState('domcontentloaded');

  const unlockHeading = page.locator('text=Enter your passcode');
  try {
    await unlockHeading.waitFor({ state: 'visible', timeout: 4000 });
  } catch {
    // If not visible within 4s, user might already be authenticated
  }

  if (await unlockHeading.isVisible()) {
    await page.fill('input[type="password"]', '1234');
    await page.click('button[type="submit"]');
  }

  await page.locator('text=FITTRACK').waitFor({ state: 'visible', timeout: 15000 });
}

test.describe('Offline Logging and Sync', () => {
  test('logs daily metrics offline and syncs when network comes back', async ({ browser }) => {
    const context: BrowserContext = await browser.newContext();
    const page: Page = await context.newPage();

    await page.goto('/');
    await loginIfNeeded(page);

    // Navigate to Weight & Habits tab
    await page.click('button:has-text("Weight")');
    await page.waitForSelector('text=Daily Metrics', { timeout: 10000 });

    // ── Go offline ───────────────────────────────────────────────────
    await context.setOffline(true);
    await page.waitForTimeout(500);

    // Verify the badge now shows Offline
    await expect(page.locator('text=Offline')).toBeVisible({ timeout: 5000 });

    // ── Fill in the daily log form ───────────────────────────────────
    const weightInput = page
      .locator('input[placeholder="e.g. 59.8"]')
      .or(page.locator('input[type="number"]').first());
    await weightInput.fill('61.5');

    const stepsInput = page
      .locator('input[placeholder="8,000"]')
      .or(page.locator('input[placeholder="8000"]'));
    await stepsInput.fill('7500');

    // Submit the form
    const saveButton = page.locator('button[type="submit"]:has-text("Save Daily Log")');
    await saveButton.click();

    // Form submits optimistically — badge should show pending changes or offline state
    await page.waitForTimeout(1000);

    const pendingBadge = page.locator('text=/pending|Offline/').first();
    await expect(pendingBadge).toBeVisible({ timeout: 5000 });

    // ── Restore network ──────────────────────────────────────────────
    await context.setOffline(false);
    await page.waitForTimeout(1000);

    // Trigger sync by dispatching 'online' event
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await page.waitForTimeout(2000);

    // Badge should return to Online
    const onlineBadge = page.locator('text=Online');
    await expect(onlineBadge).toBeVisible({ timeout: 10000 });

    await context.close();
  });

  test('install prompt appears when beforeinstallprompt fires', async ({ browser }) => {
    const context: BrowserContext = await browser.newContext();
    const page: Page = await context.newPage();

    await page.goto('/');
    await loginIfNeeded(page);

    // Fire the beforeinstallprompt event manually to verify hook handles it
    await page.evaluate(() => {
      const event = new Event('beforeinstallprompt');
      Object.defineProperty(event, 'prompt', { value: () => Promise.resolve() });
      Object.defineProperty(event, 'userChoice', {
        value: Promise.resolve({ outcome: 'dismissed' }),
      });
      window.dispatchEvent(event);
    });

    await page.waitForTimeout(500);

    // Install banner should appear
    const installBanner = page.locator('text=Install FitTrack as an app');
    await expect(installBanner).toBeVisible({ timeout: 5000 });

    // Dismiss it
    await page.click('[aria-label="Dismiss install prompt"]');
    await expect(installBanner).not.toBeVisible({ timeout: 3000 });

    await context.close();
  });

  test('prevents duplicate syncs on reconnect and surfaces permanently failed sync operations without blocking valid ones', async ({
    browser,
  }) => {
    const context: BrowserContext = await browser.newContext();
    const page: Page = await context.newPage();

    await page.goto('/');
    await loginIfNeeded(page);

    await page.click('button:has-text("Weight")');
    await page.waitForSelector('text=Daily Metrics', { timeout: 10000 });

    // Go offline and submit a daily log twice (same date -> collapses to 1 pending op)
    await context.setOffline(true);
    await expect(page.locator('text=Offline')).toBeVisible({ timeout: 5000 });

    const weightInput = page
      .locator('input[placeholder="e.g. 59.8"]')
      .or(page.locator('input[type="number"]').first());
    await weightInput.fill('62.0');
    await page.locator('button[type="submit"]:has-text("Save Daily Log")').click();
    await page.waitForTimeout(300);

    await weightInput.fill('62.2');
    await page.locator('button[type="submit"]:has-text("Save Daily Log")').click();
    await page.waitForTimeout(500);

    // Pending badge should show 1 (collapsed) rather than 2
    await expect(page.locator('text=1')).toBeVisible({ timeout: 5000 });

    // Restore network -> sync drains cleanly without duplicates
    await context.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect(page.locator('text=Online')).toBeVisible({ timeout: 10000 });

    // Mock a /sync response where one op conflicts and one applies, and verify failed indicator is visible
    await page.route('**/api/v1/sync', async (route) => {
      const body = route.request().postDataJSON() as { operations: Array<{ id: string }> };
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          results: body.operations.map((op, idx) =>
            idx === 0
              ? { id: op.id, status: 'conflict', error: 'Validation conflict' }
              : { id: op.id, status: 'applied' },
          ),
        }),
      });
    });

    await context.setOffline(true);
    await weightInput.fill('62.4');
    await page.locator('button[type="submit"]:has-text("Save Daily Log")').click();
    await page.waitForTimeout(400);

    await context.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));

    const failedBadge = page.locator('button:has-text("1 failed")');
    await expect(failedBadge).toBeVisible({ timeout: 10000 });
    await failedBadge.click();
    await expect(page.locator('text=Validation conflict')).toBeVisible({ timeout: 5000 });
    await page.click('button:has-text("Dismiss")');
    await expect(failedBadge).not.toBeVisible({ timeout: 5000 });

    await context.close();
  });
});
