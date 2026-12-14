import { defineConfig } from '@playwright/test';
import isolated from './playwright.config.js';

export default defineConfig(isolated, {
  testIgnore: [],
  testMatch: '**/*.pwa.spec.ts',
  globalSetup: './e2e/build-pwa.ts',
  outputDir: './test-results/pwa',
  use: { serviceWorkers: 'allow' },
});
