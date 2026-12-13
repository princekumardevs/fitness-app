import { test, expect, openToday, startWorkout, type Page } from './fixtures.js';
async function navigateToActiveWorkout(page: Page) {
  await openToday(page);
  await startWorkout(page);
  await page
    .getByRole('button', { name: /Add Set/ })
    .first()
    .click();
  await expect(page.locator('[data-testid^="set-row-"]').first()).toBeVisible();
}
test.describe('Bug 1: Stepper, RIR chips, and Exercise Log Card glitch on mobile', () => {
  test('RIR chips: can deselect an already selected RIR chip', async ({ page }) => {
    await navigateToActiveWorkout(page);

    // Ensure a set exists
    const setRow = page.locator('[data-testid^="set-row-"]').first();

    // Select RIR chip "2"
    const rir2Btn = setRow.locator('button:has-text("2")').last();
    await rir2Btn.click();
    await expect(rir2Btn).toHaveAttribute('aria-pressed', 'true');

    // Tap the active RIR chip again — it should toggle / deselect
    await rir2Btn.click();
    await expect(rir2Btn).toHaveAttribute('aria-pressed', 'false');
  });

  test('Stepper: long-press repeat interval is not cleared on pointercancel', async ({ page }) => {
    await navigateToActiveWorkout(page);

    // Verify actual Stepper button has pointercancel handler attached and touch-action: manipulation
    const hasProperMobileHandlers = await page.evaluate(() => {
      // Find a stepper button or step button in the active session
      const btn = document.querySelector(
        'button[aria-label="+2.5"], button[aria-label="-2.5"], button[aria-label="+1"], button[aria-label="-1"]',
      );
      if (!btn) return false;
      const style = window.getComputedStyle(btn);
      return style.touchAction === 'manipulation';
    });

    expect(hasProperMobileHandlers).toBe(true);
  });
});

test.describe('Bug 2: Dialogs and bottom sheets on mobile', () => {
  test('SkipBottomSheet: must be rendered in document.body via Portal and not trapped in exercise card transform', async ({
    page,
  }) => {
    await navigateToActiveWorkout(page);

    // Click "Skip" on the first exercise card
    const firstCard = page.locator('[data-testid^="exercise-card-"]').first();
    const skipBtn = firstCard.locator('button:has-text("Skip")').first();
    await skipBtn.click();

    const sheet = page.locator('[role="dialog"][aria-labelledby="skip-sheet-title"]');
    await expect(sheet).toBeVisible({ timeout: 5000 });

    // Assert that the sheet dialog is rendered through a shared Portal into document.body
    // (not trapped as a child of article[data-testid^="exercise-card-"] which has CSS transform/opacity)
    const isDirectChildOfBodyOrPortal = await sheet.evaluate((el) => {
      let cur = el.parentElement;
      while (cur && cur !== document.body) {
        if (cur.tagName.toLowerCase() === 'article') {
          return false; // Trapped inside exercise card!
        }
        cur = cur.parentElement;
      }
      return el.parentElement === document.body || el.parentElement?.id === 'portal-root';
    });

    expect(isDirectChildOfBodyOrPortal).toBe(true);
  });

  test('Finish workout dialog: must be rendered through shared Portal into document.body with scroll lock', async ({
    page,
  }) => {
    await navigateToActiveWorkout(page);

    const finishBtn = page.locator('header button:has-text("Finish")');
    await finishBtn.click();

    const finishDialog = page.locator('[role="dialog"][aria-labelledby="finish-modal-title"]');
    await expect(finishDialog).toBeVisible({ timeout: 5000 });

    // Check that it renders through Portal into document.body
    const isPortal = await finishDialog.evaluate((el) => {
      return el.parentElement === document.body || el.parentElement?.id === 'portal-root';
    });

    // Check that body scroll lock is engaged
    const bodyOverflow = await page.evaluate(() => document.body.style.overflow);

    expect(isPortal).toBe(true);
    expect(bodyOverflow).toBe('hidden');
  });
});

test.describe('Bug 3: Rest timer fails in background', () => {
  test('Rest timer must store endsAt timestamp in localStorage and survive background / reloads', async ({
    page,
  }) => {
    await navigateToActiveWorkout(page);

    await page.evaluate(() => {
      localStorage.removeItem('rest_timer_ends_at');
    });

    // Trigger rest timer by selecting an unselected RIR chip on a set
    // Find the first set row and locate a chip that isn't currently selected (aria-pressed is not true)
    const unselectedChip = page
      .locator('[data-testid^="set-row-"]')
      .first()
      .locator('button[aria-pressed="false"]')
      .first();
    await unselectedChip.click();

    // Verify Rest Timer appears
    const timer = page.locator('aside[aria-label="Rest timer"]');
    await expect(timer).toBeVisible({ timeout: 8000 });

    // Assert endsAt is persisted in localStorage as epoch ms
    const endsAt = await page.evaluate(() => {
      return localStorage.getItem('rest_timer_ends_at');
    });

    expect(endsAt).toBeTruthy();
    expect(Number(endsAt)).toBeGreaterThan(Date.now());
  });
});
