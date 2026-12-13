import { defineConfig, devices } from '@playwright/test';

// Only pass OS essentials to workers, browsers and their child processes.
const allowed =
  /^(PATH|PATHEXT|SYSTEMROOT|WINDIR|COMSPEC|TEMP|TMP|TMPDIR|HOME|USERPROFILE|LOCALAPPDATA|APPDATA|PROGRAMFILES.*|SYSTEMDRIVE|LANG|CI|DISPLAY|XDG_RUNTIME_DIR|TEST_WORKER_INDEX|TEST_PARALLEL_INDEX|FORCE_COLOR)$/i;
for (const key of Object.keys(process.env)) {
  if (!allowed.test(key)) delete process.env[key];
}

export default defineConfig({
  testDir: './e2e',
  testIgnore: '**/*.pwa.spec.ts',
  workers: 1,
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  use: { serviceWorkers: 'block', actionTimeout: 8000 },
  projects: [
    { name: 'Pixel 7', use: { ...devices['Pixel 7'], browserName: 'chromium' } },
    { name: 'iPhone 13', use: { ...devices['iPhone 13'], browserName: 'webkit' } },
  ],
});
