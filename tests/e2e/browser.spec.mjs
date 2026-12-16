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
      await expect(page.locator('#layout-results')).toHaveAttribute('data-complete', 'true');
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

test('toolbar separates instant settings and drafts, then starts capture on the active page', async ({ page, preview }) => {
  await page.goto(preview + '/preview/popup.html?scenario=toolbar');
  const capture = page.locator('#capture'), form = page.locator('#settings-form');
  await expect(capture).toBeEnabled(); await expect(form).toBeVisible();
  await capture.click(); await expect(page.locator('#notice')).toContainText('请先保存');
  await page.locator('#base-url').fill('https://api.example.test/v1');
  await page.locator('#model').fill('saved-model'); await page.locator('#api-key').fill('fixture-only-key');
  await page.locator('#save').click(); await expect(page.locator('#popup-preview-closed')).toBeVisible();
  await page.reload();
  await expect(page.locator('#service-name')).toHaveText('saved-model'); await expect(form).toBeHidden();
  await page.locator('#enabled').uncheck(); await expect(capture).toBeDisabled();
  await page.locator('#enabled').check(); await expect(capture).toBeEnabled();
  await page.locator('#service-toggle').click();
  await page.locator('#model').fill('unsaved-model');
  await page.locator('#default-language').selectOption('ja'); await expect(page.locator('#default-language')).toBeEnabled();
  await page.reload(); await expect(form).toBeVisible();
  await expect(page.locator('#default-language')).toHaveValue('ja'); await expect(page.locator('#model')).toHaveValue('unsaved-model');
  await page.locator('#discard-draft').click(); await expect(page.locator('#model')).toHaveValue('saved-model');
  await page.locator('#service-toggle').click(); await expect(form).toBeHidden();
  await capture.click();
  await expect(page.locator('body')).toHaveAttribute('data-capture-tab', '7');
  await expect(page.locator('#popup-preview-closed')).toBeVisible();
  await page.goto(preview + '/preview/popup.html?scenario=restricted');
  await expect(capture).toBeVisible(); await expect(capture).toBeDisabled();
  await page.goto(preview + '/preview/popup.html?scenario=standalone');
  await expect(page.locator('#service-toggle')).toBeEnabled(); await expect(capture).toBeHidden();
});

test('diagnostics copy one or all, confirm clear, and select only requested content on clipboard failure', async ({ page, preview }) => {
  await page.goto(preview + '/preview/diagnostics.html?scenario=diagnostics-multiple');
  const entries = page.locator('.diagnostic-entry');
  await expect(entries).toHaveCount(2);
  await entries.first().locator('.copy-entry').click();
  await expect(page.locator('body')).toHaveAttribute('data-copied-entry-count', '1');
  await page.locator('#copy').click();
  await expect(page.locator('body')).toHaveAttribute('data-copied-entry-count', '2');
  page.once('dialog', dialog => dialog.dismiss());
  await page.locator('#clear').click(); await expect(entries).toHaveCount(2);
  page.once('dialog', dialog => dialog.accept());
  await page.locator('#clear').click(); await expect(entries).toHaveCount(0);
  await expect(page.locator('#clear')).toBeDisabled();
  await page.goto(preview + '/preview/diagnostics.html?scenario=diagnostics-copy-fail');
  await page.locator('.copy-entry').click();
  const data = await page.locator('#copy-text').evaluate(el => el.value.slice(el.selectionStart, el.selectionEnd));
  expect(JSON.parse(data).entries).toHaveLength(1); expect(data).not.toContain('fixture-key');
});

test('boundary: a maximum-length service draft survives rapid edits, collapse and denied access without changing live settings', async ({ page, preview }) => {
  await page.setViewportSize({ width: 320, height: 480 });
  await page.goto(preview + '/preview/popup.html?scenario=permission-denied');
  const key = page.locator('#api-key'), toggle = page.locator('#service-toggle'), model = page.locator('#model');
  const sampleKey = 'fixture-'.padEnd(2000, 'k'), sampleModel = 'model-'.padEnd(200, 'x');
  await page.locator('#base-url').fill('https://example.test/v1');
  await key.fill(sampleKey);
  await model.evaluate((field, value) => {
    for (let index = 1; index <= value.length; index++) {
      field.value = value.slice(0, index); field.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }, sampleModel);
  await expect(page.locator('#draft-notice')).toContainText('已暂存');
  await page.locator('#reveal').click(); await expect(key).toHaveAttribute('type', 'text');
  await toggle.click(); await expect(key).toHaveAttribute('type', 'password');
  await expect(page.locator('#service-name')).toHaveText('未配置');
  await toggle.click(); await page.locator('#save').click();
  await expect(page.locator('#notice')).toContainText('未获得');
  await expect(page.locator('#save')).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.reload();
  await expect(key).toHaveAttribute('type', 'password');
  await expect(key).toHaveValue(sampleKey); await expect(model).toHaveValue(sampleModel);
  await page.locator('#discard-draft').click(); await expect(key).toHaveValue('');
  await page.reload();
  await expect(page.locator('#settings-form')).toBeVisible();
  await expect(page.locator('#draft-state')).toBeHidden();
  await expect(key).toHaveValue('');
  await expect(model).not.toHaveValue(sampleModel);
});

test('boundary: session storage failure leaves a recoverable form and explicit save persists independently', async ({ page, preview }) => {
  await page.goto(preview + '/preview/popup.html?scenario=draft-error');
  await page.locator('#base-url').fill('https://example.test/v1');
  await page.locator('#model').fill('draft-recovery');
  await page.locator('#api-key').fill('fixture-only-key');
  await expect(page.locator('#draft-notice')).toContainText('暂存失败');
  await page.locator('#test').click();
  await expect(page.locator('#notice')).toContainText('连接成功');
  await expect(page.locator('#draft-notice')).toContainText('暂存失败');
  await page.locator('#save').click();
  await expect(page.locator('#popup-preview-closed')).toBeVisible();
  await page.reload();
  await expect(page.locator('#service-name')).toHaveText('draft-recovery');
  await expect(page.locator('#draft-state')).toBeHidden();
});
