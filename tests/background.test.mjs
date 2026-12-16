import test from 'node:test';
import assert from 'node:assert/strict';

test('旧网页的一次性翻译请求提示刷新，不再悄悄走非流式通道', async () => {
  let listener; let reads = 0;
  globalThis.chrome = {
    runtime: { id: 'test-extension', getURL: path => `chrome-extension://test-extension/${path}`, onMessage: { addListener(fn) { listener = fn; } }, onConnect: { addListener() {} } },
    storage: { local: { setAccessLevel: async () => {}, get: async () => { reads++; return {}; } } },
  };
  try {
    await import('../extension/background.js');
    const reply = await new Promise(resolve => listener({ type: 'TRANSLATE', text: 'hello', requestId: 'legacy' }, { id: 'test-extension', tab: { id: 1 } }, resolve));
    assert.equal(reply.ok, false);
    assert.match(reply.error, /刷新/);
    assert.equal(reads, 0);
  } finally { delete globalThis.chrome; }
});

test('background message boundary removes raw native errors and preserves stable codes', async () => {
  let listener;
  globalThis.chrome = {
    runtime: { id: 'test', getURL: path => `chrome-extension://test/${path}`, onMessage: { addListener(fn) { listener = fn; } }, onConnect: { addListener() {} } },
    storage: { local: { setAccessLevel: async () => {}, get: async () => { throw Error('storage private-token https://private.example'); } } },
  };
  try {
    await import('../extension/background.js?error-boundary');
    const reply = await new Promise(resolve => listener({ type: 'STATUS' }, { id: 'test', tab: { id: 1 } }, resolve));
    assert.equal(reply.ok, false); assert.equal(reply.code, 'SERVICE');
    assert.doesNotMatch(reply.error, /private|https:/);
    const settingsReply = await new Promise(resolve => listener({ type: 'SETTINGS_EDIT' }, { id: 'test', url: 'chrome-extension://test/popup.html' }, resolve));
    assert.equal(settingsReply.code, 'STORAGE'); assert.doesNotMatch(settingsReply.error, /private|https:/);
  } finally { delete globalThis.chrome; }
});
