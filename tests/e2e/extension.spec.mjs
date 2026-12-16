import { test as base, expect, chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, cp, readFile, writeFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { filesUnder, sha256 } from '../../scripts/artifacts.mjs';
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jOQAAAABJRU5ErkJggg==', 'base64');
const xHTML = '<!doctype html><title>X fixture</title><article data-testid="tweet"><a href="https://x.com/example/status/100">Example</a><div data-testid="tweetText">Hello from the source post.</div></article>';
const redditHTML = '<!doctype html><title>Reddit fixture</title><shreddit-post id="t3_100" permalink="/r/example/100"><a slot="title" href="/r/example/100">A useful title</a><div slot="text-body" class="md"><p>Useful original paragraph.</p></div></shreddit-post>';
const documentHTML = '<!doctype html><title>OpenTransAI real extension fixture</title><p id="source">Hello, world! Stay curious.</p><img id="image" width="100" height="100"><div style="height:1200px"></div>';
const maxTranslation = '开头' + '长𠀀'.repeat(49_998) + '结尾';
const sessions = new WeakMap();
async function cdpFor(page) { if (!sessions.has(page)) sessions.set(page, await page.context().newCDPSession(page)); return sessions.get(page); }
async function widget(page, rootId, selector, action = 'read', value) {
  const cdp = await cdpFor(page), { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
  const find = node => {
    const attrs = node.attributes || [];
    if (attrs.some((value, i) => i % 2 === 0 && value === 'id' && attrs[i + 1] === rootId)) return node;
    for (const child of [...node.children || [], ...node.shadowRoots || []]) { const value = find(child); if (value) return value; }
    return null;
  };
  const host = find(root); if (!host?.shadowRoots?.length) return null;
  const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: host.shadowRoots[0].nodeId, selector });
  if (!nodeId) return null;
  const { object } = await cdp.send('DOM.resolveNode', { nodeId });
  try {
    if (action === 'change') {
      await cdp.send('Runtime.callFunctionOn', { objectId: object.objectId, functionDeclaration: 'function(value){this.value=value;this.dispatchEvent(new Event("change",{bubbles:true}));}', arguments: [{ value }] });
      return;
    }
    const { result } = await cdp.send('Runtime.callFunctionOn', { objectId: object.objectId, functionDeclaration: 'function(){const r=this.getBoundingClientRect();return {text:this.textContent,value:this.value,lang:this.lang,scrollTop:this.scrollTop,overflowX:this.scrollWidth-this.clientWidth,hidden:this.hidden,disabled:this.disabled,x:r.x+r.width/2,y:r.y+r.height/2,width:r.width,height:r.height}}', returnByValue: true });
    if (action === 'click') { assert(!result.value.hidden && !result.value.disabled && result.value.width > 0, 'Widget is not actionable'); await page.mouse.click(result.value.x, result.value.y); }
    return result.value;
  } finally { await cdp.send('Runtime.releaseObject', { objectId: object.objectId }).catch(() => {}); }
}
const panel = (page, selector, action) => widget(page, 'opentransai-root', selector, action);
const selectTarget = (page, value) => widget(page, 'opentransai-root', 'select', 'change', value);
const test = base.extend({
  authorized: [true, { option: true }],
  fresh: [false, { option: true }],
  app: async ({ authorized, fresh }, use, info) => {
    const work = await mkdtemp(join(tmpdir(), 'opentransai-e2e-'));
    let mode = 'normal', requests = 0, aborted = 0;
    const server = createServer(async (req, res) => {
      if (req.url.startsWith('/image')) { res.writeHead(200, { 'Content-Type': 'image/png' }); res.end(png); return; }
      if (req.method !== 'POST') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(documentHTML); return; }
      const behavior = mode; // A later test action should not change an in-flight response.
      requests++; req.setEncoding('utf8');
      let body = ''; for await (const chunk of req) body += chunk;
      const payload = JSON.parse(body);
      if (Array.isArray(payload.messages?.[1]?.content)) {
        const recognized = behavior === 'chinese-ocr'
          ? { text: '头发和发展', sourceLanguage: 'zh-Hans', warnings: [] }
          : { text: 'Hello picture.', sourceLanguage: 'en', warnings: [] };
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(recognized) } }] }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      const plain = payload.messages?.[0]?.content.includes('Return ONLY the translated text');
      const imageTranslation = behavior === 'chinese-ocr' ? 'Hair and development.' : '图片译文完成。';
      const input = JSON.parse(payload.messages[1].content);
      let result = { sourceLanguage: 'en', targetLanguage: 'zh-CN', translation: '第一段，译文完成。' };
      if (input.text === 'getUserID' && input.words === 'get User ID') {
        result = { ...result, translation: '获取用户 ID' };
        if (payload.messages[0].content.includes('Translate to en (')) result = { ...result, targetLanguage: 'en', translation: 'Get user ID' };
      }
      if (behavior === 'max-output') result.translation = maxTranslation;
      const text = plain ? imageTranslation : JSON.stringify(result);
      const split = plain ? 2 : text.indexOf(result.translation) + 3;
      const event = content => `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`;
      if (behavior === 'before-first') {
        res.on('close', () => { if (!res.writableEnded) aborted++; });
        res.flushHeaders(); return;
      }
      res.write(event(text.slice(0, split)));
      const timer = setTimeout(() => {
        if (behavior === 'broken') { res.destroy(); return; }
        if (behavior !== 'hold') res.end(event(text.slice(split)) + 'data: [DONE]\n\n');
      }, 350);
      res.on('close', () => { clearTimeout(timer); if (!res.writableEnded) aborted++; });
    });
    await new Promise(done => server.listen(0, '127.0.0.1', done));
    const origin = `http://127.0.0.1:${server.address().port}`;
    const original = resolve(process.env.OPENTRANSAI_EXTENSION_ROOT || 'extension'), extension = join(work, 'extension');
    await cp(original, extension, { recursive: true });
    const manifest = JSON.parse(await readFile(join(extension, 'manifest.json')));
    if (authorized) {
      assert(!manifest.host_permissions, 'Test grant must be an explicit, bounded manifest-only difference');
      await writeFile(join(extension, 'manifest.json'), JSON.stringify({ ...manifest, host_permissions: ['http://127.0.0.1/*'] }, null, 2) + '\n');
    }
    for (const file of await filesUnder(original)) if (file !== 'manifest.json') assert.equal(sha256(await readFile(join(original, file))), sha256(await readFile(join(extension, file))));
    const copied = JSON.parse(await readFile(join(extension, 'manifest.json'))); if (authorized) delete copied.host_permissions; assert.deepEqual(copied, manifest);
    const context = await chromium.launchPersistentContext(join(work, 'profile'), { channel: 'chromium', headless: true, viewport: { width: 1280, height: 900 }, args: ['--disable-extensions-except=' + extension, '--load-extension=' + extension] });
    const errors = []; context.on('page', page => page.on('pageerror', error => errors.push(error.message)));
    await context.route('https://x.com/**', route => route.fulfill({ contentType: 'text/html', body: xHTML }));
    await context.route('https://www.reddit.com/**', route => route.fulfill({ contentType: 'text/html', body: redditHTML }));
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    const id = new URL(worker.url()).host;
    const configure = async () => worker.evaluate(async baseUrl => {
      await chrome.storage.local.set({ privacyConsentVersion: 1, configurationRevision: 'e2e-config', settings: { provider: 'openai', baseUrl, model: 'fixture-model', defaultLanguage: 'zh-CN', enabled: true } });
      await chrome.storage.session.set({ serviceKey: { configRevision: 'e2e-config', provider: 'openai', baseUrl, apiKey: 'fixture-only-key' } });
    }, authorized ? origin + '/v1' : 'https://ungranted.invalid/v1');
    if (!fresh) await configure();
    const page = await context.newPage(); await page.goto(origin + '/page');
    const tabId = await worker.evaluate(async () => (await chrome.tabs.query({ active: true, currentWindow: true }))[0].id);
    // A document can finish loading while the worker is still checking consent.
    // Wait for the actual content script before synthesizing input.
    const waitForEntry = async id => expect.poll(() => worker.evaluate(async tabId =>
      (await chrome.tabs.sendMessage(tabId, { type: 'CAPTURE_SUPPORTED' }, { frameId: 0 }).catch(() => null))?.ok, id)).toBe(true);
    if (!fresh) await waitForEntry(tabId);
    const popup = async () => { const page = await context.newPage(); await page.goto(`chrome-extension://${id}/popup.html`); return page; };
    const restart = async () => {
      await worker.evaluate(() => { globalThis.__restartMarker = true; });
      const cdp = await cdpFor(page); await cdp.send('ServiceWorker.enable'); await cdp.send('ServiceWorker.stopAllWorkers');
      const wake = await popup(); await wake.evaluate(() => chrome.runtime.sendMessage({ type: 'STATUS' }));
      await expect.poll(() => worker.evaluate(() => Boolean(globalThis.__restartMarker))).toBe(false);
    };
    try {
      await use({ context, worker, page, origin, id, tabId, popup, restart, errors, mode: value => { mode = value; }, counts: () => ({ requests, aborted }),
        async select(tab = page) {
          if (tab !== page) await waitForEntry(await worker.evaluate(async () => (await chrome.tabs.query({ active: true, currentWindow: true }))[0].id));
          await tab.evaluate(() => { const text = document.querySelector('#source'), range = document.createRange(); range.selectNodeContents(text); getSelection().removeAllRanges(); getSelection().addRange(range); text.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, composed: true, clientX: 40, clientY: 40 })); });
          await expect.poll(() => widget(tab, 'opentransai-entry', '.translate').then(x => x?.width > 0)).toBe(true);
          await widget(tab, 'opentransai-entry', '.translate', 'click');
        },
      });
      expect(errors).toEqual([]);
    } finally {
      if (info.status !== info.expectedStatus) await page.screenshot({ path: info.outputPath('extension.png') }).catch(() => {});
      await context.close(); server.closeAllConnections(); await new Promise(done => server.close(done)); await rm(work, { recursive: true, force: true });
    }
  },
});
// Observe the first paint, before the stream or a later ResizeObserver can correct it.
async function observeOpening(page, resize = false) {
  await page.evaluate(resize => {
    window.firstPanel = null;
    document.addEventListener('beforetoggle', event => {
      if (event.target.id !== 'opentransai-root' || event.newState !== 'open') return;
      if (resize) window.dispatchEvent(new Event('resize'));
      requestAnimationFrame(() => { window.firstPanel = event.target.getBoundingClientRect().toJSON(); });
    }, true);
  }, resize);
}
async function checkOpening(page, info, name, selection, above = false) {
  await page.waitForFunction(() => window.firstPanel);
  const first = await page.evaluate(() => window.firstPanel);
  await expect.poll(() => panel(page, '.status').then(x => x?.text)).toBe('AI 译文');
  const final = await page.locator('#opentransai-root').boundingBox();
  await info.attach(name, { body: JSON.stringify({ selection, first, final }), contentType: 'application/json' });
  await page.screenshot({ path: info.outputPath(name + '.png') });
  for (const rect of [first, final]) {
    const maxX = page.viewportSize().width - rect.width - 12;
    expect(rect.x).toBeGreaterThanOrEqual(Math.min(maxX, Math.max(12, selection.x)) - 2);
    expect(rect.x).toBeLessThanOrEqual(Math.min(maxX, selection.x + selection.width) + 2);
    const gap = above ? selection.y - rect.y - rect.height : rect.y - selection.y - selection.height;
    expect(Math.abs(gap - 10)).toBeLessThan(2);
  }
  await page.keyboard.press('Escape');
  await expect(page.locator('#opentransai-root')).toBeHidden();
  await page.evaluate(() => { window.firstPanel = null; });
}
test.describe('MV3 privacy', () => {
  test.use({ fresh: true });
  test('first use, bilingual offline policy, withdrawal and renewed consent', async ({ app }, info) => {
    const { page, context, worker } = app;
    const posts = await context.newPage();
    await posts.goto('https://x.com/home');
    const entry = posts.locator('[data-opentransai-x-entry]');
    const popup = await app.popup();
    await popup.setViewportSize({ width: 400, height: 600 });
    await expect(popup.locator('#consent')).toBeVisible();
    await expect(popup.locator('#controls')).toBeHidden();
    await popup.locator('body').screenshot({ path: info.outputPath('first-use.png') });
    const selectWord = async () => {
      await page.bringToFront();
      await page.locator('#source').dblclick({ position: { x: 17, y: 8 } });
      expect(await page.evaluate(() => getSelection().toString().trim())).toBe('Hello');
    };
    await selectWord();
    const [policy] = await Promise.all([context.waitForEvent('page'), popup.locator('.privacy-link').click()]);
    await expect(policy).toHaveURL('chrome-extension://' + app.id + '/privacy/index.html');
    await policy.setViewportSize({ width: 360, height: 640 });
    for (const [language, title] of [['zh', '隐私政策'], ['en', 'Privacy Policy'], ['zh', '隐私政策']]) {
      await policy.locator('a[href="#' + language + '"]').click();
      await expect(policy.getByRole('heading', { level: 1 })).toHaveText(title);
      expect(await policy.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    expect(await policy.evaluate(() => performance.getEntriesByType('resource').filter(r => /^https?:/.test(r.name)))).toEqual([]);
    await policy.close();
    await expect(entry).toHaveCount(0);
    await expect(page.locator('#opentransai-entry')).toHaveCount(0);
    await Promise.all([popup.waitForEvent('close'), popup.locator('#decline').click()]);
    expect(await worker.evaluate(() => chrome.storage.local.get('privacyConsentVersion'))).toEqual({});
    const second = await app.popup();
    await second.locator('#agree').click();
    await expect(second.locator('#settings-form')).toBeVisible();
    await expect(entry).toBeVisible();
    await selectWord();
    await expect(page.locator('#opentransai-entry')).toBeVisible();
    await second.locator('#revoke').click();
    await second.locator('#proceed').click();
    await expect(second.locator('#consent')).toBeVisible();
    await expect(entry).toHaveCount(0);
    await expect(page.locator('#opentransai-entry')).toBeHidden();
    await second.locator('#agree').click();
    await expect(entry).toHaveCount(1);
    expect(app.counts().requests).toBe(0);
  });
  test('saved and draft credentials stay in session memory and clearing is explicit', async ({ app }, info) => {
    const popup = await app.popup(), key = 'fixture-only-privacy-key';
    await popup.locator('#agree').click();
    await popup.setViewportSize({ width: 400, height: 600 });
    await expect(popup.locator('#settings-form')).toBeVisible();
    await popup.locator('body').screenshot({ path: info.outputPath('settings.png') });
    await popup.locator('#base-url').fill(app.origin + '/v1');
    await popup.locator('#model').fill('fixture-model');
    await popup.locator('#api-key').fill(key);
    await expect(popup.locator('#draft-notice')).toContainText('已暂存');
    const stored = () => app.worker.evaluate(async () => ({
      local: await chrome.storage.local.get(null), session: await chrome.storage.session.get(['settingsDraft', 'serviceKey']),
    }));
    const draft = await stored();
    expect(draft.session.settingsDraft.draft.apiKey).toBe(key);
    expect(JSON.stringify(draft.local)).not.toContain(key);
    await popup.locator('#test').click();
    await expect(popup.locator('#notice')).toContainText('连接成功');
    expect(app.counts().requests).toBe(1);
    await Promise.all([popup.waitForEvent('close'), popup.locator('#save').click()]);
    const saved = await stored();
    expect(JSON.stringify(saved.local)).not.toContain(key);
    expect(saved.session.serviceKey.apiKey).toBe(key);
    expect(saved.session.settingsDraft).toBeUndefined();
    const editor = await app.popup();
    await editor.locator('#service-toggle').click();
    await expect(editor.locator('#api-key')).toHaveValue(key);
    await editor.locator('#base-url').fill('https://example.invalid/v1');
    await expect(editor.locator('#api-key')).toHaveValue('');
    await editor.locator('#discard-draft').click();
    await expect(editor.locator('#api-key')).toHaveValue(key);
    await editor.locator('#clear-service').click();
    await editor.locator('#cancel-action').click();
    expect((await stored()).session.serviceKey.apiKey).toBe(key);
    const other = await app.popup();
    await other.locator('#service-toggle').click();
    await other.locator('#reveal').click();
    await expect(other.locator('#api-key')).toHaveValue(key);
    await editor.locator('#clear-service').click();
    await editor.locator('#proceed').click();
    await expect(editor.locator('#notice')).toContainText('已清除');
    await expect(editor.locator('#api-key')).toHaveValue('');
    await expect(other.locator('#api-key')).toHaveValue('');
    await expect(other.locator('#base-url')).toHaveValue('');
    expect((await stored()).session).toEqual({});
    expect(app.counts().requests).toBe(1);
  });
});
test('MV3 text starts beside each selection even when the page resizes during popover opening', async ({ app }, info) => {
  const { page } = app;
  await observeOpening(page, true);
  const text = page.locator('#source');
  for (const [x, y, above] of [[296, 364, false], [1080, 838, true], [70, 213, false]]) {
    await text.evaluate((node, [x, y]) => {
      node.style.cssText = `position:fixed;margin:0;left:${x}px;top:${y}px;font:20px/28px system-ui`;
      node.textContent = 'Northwind';
    }, [x, y]);
    await text.dblclick();
    const selection = await page.evaluate(() => getSelection().getRangeAt(0).getBoundingClientRect().toJSON());
    await page.locator('#opentransai-entry').click();
    await checkOpening(page, info, 'text-' + y, selection, above);
  }
  expect(app.counts().requests).toBe(3);
});
test('MV3 entry errors keep the keyboard selection position without asking the model', async ({ app }) => {
  const { page } = app;
  await observeOpening(page);
  await page.evaluate(() => {
    const field = document.createElement('textarea');
    field.style.cssText = 'position:fixed;left:250px;top:330px;width:240px;height:64px';
    field.value = 'a'.repeat(100001); document.body.append(field); field.focus();
  });
  await page.keyboard.press('ControlOrMeta+a');
  const box = await page.locator('textarea').boundingBox();
  await page.locator('#opentransai-entry').click();
  await page.waitForFunction(() => window.firstPanel);
  const first = await page.evaluate(() => window.firstPanel);
  expect(first.x).toBe(box.x);
  expect(first.y).toBe(box.y + box.height + 10);
  expect((await panel(page, '.error')).text).toContain('限制');
  expect(app.counts().requests).toBe(0);
});
test('MV3 maps single and nested cross-origin selections through scaled frame borders before first paint', async ({ app }, info) => {
  const { page, context } = app;
  await context.route('https://nested.example/**', route => route.fulfill({ contentType: 'text/html', body: documentHTML }));
  await context.route('https://reader.example/**', route => route.fulfill({ contentType: 'text/html', body:
    '<!doctype html><span style="position:absolute;left:100px;top:90px;font:20px system-ui">Northwind</span>' +
    '<iframe style="position:absolute;left:145px;top:190px;width:540px;height:280px;border:4px solid" src="https://nested.example/book"></iframe>' }));
  await observeOpening(page);
  await page.evaluate(() => {
    const sibling = document.createElement('iframe'); sibling.hidden = true;
    const frame = document.createElement('iframe'); frame.id = 'reader';
    frame.style.cssText = 'position:fixed;left:93px;top:115px;width:900px;height:620px;border:6px solid;transform-origin:top left;transform:scale(0.8)';
    frame.src = 'https://reader.example/article';
    document.body.append(sibling, frame);
  });
  const outer = page.frameLocator('#reader'), inner = outer.frameLocator('iframe');
  await inner.locator('#source').evaluate(node => {
    node.style.cssText = 'position:absolute;left:84px;top:75px;margin:0;font:20px system-ui';
    node.textContent = 'Evergreen';
  });
  // Each out-of-process frame checks consent independently. The top-level
  // toolbar probe cannot tell us when a child has installed its listeners.
  for (const child of [page.frame({ url: 'https://reader.example/article' }), page.frame({ url: 'https://nested.example/book' })]) {
    const cdp = await context.newCDPSession(child);
    let contextId;
    cdp.on('Runtime.executionContextCreated', ({ context }) => {
      if (context.origin === 'chrome-extension://' + app.id) contextId = context.id;
    });
    await cdp.send('Runtime.enable');
    await expect.poll(async () => contextId && (await cdp.send('Runtime.evaluate', { contextId, expression: 'globalThis.OpenTransAIPage?.enabled' })).result.value).toBe(true);
    await cdp.detach();
  }
  // Drive the pointer in top-level pixels. Locator.click does not account
  // for the transform on an out-of-process iframe in this browser.
  for (const [frame, name, dx, dy] of [[outer, 'frame', 0, 0], [inner, 'nested', 145 + 4, 190 + 4]]) {
    const project = r => ({
      x: 93 + (6 + dx + r.x) * .8, y: 115 + (6 + dy + r.y) * .8,
      width: r.width * .8, height: r.height * .8,
    });
    const word = project(await frame.locator(name === 'frame' ? 'span' : '#source').evaluate(node => node.getBoundingClientRect().toJSON()));
    await page.mouse.dblclick(word.x + word.width / 2, word.y + word.height / 2);
    const entry = frame.locator('#opentransai-entry');
    await expect(entry).toBeVisible();
    const selection = project(await entry.evaluate(() => getSelection().getRangeAt(0).getBoundingClientRect().toJSON()));
    const icon = project(await entry.evaluate(node => node.getBoundingClientRect().toJSON()));
    await page.mouse.click(icon.x + icon.width / 2, icon.y + icon.height / 2);
    await checkOpening(page, info, name, selection);
    await expect(frame.locator('#opentransai-root')).toHaveCount(0);
  }
  expect(app.counts().requests).toBe(2);
});
test('real MV3 selection streams and cancellation rejects late content', async ({ app }) => {
  app.mode('hold'); await app.select();
  await expect.poll(() => panel(app.page, '.translation').then(x => x?.text)).toContain('第一段');
  await panel(app.page, '.cancel', 'click');
  await expect.poll(() => panel(app.page, '.status').then(x => x?.text)).toContain('已取消');
  await expect.poll(() => app.counts().aborted).toBe(1);
  expect(await panel(app.page, '.translation').then(x => x.text)).toBe('第一段');
});
test('MV3 splits a selected name without changing the original and offers case conversion only for finished English', async ({ app }) => {
  const { page } = app;
  await page.locator('#source').evaluate(node => { node.textContent = 'getUserID'; });
  await app.select();
  await expect.poll(() => panel(page, '.translation').then(x => x?.text)).toBe('获取用户 ID');
  expect((await panel(page, '.original-text')).text).toBe('getUserID');
  expect((await panel(page, '.copy-camel')).hidden).toBe(true);
  app.mode('hold');
  await selectTarget(page, 'en');
  await expect.poll(() => panel(page, '.translation').then(x => x?.text)).toBe('Get');
  expect((await panel(page, '.copy-camel')).hidden).toBe(true);
  await panel(page, '.cancel', 'click');
  expect((await panel(page, '.copy-camel')).hidden).toBe(true);
  app.mode('normal');
  await panel(page, '.retry', 'click');
  await expect.poll(() => panel(page, '.translation').then(x => x?.text)).toBe('Get user ID');
  for (const selector of ['.copy-camel', '.copy']) {
    const button = await panel(page, selector);
    expect(button.hidden).toBe(false);
    expect(button.width).toBeGreaterThan(0);
  }
  expect(app.counts().requests).toBe(3);
});
test('real transport interruption preserves partial content and supports explicit retry', async ({ app }) => {
  app.mode('broken'); await app.select();
  await expect.poll(() => panel(app.page, '.status').then(x => x?.text)).toBe('译文未完成');
  expect(await panel(app.page, '.translation').then(x => x.text)).toBe('第一段');
  app.mode('normal'); await panel(app.page, '.retry', 'click');
  await expect.poll(() => panel(app.page, '.translation').then(x => x?.text)).toBe('第一段，译文完成。');
});
for (const [url, selector] of [['https://x.com/home', '[data-opentransai-x-entry]'], ['https://www.reddit.com/', '[data-opentransai-reddit-entry]']]) test('restart-independent settings notification: ' + url, async ({ app }) => {
  await app.page.goto(url); await expect(app.page.locator(selector).first()).toBeVisible();
  await app.restart();
  const popup = await app.popup();
  const response = await popup.evaluate(() => chrome.runtime.sendMessage({ type: 'SET_ENABLED', enabled: false })); expect(response.ok).toBe(true);
  await expect(app.page.locator(selector)).toHaveCount(0);
});
for (const [site, url, html, original] of [
  ['x', 'https://x.com/home', xHTML, 'Hello from the source post.'],
  ['reddit', 'https://www.reddit.com/', redditHTML, 'Useful original paragraph.'],
]) test(`boundary: MV3 ${site} sends 6,001 supplementary characters and restores the full post`, async ({ app }) => {
  const source = '𠀀'.repeat(6001);
  await app.page.route(url, route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: html.replace(original, source) }));
  app.mode('max-output');
  await app.page.goto(url);
  const entry = app.page.locator(`[data-opentransai-${site}-entry]`).last();
  const result = app.page.locator(`[data-opentransai-${site}-result]`);
  await entry.getByRole('button', { name: 'OpenTransAI · AI 翻译', exact: true }).click();
  await expect(result).toHaveAttribute('aria-busy', 'false');
  await expect(result).toHaveText(maxTranslation);
  expect(app.counts().requests).toBe(1);
  await entry.getByRole('button', { name: 'OpenTransAI · 显示原文', exact: true }).click();
  await expect(result).toHaveCount(0);
  await expect(app.page.getByText(source, { exact: true })).toBeVisible();
});
test('real MV3 translates a post in the current X layout', async ({ app }) => {
  const url = 'https://x.com/home';
  await app.context.route(url, route => route.fulfill({ contentType: 'text/html', body: `<!doctype html><title>X timeline</title>
    <div role="link" data-href="/example/status/101">
      <article data-tf-tweet-root data-tf-tweet-id="101">
        <div dir="auto" lang="en" class="text-body whitespace-pre-wrap letterforms-chirp wrap-anywhere">Hello from the source post.</div>
      </article>
    </div>` }));
  await app.page.goto(url);
  const post = app.page.locator('article[data-tf-tweet-id="101"]');
  const source = post.locator('div[dir="auto"].letterforms-chirp');
  const result = post.locator('[data-opentransai-x-result]');
  await post.getByRole('button', { name: 'OpenTransAI · AI 翻译', exact: true }).click();
  await expect(result).toHaveText('第一段，译文完成。');
  await expect(source).toBeHidden();
  expect(app.counts().requests).toBe(1);
  await post.getByRole('button', { name: 'OpenTransAI · 显示原文', exact: true }).click();
  await expect(source).toBeVisible();
  await expect(result).toHaveCount(0);
});
test('authorization metadata and image handle survive a real worker stop', async ({ app }) => {
  const url = app.origin.replace('127.0.0.1', 'localhost') + '/image.png';
  await app.page.locator('#image').evaluate((image, url) => { image.src = url; }, url);
  await app.page.locator('#image').evaluate(image => image.decode());
  await app.page.locator('#image').dispatchEvent('contextmenu', { bubbles: true, composed: true });
  await app.worker.evaluate(({ tabId, url }) => chrome.tabs.sendMessage(tabId, { type: 'CONTEXT_IMAGE', url }, { frameId: 0 }), { tabId: app.tabId, url });
  await expect.poll(() => panel(app.page, '.access').then(x => x?.hidden)).toBe(false);
  const created = app.context.waitForEvent('page'); await panel(app.page, '.access', 'click'); const accessPage = await created;
  await accessPage.waitForURL(/access=/); const token = new URL(accessPage.url()).searchParams.get('access');
  await app.restart();
  const response = await accessPage.evaluate(token => chrome.runtime.sendMessage({ type: 'ACCESS_GET', token }), token);
  expect(response.ok).toBe(true); expect(response.data.purpose).toBe('image');
  const stored = await app.worker.evaluate(() => chrome.storage.session.get('browserActionsStateV1'));
  expect(JSON.stringify(stored)).not.toMatch(/data:image|image\.png|fixture-only-key|translation/);
  await accessPage.evaluate(token => chrome.runtime.sendMessage({ type: 'ACCESS_RESULT', token, granted: false }), token);
  await accessPage.close();
  const renewed = app.context.waitForEvent('page'); await panel(app.page, '.access', 'click');
  const renewedPage = await renewed; await renewedPage.waitForURL(/access=/);
  const renewedToken = new URL(renewedPage.url()).searchParams.get('access');
  const resolved = await renewedPage.evaluate(token => chrome.runtime.sendMessage({ type: 'ACCESS_GET', token }), renewedToken);
  expect(resolved.ok).toBe(true); expect(resolved.data.origins).toEqual(['http://localhost/*']);
  expect(app.counts().requests).toBe(0);
});
test('Chinese image target switching reuses OCR with zero additional model requests', async ({ app }) => {
  app.mode('chinese-ocr');
  const url = app.origin + '/image.png';
  await app.page.locator('#image').evaluate((image, src) => { image.src = src; return image.decode(); }, url);
  await app.page.locator('#image').dispatchEvent('contextmenu', { bubbles: true, composed: true });
  await app.worker.evaluate(({ tabId, url }) => chrome.tabs.sendMessage(tabId, { type: 'CONTEXT_IMAGE', url }, { frameId: 0 }), { tabId: app.tabId, url });
  await expect.poll(() => panel(app.page, '.translation').then(x => x?.text)).toBe('Hair and development.');
  expect(app.counts().requests).toBe(2);

  await selectTarget(app.page, 'zh-TW');
  await expect.poll(() => panel(app.page, '.translation').then(x => x?.text)).toBe('頭髮和發展');
  expect(await panel(app.page, '.status').then(x => x?.text)).toBe('本地简繁转换');
  await selectTarget(app.page, 'zh-CN');
  await expect.poll(() => panel(app.page, '.translation').then(x => x?.text)).toBe('头发和发展');
  expect(app.counts().requests).toBe(2);
});
test('generic pages and child frames do not load site adapters', async ({ app }) => {
  const cdp = await cdpFor(app.page), scripts = []; cdp.on('Debugger.scriptParsed', event => scripts.push(event.url)); await cdp.send('Debugger.enable');
  await app.page.reload(); await app.page.evaluate(() => { const frame = document.createElement('iframe'); frame.src = '/child'; document.body.append(frame); });
  await expect(app.page.locator('iframe')).toBeVisible();
  expect(scripts.filter(url => /x-translation|reddit-translation|inline-progress|inline-scan/.test(url))).toEqual([]);
});
test.describe('original production manifest', () => {
  test.use({ authorized: false });
  test('loads MV3 and rejects an ungranted AI origin before network', async ({ app }) => {
    await app.select(); await expect.poll(() => panel(app.page, '.error').then(x => x?.text)).toMatch(/权限|授权/);
    expect(app.counts().requests).toBe(0);
  });
  test('Chinese selection converts both ways with no configured AI or model requests', async ({ app }) => {
    await app.worker.evaluate(() => chrome.storage.local.remove('settings'));
    for (const [text, target, expected] of [['頭髮和發展', 'zh-CN', '头发和发展'], ['设置', 'zh-TW', '設置']]) {
      await app.page.locator('#source').evaluate((node, value) => { node.textContent = value; }, text);
      await app.select();
      await expect.poll(() => panel(app.page, '.error').then(x => x?.text)).toContain('请先配置');
      await selectTarget(app.page, target);
      await expect.poll(() => panel(app.page, '.translation').then(x => x?.text)).toBe(expected);
      expect(await panel(app.page, '.status').then(x => x?.text)).toBe('本地简繁转换');
      expect(app.counts().requests).toBe(0);
      await app.page.keyboard.press('Escape');
    }
    await app.page.locator('#source').evaluate(node => { node.lang = 'ja'; node.textContent = '東京都'; });
    await app.select();
    await expect.poll(() => panel(app.page, '.error').then(x => x?.text)).toContain('请先配置');
    await selectTarget(app.page, 'zh-CN');
    await expect.poll(() => panel(app.page, '.error').then(x => x?.text)).toContain('请先配置');
    expect(await panel(app.page, '.translation').then(x => x?.text)).toBe('');
  });
});

