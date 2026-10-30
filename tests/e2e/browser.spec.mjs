import { test as base, expect } from '@playwright/test';
import { resolve } from 'node:path';
import { createPreviewServer } from '../../scripts/preview.mjs';
const test = base.extend({
  preview: async ({}, use) => {
    const server = createPreviewServer(resolve(process.env.OPENTRANSAI_TEST_ROOT || '.'));
    await new Promise(done => server.listen(0, '127.0.0.1', done));
    try { await use(`http://127.0.0.1:${server.address().port}`); }
    finally { await new Promise(done => server.close(done)); }
  },
});
const cases = [
  ['image-browser.html', '#run-tests'], ['entry-errors-browser.html', '#run-tests'],
  ['x-browser.html', '#run'], ['reddit-browser.html', '#run'], ['image-entry-performance.html', '#run'],
  ['inline-performance.html', '#run'],
  ...['active-capture', 'visible-entry', 'missing-runtime', 'getURL-throws', 'selection-rejects'].map(mode => [`runtime-browser.html?mode=${mode}`, '#run']),
];
for (const [path, trigger] of cases) test(path, async ({ page, preview }, info) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${preview}/tests/${path}`);
  await expect(page).toHaveTitle(/.+/);
  await expect(page.locator(trigger)).toBeEnabled();
  await page.waitForFunction(selector => { const button = document.querySelector(selector); return button?.dataset.ready === 'true' || typeof button?.onclick === 'function'; }, trigger);
  await page.locator(trigger).evaluate(button => button.click());
  await page.waitForFunction(() => {
    const output = document.querySelector('#results');
    return output?.dataset.complete === 'true' || /\d+\/\d+ 通过；运行错误 \d+$/.test(output?.textContent || '');
  });
  const result = await page.locator('#results').textContent();
  if (!process.env.OPENTRANSAI_TEST_ROOT) {
    const structured = await page.evaluate(() => globalThis.__OpenTransAITestResult);
    const minimum = path.startsWith('runtime-') ? 1 : ({ 'image-browser.html': 47, 'entry-errors-browser.html': 6, 'x-browser.html': 40, 'reddit-browser.html': 37, 'image-entry-performance.html': 6, 'inline-performance.html': 4 })[path];
    expect(structured?.complete).toBe(true); expect(structured.total).toBeGreaterThanOrEqual(minimum);
    expect(structured.failures).toEqual([]); expect(structured.uncaught).toEqual([]);
  }
  expect(result).not.toMatch(/(^|\n)FAIL /);
  expect(result).toMatch(/(^|\n)PASS /);
  expect(result).not.toMatch(/uncaught errors: [1-9]|运行错误 [1-9]/);
  expect(errors).toEqual([]);
  await info.attach('fixture-results', { body: result, contentType: 'text/plain' });
  if (path === 'image-browser.html') {
    for (const size of [{ width: 1280, height: 900 }, { width: 360, height: 640 }]) {
      await page.setViewportSize(size);
      await page.locator('#run-layout').click();
      await expect(page.locator('#layout-results')).toContainText('PASS');
      expect(await page.locator('#layout-results').textContent()).not.toContain('FAIL');
      await page.screenshot({ path: info.outputPath(`layout-${size.width}.png`) });
    }
  }
});
