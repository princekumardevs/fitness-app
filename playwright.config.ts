import { defineConfig, devices } from '@playwright/test';

/**
 * Playwright E2E config — tests live in e2e/.
 * No tests exist yet (added from M4 onwards).
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 2 : 0,
  reporter: 'html',
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'Pixel 7',
      use: {
        ...devices['Pixel 7'],
      },
    },
    {
      name: 'iPhone 13',
      use: {
        ...devices['iPhone 13'],
        defaultBrowserType: 'chromium',
      },
    },
  ],
  webServer: [
    {
      command: 'npm run dev --workspace=apps/api',
      port: 3001,
      reuseExistingServer: !process.env['CI'],
    },
    {
      command: 'npm run dev --workspace=apps/web',
      port: 5173,
      reuseExistingServer: !process.env['CI'],
    },
  ],
});