async function startToolbarCapture(app) {
  const { page } = app, host = await app.popup();
  await expect(host.locator('#capture')).toBeHidden();
  await page.bringToFront();
  await host.evaluate(() => chrome.action.openPopup());
  const toolbar = () => host.evaluate(() => {
    const view = chrome.extension.getViews({ type: 'popup' })[0];
    const button = view?.document.getElementById('capture');
    if (!button || button.hidden || button.disabled) return null;
    return { font: view.getComputedStyle(button).fontSize, height: view.document.body.offsetHeight, folded: view.document.getElementById('settings-form').hidden };
  });
  await expect.poll(toolbar).toMatchObject({ font: '14px', folded: true });
  expect((await toolbar()).height).toBeLessThan(230);
  await host.evaluate(() => chrome.extension.getViews({ type: 'popup' })[0].document.getElementById('capture').click());
  const capture = selector => widget(page, 'opentransai-capture', selector);
  await expect.poll(() => capture('.instruction').then(r => r?.width > 0)).toBe(true);
  return capture;
}

test('MV3 toolbar opens a fresh capture on the active tab, keeps controls clear and invalidates stale regions', async ({ app }) => {
  const { page } = app, capture = await startToolbarCapture(app);
  await page.mouse.move(320, 735); await page.mouse.down(); await page.mouse.move(890, 887, { steps: 5 }); await page.mouse.up();
  const region = await capture('.box'), bar = await capture('.controls');
  expect(region.width).toBeGreaterThan(500);
  expect(bar.y + bar.height / 2).toBeLessThanOrEqual(region.y - region.height / 2);
  expect((await capture('.capture-confirm')).disabled).toBe(false);
  await page.evaluate(() => scrollBy(0, 50));
  await expect.poll(() => capture('.box').then(r => r?.hidden)).toBe(true);
  expect((await capture('.capture-confirm')).disabled).toBe(true);
  await page.keyboard.press('Escape');
  await expect.poll(() => capture('.controls').then(r => Boolean(r?.width))).toBe(false);
  expect(app.counts().requests).toBe(0);
});

