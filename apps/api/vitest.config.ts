import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    exclude: [...configDefaults.exclude, '**/dist/**'],
    globals: true,
    environment: 'node',
    hookTimeout: 60000,
    testTimeout: 30000,
  },
});
