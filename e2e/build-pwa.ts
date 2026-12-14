import { resolve } from 'node:path';
import { build } from 'vite';

// Use the production plugins, but never read local env files or serve a prior dist.
export default async function buildPwa() {
  const root = process.cwd();
  try {
    process.chdir(resolve(root, 'apps/web'));
    await build({
      envFile: false,
      logLevel: 'warn',
      build: { outDir: resolve(root, 'test-results/pwa/site'), emptyOutDir: false },
    });
  } finally {
    process.chdir(root);
  }
}