test('MV3 rechecks input selection at activation, dismisses collapsed selections and handles keyboard selection', async ({ app }) => {
  const { page } = app;
  await page.evaluate(() => {
    const field = document.createElement('textarea');
    field.id = 'field'; field.value = 'Alpha Beta'; document.body.prepend(field);
  });
  const field = page.locator('#field');
  const visible = () => widget(page, 'opentransai-entry', '.translate').then(r => Boolean(r?.width));
  await field.focus(); await page.keyboard.press('ControlOrMeta+a');
  await expect.poll(() => field.evaluate(node => node.selectionEnd - node.selectionStart)).toBe(10);
  await expect.poll(visible).toBe(true);
  await page.keyboard.press('ArrowLeft'); await expect.poll(visible).toBe(false);
  await page.keyboard.press('Shift+ArrowRight'); await expect.poll(visible).toBe(true);
  await field.evaluate(node => node.setSelectionRange(6, 10));
  await expect.poll(() => field.evaluate(node => node.value.slice(node.selectionStart, node.selectionEnd))).toBe('Beta');
  await expect.poll(visible).toBe(true);
  await widget(page, 'opentransai-entry', '.translate', 'click');
  await expect.poll(() => panel(page, '.original-text').then(r => r?.text)).toBe('Beta');
  await expect.poll(() => app.counts().requests).toBe(1);
});

