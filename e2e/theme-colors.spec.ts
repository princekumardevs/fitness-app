/**
 * theme-colors.spec.ts — Playwright E2E: Black-and-white theme enforcement
 *
 * Verifies that no forbidden blue/indigo/sky/violet/cyan color appears in
 * computed styles on the main screens in both light and dark mode.
 *
 * Screens tested: Today (training tab), Session logger, More tab.
 * Screenshots are captured for visual reference.
 *
 * DESIGN.md allowed palette (all monochrome + single danger red):
 *   Light:  #FFFFFF #FAFAFA #F2F2F2 #E4E4E4 #111111 #666666 #444444 #B42318
 *   Dark:   #0A0A0A #161616 #1E1E1E #2C2C2C #F2F2F2 #A0A0A0 #C8C8C8 #F97066
 *   Always allowed: transparent, rgba(0,0,0,*), rgba(255,255,255,*) and
 *                   any grey (R≈G≈B with ≤8 tolerance), danger red
 */

import { test, expect, type Page } from '@playwright/test';
import jwt from 'jsonwebtoken';

const JWT_SECRET = 'dc6a35e9194d5e8b9f8bc65da9bf49e755711d816d58cceba91973f534a35bb0';
const AUTH_TOKEN = jwt.sign({ sub: 'single-user' }, JWT_SECRET, { expiresIn: '30d' });

/**
 * Scans all visible elements on the page and returns any forbidden blue
 * computed color properties found.
 */
async function findForbiddenBlues(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const PROPS = [
      'color',
      'backgroundColor',
      'borderColor',
      'borderTopColor',
      'borderRightColor',
      'borderBottomColor',
      'borderLeftColor',
      'outlineColor',
      'textDecorationColor',
      'fill',
      'stroke',
      'caretColor',
      'accentColor',
    ] as const;

    function parseRgbLocal(str: string) {
      if (!str || str === 'transparent' || str === 'rgba(0, 0, 0, 0)') return null;
      const m = str.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/);
      if (!m) return null;
      return { r: +m[1], g: +m[2], b: +m[3], a: m[4] !== undefined ? +m[4] : 1 };
    }

    function isBlueForbidden(c: { r: number; g: number; b: number; a: number }) {
      if (c.a < 0.05) return false;
      const max = Math.max(c.r, c.g, c.b);
      const min = Math.min(c.r, c.g, c.b);
      const sat = max === 0 ? 0 : (max - min) / max;
      if (sat < 0.12) return false;
      if (c.b > c.r + 20 && c.b > c.g - 10) return true;
      if (c.g > c.r + 20 && c.b > c.r + 20) return true;
      return false;
    }

    const violations: string[] = [];
    const seen = new Set<string>();
    const elements = document.querySelectorAll('*');

    for (const el of elements) {
      if (!(el instanceof HTMLElement) && !(el instanceof SVGElement)) continue;
      // Skip invisible elements
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) continue;

      const style = window.getComputedStyle(el);
      for (const prop of PROPS) {
        const val = style.getPropertyValue(prop.replace(/([A-Z])/g, '-$1').toLowerCase());
        if (!val) continue;
        const parsed = parseRgbLocal(val);
        if (!parsed) continue;
        if (isBlueForbidden(parsed)) {
          const key = `${prop}:${val}`;
          if (!seen.has(key)) {
            seen.add(key);
            const tag = el.tagName.toLowerCase();
            const cls = el.className?.toString().slice(0, 60) ?? '';
            violations.push(`${tag}[${cls}] ${prop}: ${val}`);
          }
        }
      }
    }
    return violations;
  });
}

// ─── Test setup ──────────────────────────────────────────────────────────────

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

async function waitForApp(page: Page) {
  await page.goto('/');
  await page.waitForLoadState('domcontentloaded');
  // Wait for tab bar or main nav as app-ready signal
  await page
    .locator('nav[aria-label="Main navigation"]')
    .or(page.locator('[role="tablist"]'))
    .first()
    .waitFor({ state: 'visible', timeout: 15000 });
}

function setTheme(page: Page, theme: 'light' | 'dark') {
  return page.evaluate((t) => {
    document.documentElement.setAttribute('data-theme', t);
    // Also force color-scheme so browser UI reflects it
    document.documentElement.style.colorScheme = t;
  }, theme);
}

// ─── Tests ───────────────────────────────────────────────────────────────────

for (const mode of ['light', 'dark'] as const) {
  test.describe(`Monochrome theme — ${mode} mode`, () => {
    test(`Today screen: no forbidden blue colours (${mode})`, async ({ page }, testInfo) => {
      await waitForApp(page);
      await setTheme(page, mode);
      await page.waitForTimeout(300); // allow CSS transitions to settle

      // Screenshot for visual reference
      await page.screenshot({
        path: `test-results/theme-${mode}-today.png`,
        fullPage: false,
      });
      testInfo.attach(`today-${mode}`, {
        body: await page.screenshot(),
        contentType: 'image/png',
      });

      const violations = await findForbiddenBlues(page);
      expect(
        violations,
        `Found forbidden blue colors on Today screen (${mode}):\n${violations.join('\n')}`,
      ).toHaveLength(0);
    });

    test(`Session logger: no forbidden blue colours (${mode})`, async ({ page }, testInfo) => {
      await waitForApp(page);
      await setTheme(page, mode);

      // Navigate to session logger — click Start/Resume or Training tab
      const startBtn = page
        .locator('button:has-text("Start Workout")')
        .or(page.locator('button:has-text("Resume Workout")'))
        .or(page.locator('button:has-text("Train Anyway")'))
        .first();

      const hasStart = await startBtn.isVisible({ timeout: 3000 }).catch(() => false);
      if (hasStart) {
        await startBtn.click();
        // Wait for session logger to appear (Quick Log button is a good signal)
        await page
          .locator('text=Quick Log with AI')
          .or(page.locator('[data-testid^="exercise-card-"]'))
          .first()
          .waitFor({ state: 'visible', timeout: 15000 })
          .catch(() => null);
      }

      await page.waitForTimeout(300);

      await page.screenshot({
        path: `test-results/theme-${mode}-session.png`,
        fullPage: false,
      });
      testInfo.attach(`session-${mode}`, {
        body: await page.screenshot(),
        contentType: 'image/png',
      });

      const violations = await findForbiddenBlues(page);
      expect(
        violations,
        `Found forbidden blue colors on Session screen (${mode}):\n${violations.join('\n')}`,
      ).toHaveLength(0);
    });

    test(`More tab: no forbidden blue colours (${mode})`, async ({ page }, testInfo) => {
      await waitForApp(page);
      await setTheme(page, mode);

      // Navigate to "More" tab (volume view)
      const moreTab = page
        .locator('nav[aria-label="Main navigation"] button')
        .filter({ hasText: /more/i })
        .first();
      const hasMore = await moreTab.isVisible({ timeout: 3000 }).catch(() => false);
      if (hasMore) {
        await moreTab.click();
        await page.waitForTimeout(500);
      }

      await page.screenshot({
        path: `test-results/theme-${mode}-more.png`,
        fullPage: false,
      });
      testInfo.attach(`more-${mode}`, {
        body: await page.screenshot(),
        contentType: 'image/png',
      });

      const violations = await findForbiddenBlues(page);
      expect(
        violations,
        `Found forbidden blue colors on More screen (${mode}):\n${violations.join('\n')}`,
      ).toHaveLength(0);
    });
  });
}
