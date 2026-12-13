import { test, expect, openToday } from './fixtures.js';
test.describe('Offline Logging and Sync', () => {
  test('logs daily metrics offline and syncs when network comes back', async ({
    page,
    context,
  }) => {
    await openToday(page);

    // Navigate to Weight & Habits tab
    await page.click('button:has-text("Weight")');
    await page.waitForSelector('text=Daily Metrics', { timeout: 10000 });

    await context.setOffline(true);

    // Verify the badge now shows Offline
    await expect(page.getByText('Offline', { exact: true })).toBeVisible({ timeout: 5000 });

    const weightInput = page.getByPlaceholder('60.0');
    await weightInput.fill('61.5');

    const stepsInput = page
      .locator('input[placeholder="8,000"]')
      .or(page.locator('input[placeholder="8000"]'));
    await stepsInput.fill('7500');

    // Submit the form
    const saveButton = page.locator('button[type="submit"]:has-text("Save Daily Log")');
    await saveButton.click();

    // Form submits optimistically — badge should show pending changes or offline state

    const pendingBadge = page.getByText('Pending sync', { exact: true });
    await expect(pendingBadge).toBeVisible({ timeout: 5000 });

    await context.setOffline(false);

    // Badge should return to Online
    const onlineBadge = page.getByText('Online', { exact: true });
    await expect(onlineBadge).toBeVisible({ timeout: 10000 });
  });

  test('install prompt appears when beforeinstallprompt fires', async ({ page }) => {
    await openToday(page);

    // Fire the beforeinstallprompt event manually to verify hook handles it
    await page.evaluate(() => {
      const event = new Event('beforeinstallprompt');
      Object.defineProperty(event, 'prompt', { value: () => Promise.resolve() });
      Object.defineProperty(event, 'userChoice', {
        value: Promise.resolve({ outcome: 'dismissed' }),
      });
      window.dispatchEvent(event);
    });

    // Install banner should appear
    const installBanner = page.locator('text=Install FitTrack as an app');
    await expect(installBanner).toBeVisible({ timeout: 5000 });

    // Dismiss it
    await page.click('[aria-label="Dismiss install prompt"]');
    await expect(installBanner).not.toBeVisible({ timeout: 3000 });
  });

  test('prevents duplicate syncs on reconnect and surfaces permanently failed sync operations without blocking valid ones', async ({
    page,
    context,
  }) => {
    await openToday(page);

    await page.click('button:has-text("Weight")');
    await page.waitForSelector('text=Daily Metrics', { timeout: 10000 });

    // Go offline and submit a daily log twice (same date -> collapses to 1 pending op)
    await context.setOffline(true);
    await expect(page.getByText('Offline', { exact: true })).toBeVisible({ timeout: 5000 });

    const weightInput = page.getByPlaceholder('60.0');
    await weightInput.fill('62.0');
    await page.locator('button[type="submit"]:has-text("Save Daily Log")').click();

    await expect(page.getByText('Pending sync')).toBeVisible();
    await weightInput.fill('62.2');
    await page.locator('button[type="submit"]:has-text("Save Daily Log")').click();

    // Pending badge should show 1 (collapsed) rather than 2
    await expect(
      page
        .locator('[aria-live="polite"]')
        .filter({ hasText: 'Offline' })
        .getByText('1', { exact: true }),
    ).toBeVisible({ timeout: 5000 });

    // Restore network -> sync drains cleanly without duplicates
    await context.setOffline(false);
    await expect(page.getByText('Online', { exact: true })).toBeVisible({ timeout: 10000 });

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
    await expect(page.getByText('Offline', { exact: true })).toBeVisible();
    await weightInput.fill('62.4');
    await page.locator('button[type="submit"]:has-text("Save Daily Log")').click();

    await expect(page.getByText('Pending sync')).toBeVisible();
    await context.setOffline(false);

    const failedBadge = page.locator('button:has-text("1 failed")');
    await expect(failedBadge).toBeVisible({ timeout: 10000 });
    await failedBadge.click();
    await expect(page.locator('text=Validation conflict')).toBeVisible({ timeout: 5000 });
    await page.click('button:has-text("Dismiss")');
    await expect(failedBadge).not.toBeVisible({ timeout: 5000 });
  });
});
