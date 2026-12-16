import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

// Exercise the real controller and capture state machine together. Only DOM
// rendering, Chrome transport, and the unrelated translation panel are doubles.
async function controller() {
  let next = 0, receive, actions, capture;
  const listeners = new Map(), frames = [], layers = [], messages = [], states = [], notices = [], pauses = [];
  const faults = {};
  const node = (tag, className = '', textContent = '') => ({
    tagName: tag.toUpperCase(), className, textContent, dataset: {}, style: {}, children: [], hidden: false,
    listeners: new Map(), append(...children) { this.children.push(...children); }, focus() {}, setAttribute() {},
    addEventListener(type, listener) { this.listeners.set(type, listener); }, removeEventListener(type) { this.listeners.delete(type); },
  });
  const document = {
    activeElement: { isConnected: true, focus() {} },
    addEventListener(type, listener) { if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(listener); },
    removeEventListener(type, listener) { listeners.set(type, (listeners.get(type) || []).filter(value => value !== listener)); },
  };
  const window = { addEventListener() {}, removeEventListener() {} }; window.top = window;
  const chrome = { runtime: {
    id: 'test-extension', getURL: path => `chrome-extension://test-extension/${path}`,
    onMessage: { addListener(listener) { receive = listener; }, removeListener() {} },
    async sendMessage(message) {
      messages.push(message);
      if (message.type === 'CAPTURE_MODE' && message.active && faults.start) return faults.start();
      if (message.type === 'CAPTURE_REGION' && faults.region) return faults.region();
      let data = {};
      if (message.type === 'STATUS') data = { enabled: true, configured: true, configRevision: 'revision-1', defaultLanguage: 'zh-CN' };
      if (message.type === 'PREPARE_CAPTURE') data = { allowed: true };
      if (message.type === 'READ_SOURCE' || message.type === 'CAPTURE_REGION') data = { image: { dataUrl: 'data:image/png;base64,eA==', width: 100, height: 100 } };
      return { ok: true, data };
    },
    connect() { return { onMessage: { addListener() {} }, onDisconnect: { addListener() {} }, postMessage() {}, disconnect() {} }; },
  } };
  const context = vm.createContext({ document, window, chrome, location: { href: 'https://page.example/' },
    performance: { timeOrigin: 1000, now: () => 100 }, crypto: { randomUUID: () => `id-${++next}` },
    setInterval: () => ++next, clearInterval() {}, requestAnimationFrame: callback => frames.push(callback),
    HTMLInputElement: class {}, HTMLTextAreaElement: class {}, Date,
  });
  vm.runInContext(await readFile(new URL('../extension/lib/errors-shared.js', import.meta.url), 'utf8'), context);
  vm.runInContext(await readFile(new URL('../extension/lib/page-shared.js', import.meta.url), 'utf8'), context);
  Object.assign(context.OpenTransAIPage, {
    el: node, lineIcon: () => node('svg'), viewport: () => ({ left: 0, top: 0, width: 800, height: 600 }), digest: async () => 'image-digest',
    layer(id) { const layer = { id, surface: node('div'), hidden: true, show() { this.hidden = false; }, hide() { this.hidden = true; } }; layers.push(layer); return layer; },
    createEntries: () => ({ hide() {}, claim() {}, read: async () => ({}), context: async () => {}, selection: async () => {} }),
    createPanel(callbacks) { actions = callbacks; return {
      open(value) { states.push({ ...value }); }, render(value) { states.push({ ...value }); }, close() {},
      pause(value) { pauses.push(value); }, notice(value) { notices.push(value); }, contains: () => false,
      resetScroll() {}, focus() {}, get pinned() { return false; },
    }; },
  });
  vm.runInContext(await readFile(new URL('../extension/lib/capture.js', import.meta.url), 'utf8'), context);
  const createCapture = context.OpenTransAIPage.createCapture;
  context.OpenTransAIPage.createCapture = options => (capture = createCapture(options));
  vm.runInContext(await readFile(new URL('../extension/content.js', import.meta.url), 'utf8'), context);
  const flush = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
  await flush(); // Initial privacy status precedes all page listeners.
  messages.length = 0;
  const captureLayer = layers.find(layer => layer.id === 'opentransai-capture');
  return {
    actions, capture, captureLayer, faults, messages, states, notices, pauses, frames, flush,
    async open() { receive({ type: 'OPEN_SOURCE', source: { kind: 'image', id: 'old-image' } }, null, () => {}); await flush(); },
    async begin() { actions.capture(); await flush(); },
    select() {
      const shade = captureLayer.surface.children.find(child => child.className === 'shade');
      shade.listeners.get('pointerdown')({ target: shade, pointerId: 1, button: 0, clientX: 20, clientY: 20, preventDefault() {}, stopPropagation() {} });
      shade.listeners.get('pointermove')({ pointerId: 1, clientX: 100, clientY: 100 });
      shade.listeners.get('pointerup')({ pointerId: 1, clientX: 100, clientY: 100 });
    },
    confirm() { const controls = captureLayer.surface.children.find(child => child.className === 'controls'); return controls.children.find(child => child.dataset.action === 'capture-confirm').listeners.get('click')({}); },
  };
}

