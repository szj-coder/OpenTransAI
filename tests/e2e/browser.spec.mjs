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

test('X button geometry, hover and keyboard focus', async ({ page, preview }, info) => {
  const errors = [], measurements = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${preview}/tests/x-browser.html`);
  await expect(page.locator('#run')).toHaveAttribute('data-ready', 'true');
  await page.locator('#native-style').click();
  const native = page.locator('[data-testid=translateTweet]').first();
  const own = page.locator('[data-opentransai-x-entry]').first().getByRole('button', { name: 'OpenTransAI · AI 翻译', exact: true });
  const metrics = () => page.locator('.native-geometry').evaluate(post => {
    const native = post.querySelector('[data-testid=translateTweet]');
    const own = post.querySelector('[data-opentransai-x-entry]').shadowRoot.querySelector('button');
    const read = (button, text) => {
      const css = getComputedStyle(button), rect = button.getBoundingClientRect();
      const range = document.createRange(); range.selectNodeContents(text); const label = range.getBoundingClientRect();
      return { top: rect.top, height: rect.height, textTop: label.top, textHeight: label.height,
        fontSize: getComputedStyle(text).fontSize, lineHeight: getComputedStyle(text).lineHeight,
        background: css.backgroundColor, decoration: css.textDecorationLine, radius: css.borderRadius,
        cursor: css.cursor, transition: css.transitionDuration };
    };
    return { native: read(native, native.querySelector('.native-label > span')), own: read(own, own) };
  });
  for (const setting of [{ width: 1280, height: 900, dark: false }, { width: 1280, height: 900, dark: true }, { width: 360, height: 640, dark: true }]) {
    await page.setViewportSize({ width: setting.width, height: setting.height });
    await page.evaluate(dark => document.documentElement.classList.toggle('dark', dark), setting.dark);
    await page.mouse.move(0, 0);
    await expect(own).toBeVisible();
    const initial = await metrics();
    for (const item of [initial.native, initial.own]) {
      expect(item.height).toBe(22); expect(item.fontSize).toBe('13px'); expect(item.lineHeight).toBe('16px');
    }
    expect(Math.abs(initial.native.top - initial.own.top)).toBeLessThan(.5);
    expect(Math.abs(initial.native.textTop - initial.own.textTop)).toBeLessThan(.5);
    expect(initial.own.textHeight).toBe(initial.native.textHeight);
    expect(initial.own.radius).toBe(initial.native.radius);
    expect(initial.own.transition).toBe(initial.native.transition);
    await native.hover();
    await expect(native).toHaveCSS('background-color', 'rgba(29, 155, 240, 0.1)');
    const nativeHover = await metrics();
    await page.locator('.native-geometry').screenshot({ path: info.outputPath(`native-hover-${setting.width}-${setting.dark}.png`) });
    await own.hover();
    await expect(own).toHaveCSS('background-color', nativeHover.native.background);
    await expect(own).toHaveCSS('text-decoration-line', 'none');
    await expect(own).toHaveCSS('cursor', 'pointer');
    const ownHover = await metrics();
    expect(ownHover.own.height).toBe(initial.own.height); expect(ownHover.own.textTop).toBe(initial.own.textTop);
    await page.locator('.native-geometry').screenshot({ path: info.outputPath(`ai-hover-${setting.width}-${setting.dark}.png`) });
    await page.mouse.move(0, 0);
    await expect(own).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await native.focus(); await page.keyboard.press('Tab'); await page.keyboard.press('Tab');
    await expect(own).toBeFocused(); await expect(own).toHaveCSS('outline-width', '2px'); await expect(own).toHaveCSS('outline-style', 'solid');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    measurements.push({ ...setting, initial, nativeHover, ownHover });
  }
  expect(errors).toEqual([]);
  await info.attach('x-button-measurements', { body: JSON.stringify(measurements, null, 2), contentType: 'application/json' });
});
