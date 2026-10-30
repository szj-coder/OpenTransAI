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
const sessions = new WeakMap();
async function cdpFor(page) { if (!sessions.has(page)) sessions.set(page, await page.context().newCDPSession(page)); return sessions.get(page); }
async function widget(page, rootId, selector, action = 'read') {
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
    const { result } = await cdp.send('Runtime.callFunctionOn', { objectId: object.objectId, functionDeclaration: 'function(){const r=this.getBoundingClientRect();return {text:this.textContent,hidden:this.hidden,disabled:this.disabled,x:r.x+r.width/2,y:r.y+r.height/2,width:r.width,height:r.height}}', returnByValue: true });
    if (action === 'click') { assert(!result.value.hidden && !result.value.disabled && result.value.width > 0, 'Widget is not actionable'); await page.mouse.click(result.value.x, result.value.y); }
    return result.value;
  } finally { await cdp.send('Runtime.releaseObject', { objectId: object.objectId }).catch(() => {}); }
}
const panel = (page, selector, action) => widget(page, 'opentransai-root', selector, action);
const test = base.extend({
  authorized: [true, { option: true }],
  app: async ({ authorized }, use, info) => {
    const work = await mkdtemp(join(tmpdir(), 'opentransai-e2e-'));
    let mode = 'normal', requests = 0, aborted = 0;
    const server = createServer(async (req, res) => {
      if (req.url.startsWith('/image')) { res.writeHead(200, { 'Content-Type': 'image/png' }); res.end(png); return; }
      if (req.method !== 'POST') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(documentHTML); return; }
      requests++; let body = ''; for await (const chunk of req) body += chunk;
      const payload = JSON.parse(body);
      if (Array.isArray(payload.messages?.[1]?.content)) { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ text: 'Hello picture.', sourceLanguage: 'en', warnings: [] }) } }] })); return; }
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      const plain = payload.messages?.[0]?.content.includes('Return ONLY the translated text');
      const text = plain ? '图片译文完成。' : JSON.stringify({ sourceLanguage: 'en', targetLanguage: 'zh-CN', translation: '第一段，译文完成。' });
      const split = plain ? 2 : text.indexOf('第一段') + 3;
      const event = content => `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`;
      res.write(event(text.slice(0, split)));
      const timer = setTimeout(() => {
        if (mode === 'broken') { res.destroy(); return; }
        if (mode !== 'hold') res.end(event(text.slice(split)) + 'data: [DONE]\n\n');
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
      await chrome.storage.local.set({ configurationRevision: 'e2e-config', settings: { provider: 'openai', baseUrl, model: 'fixture-model', apiKey: 'fixture-only-key', defaultLanguage: 'zh-CN', enabled: true } });
    }, authorized ? origin + '/v1' : 'https://ungranted.invalid/v1');
    await configure();
    const page = await context.newPage(); await page.goto(origin + '/page');
    const tabId = await worker.evaluate(async () => (await chrome.tabs.query({ active: true, currentWindow: true }))[0].id);
    const popup = async () => { const page = await context.newPage(); await page.goto(`chrome-extension://${id}/popup.html`); return page; };
    const restart = async () => {
      await worker.evaluate(() => { globalThis.__restartMarker = true; });
      const cdp = await cdpFor(page); await cdp.send('ServiceWorker.enable'); await cdp.send('ServiceWorker.stopAllWorkers');
      const wake = await popup(); await wake.evaluate(() => chrome.runtime.sendMessage({ type: 'STATUS' }));
      await expect.poll(() => worker.evaluate(() => Boolean(globalThis.__restartMarker))).toBe(false);
    };
    try {
      await use({ context, worker, page, origin, id, tabId, popup, restart, errors, mode: value => { mode = value; }, counts: () => ({ requests, aborted }),
        async select() {
          await page.evaluate(() => { const text = document.querySelector('#source'), range = document.createRange(); range.selectNodeContents(text); getSelection().removeAllRanges(); getSelection().addRange(range); text.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, composed: true, clientX: 40, clientY: 40 })); });
          await expect.poll(() => widget(page, 'opentransai-entry', '.translate').then(x => x?.width > 0)).toBe(true);
          await widget(page, 'opentransai-entry', '.translate', 'click');
        },
      });
      expect(errors).toEqual([]);
    } finally {
      if (info.status !== info.expectedStatus) await page.screenshot({ path: info.outputPath('extension.png') }).catch(() => {});
      await context.close(); server.closeAllConnections(); await new Promise(done => server.close(done)); await rm(work, { recursive: true, force: true });
    }
  },
});
test('real MV3 selection streams and cancellation rejects late content', async ({ app }) => {
  app.mode('hold'); await app.select();
  await expect.poll(() => panel(app.page, '.translation').then(x => x?.text)).toContain('第一段');
  await panel(app.page, '.cancel', 'click');
  await expect.poll(() => panel(app.page, '.status').then(x => x?.text)).toContain('已取消');
  await expect.poll(() => app.counts().aborted).toBe(1);
  expect(await panel(app.page, '.translation').then(x => x.text)).toBe('第一段');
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
});
