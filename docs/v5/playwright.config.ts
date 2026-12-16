import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: 'prototype.spec.ts',
  outputDir: '../../test-results/v5-prototype',
  timeout: 30_000,
  workers: 2,
  use: {
    baseURL: 'http://127.0.0.1:5185',
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'v5-chromium', use: { browserName: 'chromium' } }],
  webServer: {
    command: 'pnpm exec vite --host 127.0.0.1 --port 5185 --strictPort',
    cwd: fileURLToPath(new URL('../..', import.meta.url)),
    url: 'http://127.0.0.1:5185/docs/v5/prototype.html',
    reuseExistingServer: !process.env.CI,
  },
});
