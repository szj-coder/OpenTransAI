import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { performance } from 'node:perf_hooks';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';
import { createPreviewServer } from './preview.mjs';
import { projectRoot } from './artifacts.mjs';
const args = process.argv.slice(2), value = flag => args[args.indexOf(flag) + 1];
assert(args.includes('--baseline') && args.includes('--output'), 'Use --baseline <snapshot> --output <json> [--smoke]');
const baseline = resolve(value('--baseline')), output = resolve(value('--output')), smoke = args.includes('--smoke');
const raw = JSON.stringify({ sourceLanguage: 'en', targetLanguage: 'zh-CN', translation: '译'.repeat(12000) });
async function stream(root, label) {
  const { createService } = await import(pathToFileURL(join(root, 'extension/lib/service.js')));
  const { DEFAULT_SETTINGS } = await import(pathToFileURL(join(root, 'extension/lib/core.js')));
  let complete, failure, receive, disconnected, index = 0, snapshots = 0, bytes = 0, activities = 0;
  const finished = new Promise((done, reject) => { complete = done; failure = reject; });
  const api = { runtime: { id: 'benchmark', getURL: path => 'chrome-extension://benchmark/' + path }, storage: { local: { setAccessLevel: async () => {}, get: async () => ({ settings: { ...DEFAULT_SETTINGS, apiKey: 'benchmark-fake-key' } }) } }, permissions: { contains: async () => true } };
  const encoder = new TextEncoder();
  mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1700000000000 });
  const started = performance.now();
  try {
    const service = createService(api, { fetchImpl: async () => new Response(new ReadableStream({ pull(controller) {
      mock.timers.tick(1);
      if (index >= raw.length) { controller.enqueue(encoder.encode('data: [DONE]\n\n')); controller.close(); return; }
      controller.enqueue(encoder.encode('data: ' + JSON.stringify({ choices: [{ delta: { content: raw.slice(index, index += 4) } }] }) + '\n\n'));
    } }), { headers: { 'Content-Type': 'text/event-stream' } }) });
    service.connect({ name: 'translation', sender: { id: 'benchmark', tab: { id: 1 }, frameId: 0, url: 'https://fixture.example/' },
      onMessage: { addListener: fn => { receive = fn; } }, onDisconnect: { addListener: fn => { disconnected = fn; } }, disconnect() { disconnected?.(); },
      postMessage(message) {
        if (message.type === 'PROGRESS') { snapshots++; bytes += Buffer.byteLength(JSON.stringify(message.data)); }
        if (message.type === 'ACTIVITY') activities++;
        if (message.type === 'DONE') complete(message.data);
        if (message.type === 'ERROR') failure(Error(message.code));
      },
    });
    receive({ type: 'TRANSLATE', requestId: 'benchmark', text: 'Source text' });
    const result = await finished; await new Promise(done => setImmediate(done));
    assert.equal(result.translation.length, 12000);
    if (label === 'candidate') { assert(snapshots <= 32); assert(bytes < 1024 * 1024); }
    const cumulative = Array.from({ length: Math.ceil(raw.length / 4) }, (_, i) => Math.min((i + 1) * 4, raw.length)).reduce((a, b) => a + b, 0);
    return { snapshots, progressBytes: bytes, activities, elapsedMs: performance.now() - started, rawChars: raw.length, parserInputCharsModeled: label === 'baseline' ? cumulative : raw.length };
  } finally { mock.timers.reset(); }
}
const browser = await chromium.launch();
const resources = [];
try {
  const pages = {}, coldStartMs = {};
  for (const [label, root] of [['baseline', baseline], ['candidate', projectRoot]]) {
    const start = performance.now(), server = createPreviewServer(root);
    await new Promise(done => server.listen(0, '127.0.0.1', done));
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    resources.push({ server, context });
    await context.route('**/tests/{inline-performance.html,inline-performance.js,browser-result.js}', async route => {
      const name = new URL(route.request().url()).pathname;
      await route.fulfill({ body: await readFile(join(projectRoot, name)), contentType: name.endsWith('.html') ? 'text/html' : 'text/javascript' });
    });
    const page = await context.newPage();
    await page.goto(`http://127.0.0.1:${server.address().port}/tests/inline-performance.html`);
    await page.waitForFunction(() => typeof globalThis.runInlineBenchmark === 'function');
    coldStartMs[label] = performance.now() - start; pages[label] = page;
  }
  const measure = async label => {
    const metrics = { stream: await stream(label === 'baseline' ? baseline : projectRoot, label) };
    for (const site of ['x', 'reddit']) {
      metrics[site] = await pages[label].evaluate(site => globalThis.runInlineBenchmark(site), site);
      assert.equal(metrics[site].initialized, 500);
      if (label === 'candidate') { assert.equal(metrics[site].globalButtons, 0); assert(metrics[site].owners <= 3); }
    }
    return metrics;
  };
  const warmup = [], pairs = [];
  for (let i = 0; i < (smoke ? 0 : 2); i++) { const round = {}; for (const label of i % 2 ? ['candidate', 'baseline'] : ['baseline', 'candidate']) round[label] = await measure(label); warmup.push(round); }
  for (let i = 0; i < (smoke ? 1 : 5); i++) { const pair = {}; for (const label of i % 2 ? ['candidate', 'baseline'] : ['baseline', 'candidate']) pair[label] = await measure(label); pairs.push(pair); }
  await writeFile(output, JSON.stringify({ smoke, coldStartMs, warmup, pairs, notes: ['Local synthetic SSE with a controlled clock; no provider requests.', 'Parser input characters are modeled from chunk lengths; actual single-pass consumption is unit-tested.', 'reconcileMs measures extension-scheduled callbacks; elapsedMs includes the 100ms settle wait.'] }, null, 2) + '\n');
  console.log(JSON.stringify({ passed: true, smoke, pairs: pairs.length, output }));
} finally {
  for (const { context, server } of resources) { await context.close(); server.closeAllConnections(); await new Promise(done => server.close(done)); }
  await browser.close();
}
