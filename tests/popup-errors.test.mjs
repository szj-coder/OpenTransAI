import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { normalizeError } from '../extension/lib/errors.js';

async function permissionPopup(request, purpose = 'image') {
  const node = () => ({ children: [], listeners: new Map(), append(...items) { this.children.push(...items); }, replaceChildren() { this.children = []; }, setAttribute() {}, addEventListener(type, fn) { this.listeners.set(type, fn); } });
  const main = node(), calls = [];
  const source = await readFile(process.env.POPUP_SOURCE || new URL('../extension/popup.js', import.meta.url), 'utf8');
  const context = vm.createContext({
    URLSearchParams, location: { search: '?access=fixture-token' },
    document: { querySelector: () => main, createElement: node },
    chrome: { permissions: { request } }, window: { close() {} }, normalizeError,
    send: async (type, payload) => { calls.push({ type, payload }); return { purpose, origins: ['https://example.test/*'] }; },
  });
  await vm.runInContext('(async () => {' + source.replace(/^import .*;$/gm, '') + '})()', context);
  return { main, calls, allow: main.children.find(n => n.className === 'save'), result: main.children.at(-1) };
}

for (const synchronous of [true, false]) test(`permission prompt ${synchronous ? 'throw' : 'rejection'} restores control with safe feedback`, async () => {
  const h = await permissionPopup(() => { const error = Error('private-key in browser native failure'); if (synchronous) throw error; return Promise.reject(error); });
  await h.allow.listeners.get('click')();
  assert.equal(h.allow.disabled, false); assert(h.result.textContent);
  assert.doesNotMatch(h.result.textContent, /private-key|native failure/);
  assert.equal(h.calls.filter(call => call.type === 'ACCESS_RESULT').length, 0);
});

test('repeated permission click while pending issues one browser prompt', async () => {
  let calls = 0, resolve;
  const h = await permissionPopup(() => { calls++; return new Promise(done => { resolve = done; }); });
  const first = h.allow.listeners.get('click')();
  const second = h.allow.listeners.get('click')();
  assert.equal(calls, 1);
  resolve(false); await Promise.all([first, second]);
  assert.equal(h.calls.filter(call => call.type === 'ACCESS_RESULT').length, 1);
});

test('the action names the actual permission scope', async () => {
  assert.equal((await permissionPopup(() => false)).allow.textContent, '允许访问此地址');
  assert.equal((await permissionPopup(() => false, 'capture')).allow.textContent, '允许全站访问');
});