test('boundary: 12,001 input characters stay local and a subsequent 12,000-character selection succeeds', async ({ app }) => {
  const { page } = app;
  const source = page.locator('#source');
  const limit = 'abc '.repeat(2999) + '尾𠀀😀文';
  await source.evaluate((node, value) => { node.textContent = value; }, limit + '!');
  await app.select();
  await expect.poll(() => panel(page, '.error').then(r => r?.text)).toContain('12000');
  expect((await panel(page, 'summary')).text).toContain('12001');
  expect((await panel(page, '.retry')).hidden).toBe(true);
  expect((await panel(page, '.copy')).disabled).toBe(true);
  expect(app.counts().requests).toBe(0);
  await page.keyboard.press('Escape');
  await source.evaluate((node, value) => { node.textContent = value; }, limit);
  await app.select();
  await expect.poll(() => panel(page, '.status').then(r => r?.text)).toBe('AI 译文');
  expect((await panel(page, '.original-text')).text).toBe(limit);
  expect((await panel(page, 'summary')).text).toContain('12000');
  expect((await panel(page, '.error')).hidden).toBe(true);
  expect(app.counts().requests).toBe(1);
});

test('boundary: 100,000 output characters remain readable and actionable after rapid viewport changes', async ({ app }, info) => {
  const { page } = app;
  app.mode('max-output'); await app.select();
  await expect.poll(() => panel(page, '.status').then(r => r?.text)).toBe('AI 译文');
  expect((await panel(page, '.translation')).text).toBe(maxTranslation);
  for (const [width, height] of [[320, 480], [640, 260], [280, 360]]) {
    await page.setViewportSize({ width, height });
    await expect.poll(async () => {
      const box = await panel(page, '.panel');
      return box.x - box.width / 2 >= 11 && box.y - box.height / 2 >= 11 &&
        box.x + box.width / 2 <= width - 11 && box.y + box.height / 2 <= height - 11 && box.height <= .7 * height + 1;
    }).toBe(true);
    const body = await panel(page, '.content');
    expect(body.height).toBeGreaterThan(28);
    expect(body.overflowX).toBeLessThanOrEqual(1);
    for (const selector of ['.close', '.pin', '.copy', '.retry']) {
      const action = await panel(page, selector);
      expect(action.width).toBeGreaterThan(0);
      expect(action.x + action.width / 2).toBeLessThanOrEqual(width - 10);
      expect(action.y + action.height / 2).toBeLessThanOrEqual(height - 10);
    }
  }
  await page.screenshot({ path: info.outputPath('long-output-280.png') });
  await panel(page, '.first', 'click');
  await expect.poll(() => panel(page, '.content').then(r => r.scrollTop)).toBe(0);
  expect((await panel(page, '.translation')).text).toBe(maxTranslation);
  expect(app.counts().requests).toBe(1);
});

