import test from 'node:test';
import assert from 'node:assert/strict';
import { createService } from '../extension/lib/service.js';
import { BROWSER_STATE_KEY } from '../extension/lib/browser-state.js';
import { memoryStorage } from './memory-storage.js';
import { DEFAULT_SETTINGS } from '../extension/lib/core.js';
const page = { id: 'recovery', tab: { id: 7 }, frameId: 0, documentId: 'top-doc', url: 'https://x.com/home' };
const child = { ...page, frameId: 2, documentId: 'child-doc' };
const popup = { id: page.id, url: 'chrome-extension://recovery/popup.html' };
function fixture() {
  const values = {}, local = { settings: { ...DEFAULT_SETTINGS, apiKey: 'private-test-key' } }, notifications = [], windows = [];
  let source;
  const api = {
    runtime: { id: page.id, getURL: path => 'chrome-extension://recovery/' + path },
    storage: { local: memoryStorage(local), session: memoryStorage(values) },
    permissions: { contains: async () => true },
    windows: { create: async value => { windows.push(value); } },
    tabs: { query: async () => [{ id: 7 }], sendMessage: async (_tab, message, options) => {
      notifications.push({ message, options });
      if (message.type === 'OPEN_SOURCE') source = message.source;
      if (message.type === 'SOURCE_RESOLVE') return source;
      if (message.type === 'READ_IMAGE') return { image: { dataUrl: 'data:image/png;base64,eA==', width: 1, height: 1 } };
      return { ok: true };
    } },
  };
  return { api, values, windows, notifications, make: () => createService(api) };
}
async function open(service, token = 'img') {
  const result = await service.handle({ type: 'TASK_OPEN', sourceKind: 'image', token, url: 'https://images.example/private.png?secret=PRIVATE_URL' }, child);
  await service.handle({ type: 'SOURCE_BIND', sourceId: result.sourceId }, page);
  return result.sourceId;
}
test('worker restart restores source and pending access without retaining private content', async () => {
  const f = fixture(), before = f.make(), sourceId = await open(before);
  await before.handle({ type: 'REQUEST_ACCESS', purpose: 'image', sourceId }, page);
  const token = new URL(f.windows[0].url).searchParams.get('access');
  const after = f.make();
  assert.equal((await after.handle({ type: 'ACCESS_GET', token }, popup)).purpose, 'image');
  assert.equal((await after.handle({ type: 'READ_SOURCE', requestId: 'read', sourceId }, page)).image.width, 1);
  await after.handle({ type: 'ACCESS_RESULT', token, granted: true }, popup);
  await assert.rejects(after.handle({ type: 'ACCESS_RESULT', token, granted: true }, popup), { code: 'PERMISSION' });
  assert.doesNotMatch(JSON.stringify(f.values), /PRIVATE_URL|private-test-key|private\.png|data:image|translation|apiKey/);
  assert.equal(f.notifications.find(x => x.message.type === 'SOURCE_RESOLVE').options.documentId, 'top-doc');
});
test('source identity, navigation and close reject stale recovery', async () => {
  const f = fixture(), first = f.make(), sourceId = await open(first), after = f.make();
  await assert.rejects(after.handle({ type: 'READ_SOURCE', requestId: 'other', sourceId }, { ...page, documentId: 'new-document' }), { code: 'IMAGE_READ' });
  await after.forgetTab(7);
  await assert.rejects(f.make().handle({ type: 'READ_SOURCE', requestId: 'closed', sourceId }, page), { code: 'IMAGE_READ' });
});
test('source bounds, per-tab access replacement and expiry survive restart', async () => {
  const f = fixture(), service = f.make();
  for (let i = 0; i < 7; i++) await open(service, 'image-' + i);
  assert.equal(f.values[BROWSER_STATE_KEY].sources.length, 4);
  const sourceId = f.values[BROWSER_STATE_KEY].sources.at(-1).id;
  for (let i = 0; i < 2; i++) await service.handle({ type: 'REQUEST_ACCESS', purpose: 'image', sourceId }, page);
  assert.equal(f.values[BROWSER_STATE_KEY].pending.length, 1);
  const token = f.values[BROWSER_STATE_KEY].pending[0].token;
  f.values[BROWSER_STATE_KEY].pending[0].created = Date.now() - 300001;
  await assert.rejects(f.make().handle({ type: 'ACCESS_GET', token }, popup), { code: 'PERMISSION' });
});
test('session write failure does not create an unrecoverable authorization window', async () => {
  const f = fixture(); f.api.storage.session.set = async () => { throw Error('quota'); };
  await assert.rejects(f.make().handle({ type: 'REQUEST_ACCESS', purpose: 'capture', intent: 'capture' }, page), { code: 'STORAGE' });
  assert.equal(f.windows.length, 0);
});
test('settings broadcast after restart needs no page registration and carries only public status', async () => {
  const f = fixture();
  await f.make().handle({ type: 'SET_ENABLED', enabled: false }, popup);
  const message = f.notifications.find(x => x.message.type === 'STATUS_CHANGED').message;
  assert.equal(message.data.enabled, false); assert.doesNotMatch(JSON.stringify(message), /apiKey|private|baseUrl/);
});
test('restarted worker resets capture instead of continuing an old pixel transaction', async () => {
  const f = fixture(); await f.make().handle({ type: 'CAPTURE_MODE', active: true }, page);
  f.notifications.length = 0;
  await f.make().handle({ type: 'TASK_OPEN', sourceKind: 'text', text: 'Hello' }, page);
  assert(f.notifications.some(x => x.message.type === 'CAPTURE_RESET'));
  assert.deepEqual(f.values[BROWSER_STATE_KEY].capturing, []);
});
test('cancellation during source restoration never starts pixel reads', async () => {
  const f = fixture(), sourceId = await open(f.make()); let resolve;
  const original = f.api.tabs.sendMessage;
  f.api.tabs.sendMessage = async (tab, message, options) => message.type === 'SOURCE_RESOLVE' ? new Promise(done => { resolve = done; }) : original(tab, message, options);
  const restarted = f.make(), pending = restarted.handle({ type: 'READ_SOURCE', sourceId, requestId: 'cancel-read' }, page);
  const rejected = assert.rejects(pending, { code: 'CANCELLED' });
  while (!resolve) await new Promise(done => setImmediate(done));
  await restarted.handle({ type: 'CANCEL', requestId: 'cancel-read' }, page);
  resolve({ url: 'https://images.example/image.png', token: 'img' }); await rejected;
  assert.equal(f.notifications.some(x => x.message.type === 'READ_IMAGE'), false);
});
test('a failed source write can be retried into a recoverable handle', async () => {
  const f = fixture(), original = f.api.storage.session.set; let fail = true;
  f.api.storage.session.set = async value => { if (fail) throw Error('quota'); return original(value); };
  const service = f.make();
  await assert.rejects(open(service), { code: 'STORAGE' }); fail = false;
  const sourceId = await open(service);
  assert.equal((await f.make().handle({ type: 'READ_SOURCE', requestId: 'retry-source', sourceId }, page)).image.width, 1);
});
