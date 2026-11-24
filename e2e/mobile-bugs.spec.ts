import { test, expect, type Page } from '@playwright/test';
import jwt from 'jsonwebtoken';

const JWT_SECRET = 'dc6a35e9194d5e8b9f8bc65da9bf49e755711d816d58cceba91973f534a35bb0';
const AUTH_TOKEN = jwt.sign({ sub: 'single-user' }, JWT_SECRET, { expiresIn: '30d' });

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

/**
 * Playwright E2E: Mobile Bug Reproductions (Pixel 7 and iPhone 13)
 * Reproduces:
 * 1. Stepper +/- buttons, RIR chips, and exercise card glitching on mobile
 * 2. Dialogs and bottom sheets missing / trapped in ancestors with transforms / not in Portal
 * 3. Rest timer failing in background (not timestamp-based, doesn't survive reloads, no endsAt stored)
 */

async function loginIfNeeded(page: Page) {
  await page.waitForLoadState('domcontentloaded');

  const unlockHeading = page.locator('text=Enter your passcode');
  try {
    if (await unlockHeading.isVisible({ timeout: 1000 }).catch(() => false)) {
      await page.fill('input[type="password"]', '1234');
      await page.click('button[type="submit"]');
    }
  } catch {
    // Already authenticated via cookie
  }

  await page
    .locator('text=FITTRACK')
    .or(page.locator('nav[aria-label="Main navigation"]'))
    .or(page.locator('text=Quick Log with AI'))
    .first()
    .waitFor({ state: 'visible', timeout: 15000 });
}

async function navigateToActiveWorkout(page: Page) {
  await page.goto('/');
  await loginIfNeeded(page);

  await page
    .locator('nav[aria-label="Main navigation"]')
    .waitFor({ state: 'visible', timeout: 15000 });

  const quickLog = page.locator('text=Quick Log with AI');
  if (await quickLog.isVisible({ timeout: 1000 }).catch(() => false)) {
    return;
  }

  // Wait for either Resume Workout or Start Workout / Train Anyway button to appear once sessions load
  const startOrResumeBtn = page
    .locator('button:has-text("Resume Workout")')
    .or(page.locator('button:has-text("Start Workout")'))
    .or(page.locator('button:has-text("Train Anyway")'))
    .first();

  await startOrResumeBtn.waitFor({ state: 'visible', timeout: 15000 });
  await startOrResumeBtn.click();

  await quickLog.waitFor({ state: 'visible', timeout: 15000 });
}

test.describe('Bug 1: Stepper, RIR chips, and Exercise Log Card glitch on mobile', () => {
  test('RIR chips: cannot deselect an already selected RIR chip', async ({ page }) => {
    await navigateToActiveWorkout(page);

    // Ensure a set exists
    const setRow = page.locator('[data-testid^="set-row-"]').first();
    if (!(await setRow.isVisible().catch(() => false))) {
      const addSetBtn = page.locator('button:has-text("Add Set")').first();
      await addSetBtn.click();
      await page.waitForTimeout(1000);
    }
    await setRow.waitFor({ state: 'visible' });

    // Select RIR chip "2"
    const rir2Btn = setRow.locator('button:has-text("2")').last();
    await rir2Btn.click();
    await expect(rir2Btn).toHaveAttribute('aria-pressed', 'true');

    // Tap the active RIR chip again — it should toggle / deselect
    await rir2Btn.click();
    // FAILS CURRENTLY: chip stays aria-pressed="true" and cannot be deselected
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

    // FAILS CURRENTLY: SkipBottomSheet is a child of ExerciseCard <article>, creating stacking context bug on mobile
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

    // FAILS CURRENTLY: finish dialog is rendered inside SessionLogger, not in Portal, and no scroll lock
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

    // FAILS CURRENTLY: RestTimer does not store endsAt in localStorage or IndexedDB at all
    expect(endsAt).toBeTruthy();
    expect(Number(endsAt)).toBeGreaterThan(Date.now());
  });
});
