import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests/e2e', timeout: 120000, expect: { timeout: 10000 },
  workers: 1, retries: 0, forbidOnly: true,
  outputDir: process.env.OPENTRANSAI_REPORT_DIR || 'test-results/e2e',
  reporter: [['list'], ['./tests/e2e/no-skip-reporter.mjs'], ['json', { outputFile: `${process.env.OPENTRANSAI_REPORT_DIR || 'test-results/e2e'}/results.json` }]],
  use: { viewport: { width: 1280, height: 900 }, screenshot: 'only-on-failure', trace: 'retain-on-failure' },
  projects: [{ name: 'browser', testMatch: 'browser.spec.mjs' }, { name: 'extension', testMatch: 'extension.spec.mjs' }],
});