const failure = { ok: false, code: 'CONNECTION', error: '扩展连接已断开，请重试；若仍失败，请刷新网页。' };

test('current capture startup failure is visible after overlay rollback', async () => {
  const h = await controller(); h.faults.start = async () => failure;
  await h.begin();
  assert.equal(h.capture.active, false); assert.equal(h.captureLayer.hidden, true);
  assert.deepEqual(h.pauses, [true, false], 'startup rollback must restore panel visibility');
  assert.equal(h.states.at(-1)?.error, failure.error, 'startup rollback must not erase its own error presentation intent');
});

test('capture startup failure preserves an existing task and reports the failure', async () => {
  const h = await controller(); await h.open(); h.faults.start = async () => failure;
  await h.begin();
  assert.equal(h.capture.active, false); assert.equal(h.states.at(-1).source.id, 'old-image');
  const shown = h.notices.at(-1);
  assert.equal(typeof shown === 'string' ? shown : shown?.message, failure.error, 'restoring the old task must not silently discard startup failure');
});

test('user cancellation suppresses a late capture startup failure', async () => {
  const h = await controller(); let resolve;
  h.faults.start = () => new Promise(done => { resolve = done; });
  await h.begin(); h.capture.cancel(); resolve(failure); await h.flush();
  assert.equal(h.capture.active, false); assert.equal(h.captureLayer.hidden, true);
  assert.equal(h.states.length, 0); assert.equal(h.notices.length, 0);
});

test('late startup failure cannot cancel a replacement capture', async () => {
  const h = await controller(), starts = [];
  h.faults.start = () => new Promise(resolve => starts.push(resolve));
  await h.begin(); h.capture.cancel(); await h.begin();
  assert.equal(starts.length, 2); assert.equal(h.capture.active, true);
  starts[0](failure); await h.flush();
  assert.equal(h.capture.active, true, 'obsolete startup rollback cancelled the replacement capture');
  starts[1]({ ok: true, data: {} }); await h.flush();
  assert.equal(h.captureLayer.hidden, false); assert.equal(h.states.length, 0); assert.equal(h.notices.length, 0);
});

test('late startup success cannot reveal a replacement capture before it is ready', async () => {
  const h = await controller(), starts = [];
  h.faults.start = () => new Promise(resolve => starts.push(resolve));
  await h.begin(); h.capture.cancel(); await h.begin();
  starts[0]({ ok: true, data: {} }); await h.flush();
  assert.equal(h.captureLayer.hidden, true, 'obsolete startup resumed the replacement before its own preparation finished');
  starts[1]({ ok: true, data: {} }); await h.flush();
  assert.equal(h.captureLayer.hidden, false); assert.equal(h.capture.active, true);
});

test('cancelling during screenshot paint wait prevents a new capture request', async () => {
  const h = await controller(); await h.begin(); h.select();
  const pending = h.confirm(); h.capture.cancel();
  while (h.frames.length) h.frames.shift()(); await pending;
  assert.equal(h.capture.active, false);
  assert.equal(h.messages.filter(message => message.type === 'CAPTURE_REGION').length, 0, 'cancellation must be checked again after awaiting the hidden-overlay paint');
});

test('screenshot failure does not expose an arbitrary service message', async () => {
  const h = await controller();
  h.faults.region = async () => ({ ok: false, code: 'PRIVATE_CODE', error: 'private token at https://private.example/' });
  await h.begin(); h.select(); const pending = h.confirm();
  while (h.frames.length) h.frames.shift()(); await pending;
  const controls = h.captureLayer.surface.children.find(child => child.className === 'controls');
  const error = controls.children.find(child => child.className === 'capture-error');
  assert.ok(error.textContent, 'a current screenshot failure must remain visible');
  assert.doesNotMatch(error.textContent, /private|token|https:/i);
});