test('boundary: cancelling 12 consecutive language switches before the first token preserves the old pair', async ({ app }) => {
  const { page } = app;
  await page.locator('#source').evaluate(node => { node.textContent = 'getUserID'; });
  await app.select();
  await expect.poll(() => panel(page, '.status').then(r => r?.text)).toBe('AI 译文');
  app.mode('before-first');
  const targets = ['fr', 'ja', 'de', 'it', 'pt', 'ko', 'ar', 'es', 'th', 'vi', 'id', 'ja'];
  for (const [i, target] of targets.entries()) {
    await selectTarget(page, target);
    await expect.poll(() => app.counts().requests, { intervals: [10, 25, 50, 100] }).toBe(i + 2);
    expect((await panel(page, 'select')).value).toBe('zh-CN');
    expect((await panel(page, '.translation')).text).toBe('获取用户 ID');
    expect((await panel(page, '.copy')).disabled).toBe(true);
  }
  await panel(page, '.cancel', 'click');
  await expect.poll(() => app.counts().aborted).toBe(targets.length);
  expect((await panel(page, '.status')).text).toBe('已取消切换');
  expect((await panel(page, '.translation')).lang).toBe('zh-CN');
  expect((await panel(page, '.copy')).disabled).toBe(false);
  app.mode('normal'); await selectTarget(page, 'en');
  await expect.poll(() => panel(page, '.translation').then(r => r?.text)).toBe('Get user ID');
  expect((await panel(page, 'select')).value).toBe('en');
  expect((await panel(page, '.copy-camel')).hidden).toBe(false);
});

