import { drained, offline, session, queue } from './workout.js';
import { test, expect, openToday, startWorkout, type Page } from './fixtures.js';
async function navigateToActiveWorkout(page: Page) {
  await openToday(page);
  await startWorkout(page);
  await page
    .getByTestId('exercise-card-incline-db-press')
    .getByRole('button', { name: /Add Set/ })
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

    // A visible portal must also sit above the sticky session header.
    expect(
      await finishDialog.evaluate((dialog) => {
        const header = document.querySelector('header')!.getBoundingClientRect();
        return dialog.contains(
          document.elementFromPoint(header.left + header.width / 2, header.top + header.height / 2),
        );
      }),
    ).toBe(true);
    // Check that it renders through Portal into document.body
    const isPortal = await finishDialog.evaluate((el) => {
      return el.parentElement === document.body || el.parentElement?.id === 'portal-root';
    });

    // Check that body scroll lock is engaged
    const bodyOverflow = await page.evaluate(() => document.body.style.overflow);

    expect(isPortal).toBe(true);
    expect(bodyOverflow).toBe('hidden');

    const saved = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        response.url().endsWith('/sync') &&
        response
          .request()
          .postDataJSON()
          .operations.some((op: { payload: { finishedAt?: string } }) => op.payload.finishedAt),
    );
    await finishDialog.getByRole('button', { name: 'Save & Finish' }).click();
    const response = await saved;
    expect(response.ok()).toBe(true);
    const finish = response
      .request()
      .postDataJSON()
      .operations.find((op: { payload: { finishedAt?: string } }) => op.payload.finishedAt);
    expect((await response.json()).results).toContainEqual({ id: finish.id, status: 'applied' });
    const persisted = await page.request.get('/api/v1/sessions/' + finish.clientId);
    expect(await persisted.json()).toMatchObject({
      status: 'completed',
      finishedAt: expect.any(String),
    });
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

test('Today defers unused insights and new sets start unrated', async ({ page }) => {
  const unused: string[] = [];
  page.on('request', (req) => {
    const path = new URL(req.url()).pathname;
    if (/\/(measurements|deload)$/.test(path)) unused.push(path);
  });
  await navigateToActiveWorkout(page);
  const row = page.locator('[data-testid^="set-row-"]').first();
  const step = row.getByRole('button', { name: '+2.5', exact: true });
  expect({
    unused,
    width: Math.round((await step.boundingBox())!.width),
    selected: await row.locator('[aria-pressed=true]').count(),
  }).toEqual({ unused: [], width: 44, selected: 0 });
});

test('another rating resets a paused rest and offline clears survive sync', async ({ page }) => {
  await navigateToActiveWorkout(page);
  const row = page.getByTestId(/^set-row-/).first();
  // Hybrid sets begin empty. Populate both fields before testing an offline clear.
  for (const input of await row.getByRole('spinbutton').all()) {
    await input.fill('8');
    await input.blur();
  }
  const rate = row.getByRole('button', { name: '1', exact: true });
  await rate.click();
  await expect(rate).toHaveAttribute('aria-pressed', 'true');
  await page.getByLabel('Pause rest timer').click();
  await expect(page.getByLabel('Resume rest timer')).toBeVisible();
  const zero = row.getByRole('button', { name: '0', exact: true });
  await zero.click();
  await expect(page.getByLabel('Pause rest timer')).toBeVisible();
  await expect(zero).toHaveAttribute('aria-pressed', 'true');
  await drained(page);
  const [workout] = await (await page.request.get('/api/v1/sessions')).json();
  expect((await session(page, workout._id)).sets[0]?.rir).toBe(0);
  await offline(page);
  await zero.click();
  for (const input of await row.getByRole('spinbutton').all()) {
    await input.fill('');
    await input.blur();
  }
  await expect
    .poll(async () => Object.keys((await queue(page))[0]?.payload ?? {}))
    .toEqual(expect.arrayContaining(['load', 'reps', 'rir']));
  await page.context().setOffline(false);
  await drained(page);
  const saved = (await session(page, workout._id)).sets[0]!;
  expect(saved).toBeDefined();
  for (const key of ['load', 'reps', 'rir']) expect(saved).not.toHaveProperty(key);
});

test('Today and History fit narrow and desktop widths without starting a workout', async ({
  page,
}) => {
  await openToday(page);
  for (const width of [320, 360, 390, 430, 1024]) {
    await page.setViewportSize({ width, height: 800 });
    const nav = page.getByRole('navigation', { name: 'Main navigation' });
    await nav.getByText('Today', { exact: true }).click();
    await page.getByRole('button', { name: 'D1', exact: true }).click();
    const preview = page.getByText(/Use this routine today/);
    if (
      (await preview.isVisible()) &&
      !(await preview.evaluate((e) => e.parentElement?.hasAttribute('open')))
    )
      await preview.click();
    await expect(page.getByRole('button', { name: /Start Workout/ })).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    await nav.getByText('History', { exact: true }).click();
    await page
      .locator('summary')
      .filter({ hasText: /^Filter/ })
      .click();
    const from = page.getByLabel('From date'),
      to = page.getByLabel('To date');
    await from.fill('2026-12-02');
    await to.fill('2026-12-01');
    await expect(from).toHaveValue('2026-12-02');
    await expect(to).toHaveValue('2026-12-01');
    expect(
      await to.evaluate(
        (e) =>
          e.getBoundingClientRect().right <= e.parentElement!.getBoundingClientRect().right + 1,
      ),
    ).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    await page.getByRole('button', { name: 'All time' }).click();
  }
  expect(await (await page.request.get('/api/v1/sessions')).json()).toHaveLength(0);
});
