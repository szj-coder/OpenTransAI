import test from 'node:test';
import assert from 'node:assert/strict';
import { createService } from '../extension/lib/service.js';
import { DEFAULT_SETTINGS } from '../extension/lib/core.js';
import { webcrypto } from 'node:crypto';
globalThis.crypto ||= webcrypto;
const sender = { id: 'extension', tab: { id: 7 }, frameId: 0, url: 'https://www.reddit.com/r/test/' };
const trusted = { id: 'extension', url: 'chrome-extension://extension/popup.html' };
const request = (taskId, requestId = taskId) => ({ type: 'TRANSLATE', scope: 'reddit-post', taskId, requestId, text: 'Hello' });
function fixture() {
  let settings = { ...DEFAULT_SETTINGS, apiKey: 'fixture-key' }, revision = 'initial';
  const calls = [], notifications = [], tabs = [7, 8].map(id => ({ id }));
  const api = { runtime: { id: 'extension', getURL: p => 'chrome-extension://extension/' + p },
    storage: { local: { setAccessLevel: async () => {}, get: async () => ({ settings, configurationRevision: revision }), set: async value => { settings = value.settings; revision = value.configurationRevision; } } },
    permissions: { contains: async () => true }, tabs: { query: async () => tabs, sendMessage: async (...args) => notifications.push(args) },
  };
  const service = createService(api, { fetchImpl: async (_url, init) => new Promise((resolve, reject) => {
    calls.push({ signal: init.signal, finish: () => resolve(new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ sourceLanguage: 'en', targetLanguage: 'zh-CN', translation: '你好' }) } }] }))) });
    init.signal.addEventListener('abort', () => reject(Object.assign(Error('cancel'), { name: 'AbortError' })), { once: true });
  }) });
  return { service, calls, notifications, tabs, start: (message, origin = sender) => service.handle(message, origin).then(data => ({ data }), error => ({ error })) };
}
const flush = () => new Promise(resolve => setImmediate(resolve));

test('Reddit post, comment, X post and selection requests remain independent', async () => {
  const f = fixture(), pending = [];
  pending.push(f.start(request('post'))); await flush();
  pending.push(f.start(request('comment'))); await flush();
  pending.push(f.start({ ...request('post'), scope: 'x-post' }, { ...sender, url: 'https://x.com/home' })); await flush();
  pending.push(f.start({ type: 'TRANSLATE', requestId: 'panel', text: 'Hello' })); await flush();
  assert.equal(f.calls.length, 4); assert(f.calls.every(call => !call.signal.aborted));
  f.calls.forEach(call => call.finish());
  assert((await Promise.all(pending)).every(result => result.data?.translation === '你好'));
});

test('Reddit cancellation is scoped to the task, frame, tab and platform', async () => {
  const f = fixture(), pending = f.start(request('post', 'req')); await flush();
  for (const [fields, origin] of [
    [{ taskId: 'other' }, sender], [{}, { ...sender, frameId: 1 }], [{}, { ...sender, tab: { id: 8 } }],
    [{ scope: 'x-post' }, { ...sender, url: 'https://x.com/home' }],
  ]) {
    await f.service.handle({ type: 'CANCEL', scope: 'reddit-post', taskId: 'post', requestId: 'req', ...fields }, origin);
    assert.equal(f.calls[0].signal.aborted, false);
  }
  await f.service.handle({ type: 'CANCEL', scope: 'reddit-post', taskId: 'post', requestId: 'req' }, sender);
  assert.equal(f.calls[0].signal.aborted, true); await pending;
});

test('Reddit inline scope rejects wrong origins, forged domains and invalid task IDs', async () => {
  const f = fixture();
  for (const url of ['https://example.com/', 'https://x.com/', 'http://www.reddit.com/', 'https://reddit.com.evil.test/', 'https://evil.reddit.com/']) {
    assert((await f.start(request('post'), { ...sender, url })).error, url);
  }
  for (const fields of [{ taskId: '' }, { taskId: '../other' }, { scope: 'other' }, { scope: 'x-post' }, { type: 'TRANSLATE_IMAGE' }]) {
    assert((await f.start({ ...request('post'), ...fields })).error);
  }
  assert.equal(f.calls.length, 0);
});

test('all supported Reddit HTTPS hosts can translate with the inline scope', async () => {
  for (const host of ['reddit.com', 'www.reddit.com', 'new.reddit.com', 'old.reddit.com', 'sh.reddit.com']) {
    const f = fixture(), result = f.start(request('post'), { ...sender, url: `https://${host}/r/test/` });
    await flush(); assert.equal(f.calls.length, 1, host); f.calls[0].finish(); assert((await result).data);
  }
});

test('Reddit tasks share the active limit and tab cleanup cancels every block', async () => {
  const f = fixture(), pending = [];
  for (let i = 0; i < 5; i++) { pending.push(f.start(request('block-' + i))); await flush(); }
  assert((await f.start(request('sixth'))).error); assert.equal(f.calls.length, 5);
  f.service.forgetTab(7); assert(f.calls.every(call => call.signal.aborted)); await Promise.all(pending);
});

test('settings changes notify both Reddit and X with public status only', async () => {
  const f = fixture();
  await f.service.handle({ type: 'STATUS' }, sender);
  await f.service.handle({ type: 'STATUS' }, { ...sender, tab: { id: 8 }, url: 'https://x.com/home' });
  await f.service.handle({ type: 'STATUS' }, { ...sender, tab: { id: 9 }, url: 'https://example.com/' });
  await f.service.handle({ type: 'SET_ENABLED', enabled: false }, trusted);
  await f.service.handle({ type: 'SETTINGS_SAVE', settings: { ...DEFAULT_SETTINGS, apiKey: 'second-fixture-key', model: 'new-model' } }, trusted);
  assert.equal(f.notifications.length, 4);
  assert.deepEqual(f.notifications.map(([tab]) => tab), [7, 8, 7, 8]);
  assert(f.notifications.every(([, msg]) => msg.type === 'STATUS_CHANGED' && msg.data.enabled === false));
  assert.notEqual(f.notifications[0][1].data.configRevision, f.notifications[2][1].data.configRevision);
  assert.doesNotMatch(JSON.stringify(f.notifications), /fixture-key|apiKey|baseUrl/);
  f.tabs.length = 0; f.service.forgetTab(7); f.service.forgetTab(8);
  await f.service.handle({ type: 'SET_ENABLED', enabled: true }, trusted); assert.equal(f.notifications.length, 4);
});