test('boundary: six tabs compete for five streams, closing one frees a slot for explicit retry', async ({ app }) => {
  app.mode('hold');
  const tabs = [app.page];
  for (let i = 0; i < 6; i++) {
    if (i) {
      const tab = await app.context.newPage(); await tab.goto(app.origin + '/page-' + i);
      tabs.push(tab);
    }
    await app.select(tabs[i]);
    if (i < 5) await expect.poll(() => panel(tabs[i], '.translation').then(r => r?.text)).toBe('第一段');
  }
  const waiting = tabs[5];
  await expect.poll(() => panel(waiting, '.error').then(r => r?.text)).toMatch(/同时进行|频繁/);
  expect(app.counts().requests).toBe(5);
  await tabs[1].close();
  await expect.poll(() => app.counts().aborted).toBe(1);
  app.mode('normal'); await waiting.bringToFront(); await panel(waiting, '.retry', 'click');
  await expect.poll(() => panel(waiting, '.translation').then(r => r?.text)).toBe('第一段，译文完成。');
  expect(app.counts().requests).toBe(6);
  for (const tab of [tabs[0], tabs[2], tabs[3], tabs[4]]) {
    expect((await panel(tab, '.translation')).text).toBe('第一段');
    expect((await panel(tab, '.cancel')).hidden).toBe(false);
  }
});

test('boundary: a worker shutdown mid-stream preserves the partial result without replaying it', async ({ app }) => {
  const { page } = app;
  app.mode('hold'); await app.select();
  await expect.poll(() => panel(page, '.translation').then(r => r?.text)).toBe('第一段');
  await app.restart(); await page.bringToFront();
  await expect.poll(() => panel(page, '.status').then(r => r?.text)).toBe('译文未完成');
  expect((await panel(page, '.translation')).text).toBe('第一段');
  expect((await panel(page, '.copy')).disabled).toBe(false);
  expect((await panel(page, '.retry')).hidden).toBe(false);
  expect(app.counts().requests).toBe(1);
  app.mode('normal'); await panel(page, '.retry', 'click');
  await expect.poll(() => panel(page, '.translation').then(r => r?.text)).toBe('第一段，译文完成。');
  expect(app.counts().requests).toBe(2);
});

test('MV3 capture can resize, move, nudge and redraw without reading pixels or losing page focus', async ({ app }, info) => {
  const { page } = app;
  await page.locator('#source').evaluate(node => { node.tabIndex = 0; node.focus(); });
  const capture = await startToolbarCapture(app);
  expect((await capture('.capture-confirm')).hidden).toBe(true);
  expect((await capture('.capture-reselect')).hidden).toBe(true);
  const drag = async (x, y, toX, toY) => {
    await page.mouse.move(x, y); await page.mouse.down();
    await page.mouse.move(toX, toY, { steps: 4 }); await page.mouse.up();
  };
  await page.mouse.move(180, 120); await page.mouse.down(); await page.mouse.move(540, 300);
  expect((await capture('.measure')).text).toBe('360 × 180');
  expect((await capture('.controls')).hidden).toBe(true);
  await page.mouse.up();
  expect((await capture('.instruction')).hidden).toBe(true);
  const corner = await capture('[data-handle=se]');
  await drag(corner.x, corner.y, 560, 316);
  expect((await capture('.size')).text).toBe('380 × 196');
  await drag(300, 180, 340, 200);
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('Shift+ArrowDown');
  expect(await capture('.box')).toMatchObject({ x: 411, y: 248, width: 380, height: 196 });
  const left = await capture('[data-handle=w]');
  await drag(left.x, left.y, 199, 248);
  expect(await capture('.box')).toMatchObject({ x: 400, width: 402, height: 196 });
  await drag(340, 200, 0, 0);
  expect(await capture('.box')).toMatchObject({ x: 201, y: 98 });
  await drag(990, 755, 818, 613);
  expect(await capture('.box')).toMatchObject({ width: 172, height: 142 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.screenshot({ path: info.outputPath('capture-adjusted-dark.png') });
  await page.keyboard.press('Tab'); await page.keyboard.press('Enter');
  await expect.poll(() => capture('.box').then(r => r.hidden)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(page.locator('#source')).toBeFocused();
  expect(app.counts().requests).toBe(0);
});

test('boundary: zero, tiny and reverse capture drags followed by a mid-drag resize cannot submit stale pixels', async ({ app }, info) => {
  const { page } = app, capture = await startToolbarCapture(app);
  await page.setViewportSize({ width: 360, height: 480 });
  await expect.poll(() => capture('.controls').then(r => r.y + r.height / 2 <= 470)).toBe(true);
  const drag = async (x1, y1, x2, y2) => {
    await page.mouse.move(x1, y1); await page.mouse.down(); await page.mouse.move(x2, y2, { steps: 3 }); await page.mouse.up();
  };
  await page.mouse.click(104, 150);
  expect((await capture('.box')).hidden).toBe(true);
  expect((await capture('.capture-confirm')).disabled).toBe(true);
  await drag(200, 180, 195, 175);
  expect((await capture('.capture-error')).text).toContain('较小');
  expect((await capture('.box')).width).toBe(5);
  await widget(page, 'opentransai-capture', '.capture-reselect', 'click');
  expect((await capture('.capture-confirm')).disabled).toBe(true);
  await drag(339, 345, 25, 56);
  const box = await capture('.box'), bar = await capture('.controls');
  expect(box.width).toBe(314); expect(box.height).toBe(289);
  expect(bar.x - bar.width / 2).toBeGreaterThanOrEqual(11);
  expect(bar.x + bar.width / 2).toBeLessThanOrEqual(349);
  expect(bar.y - bar.height / 2).toBeGreaterThan(345);
  await page.screenshot({ path: info.outputPath('capture-reversed-360.png') });
  await widget(page, 'opentransai-capture', '.capture-reselect', 'click');
  await page.mouse.move(50, 80); await page.mouse.down(); await page.mouse.move(250, 220, { steps: 3 });
  await expect.poll(() => capture('.box').then(r => r.width)).toBe(200);
  await page.setViewportSize({ width: 320, height: 360 });
  await expect.poll(() => capture('.box').then(r => r.hidden)).toBe(true);
  await page.mouse.up();
  expect((await capture('.capture-confirm')).disabled).toBe(true);
  await page.keyboard.press('Escape');
  await expect.poll(() => capture('.controls').then(r => Boolean(r?.width))).toBe(false);
  expect(app.counts().requests).toBe(0);
});

test('boundary: password selection, 50 rapid edits and a removed field never send the previous selection', async ({ app }) => {
  const { page } = app;
  await page.evaluate(() => {
    const secret = document.createElement('input'), field = document.createElement('textarea');
    secret.id = 'mock-secret'; secret.type = 'password'; secret.value = 'password-fixture';
    field.id = 'mixed'; field.value = '旧'.repeat(60) + '👩‍💻 東京 e\u0301';
    document.body.prepend(secret, field);
  });
  const field = page.locator('#mixed'), entry = page.locator('#opentransai-entry');
  await field.focus(); await page.keyboard.press('ControlOrMeta+a');
  await expect(entry).toBeVisible();
  await page.locator('#mock-secret').focus(); await page.keyboard.press('ControlOrMeta+a');
  await expect(entry).toBeHidden();
  // Outlast the 150ms selection debounce to catch a late password affordance.
  await page.waitForTimeout(300);
  await expect(entry).toBeHidden();
  await field.focus(); await page.keyboard.press('ControlOrMeta+a');
  await expect(entry).toBeVisible();
  await field.evaluate(node => {
    for (let i = 0; i < 50; i++) {
      node.setSelectionRange(i, i + 1);
      node.dispatchEvent(new Event('selectionchange', { bubbles: true }));
    }
    node.setSelectionRange(60, node.value.length);
    node.dispatchEvent(new Event('selectionchange', { bubbles: true }));
  });
  await expect(entry).toBeVisible();
  await widget(page, 'opentransai-entry', '.translate', 'click');
  await expect.poll(() => panel(page, '.original-text').then(r => r?.text)).toBe('👩‍💻 東京 e\u0301');
  await expect.poll(() => panel(page, '.status').then(r => r?.text)).toBe('AI 译文');
  await page.keyboard.press('Escape');
  await field.focus(); await page.keyboard.press('ControlOrMeta+a');
  await expect(entry).toBeVisible();
  await field.evaluate(node => node.remove());
  if (await entry.isVisible()) await entry.click();
  await expect(entry).toBeHidden();
  await expect(page.locator('#opentransai-root')).toBeHidden();
  expect(app.counts().requests).toBe(1);
});
