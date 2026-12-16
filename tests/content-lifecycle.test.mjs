import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

// Run the real content controller; substitute only page widgets and Chrome I/O.
async function controller({ child = false, missingRuntime = false } = {}) {
  let pinned = false, actions, receive, entryError, uuid = 0, prepare, captureStarts = 0, opened = 0, closed = 0, renders = 0, focused = 0, rendered, now = 100;
  const ports = [], messages = [], selections = [], notices = [], listeners = new Map();
  const timers = new Map(), faults = {};
  const panelHost = { id: 'opentransai-root' };
  const capture = { active: false, async begin() { captureStarts++; capture.active = true; }, cancel() { capture.active = false; }, verify: () => ({}) };
  const status = { enabled: true, configured: true, defaultLanguage: 'zh-CN', configRevision: 'revision-1' };
  const image = { dataUrl: 'data:image/png;base64,eA==', width: 100, height: 100 };
  const A = {
    uid: () => `test-id-${++uuid}`,
    createEntries: ({ onError }) => { entryError = onError; return { hide() {}, claim() {}, read: async () => ({}), context: async () => { if (faults.context) throw faults.context; }, async selection(snapshot) { selections.push(snapshot); } }; },
    createPanel(callbacks) {
      actions = callbacks;
      return {
        get pinned() { return pinned; },
        open(task) { pinned = false; opened++; rendered = { ...task }; },
        render(task) { renders++; rendered = { ...task }; },
        contains(event) { return event.composedPath().includes(panelHost); },
        close() { closed++; }, pause() {}, focus() {}, resetScroll() {}, notice(text) { notices.push(text); },
      };
    },
    createCapture: () => capture,
    digest: async () => 'same-image-digest',
    async send(type, payload = {}) {
      messages.push({ type, ...payload });
      if (type === 'STATUS') return status;
      if (type === 'READ_SOURCE') return { image };
      if (type === 'PREPARE_CAPTURE') return prepare ? prepare() : { allowed: true };
      return {};
    },
  };
  const window = { addEventListener() {}, removeEventListener() {} }; window.top = child ? {} : window;
  const document = {
    activeElement: { isConnected: true, focus() { focused++; } },
    addEventListener(type, listener) { listeners.set(type, listener); },
    removeEventListener(type, listener) { if (listeners.get(type) === listener) listeners.delete(type); },
  };
  const chrome = {
    runtime: {
      id: 'test-extension',
      getURL: path => `chrome-extension://test-extension/${path}`,
      onMessage: { addListener(listener) { receive = listener; }, removeListener() {} },
      async sendMessage({ type, ...payload }) {
        if (faults.send) return faults.send(type, payload);
        return { ok: true, data: await A.send(type, payload) };
      },
      connect() {
        if (faults.connect) throw faults.connect;
        const port = {
          onMessage: { addListener(listener) { port.receive = listener; } },
          onDisconnect: { addListener(listener) { port.disconnected = listener; } },
          disconnect() { port.closed = true; if (faults.disconnect) throw faults.disconnect; },
          postMessage(payload) { if (faults.post) throw faults.post; port.payload = payload; },
        };
        ports.push(port); return port;
      },
    },
  };
  const runtime = chrome.runtime;
  if (missingRuntime) delete chrome.runtime;
  const context = vm.createContext({
    window, document, chrome, location: { href: 'https://page.example/' },
    performance: { timeOrigin: 1000, now: () => now },
    crypto: { randomUUID: A.uid }, setInterval(fn) { const id = ++uuid; timers.set(id, fn); return id; }, clearInterval(id) { timers.delete(id); },
    HTMLInputElement: class {}, HTMLTextAreaElement: class {}, Date,
    getSelection: () => ({ rangeCount: 1, isCollapsed: false, toString: () => 'selected text', getRangeAt: () => ({ getBoundingClientRect: () => ({ left: 10, right: 50, top: 20, bottom: 40 }) }) }),
  });
  vm.runInContext(await readFile(new URL('../extension/lib/errors-shared.js', import.meta.url), 'utf8'), context);
  vm.runInContext(await readFile(new URL('../extension/lib/page-shared.js', import.meta.url), 'utf8'), context);
  const { send: _send, ...widgets } = A;
  Object.assign(context.OpenTransAIPage, widgets);
  vm.runInContext(await readFile(new URL('../extension/content.js', import.meta.url), 'utf8'), context);
  const flush = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
  await flush(); // Initial privacy status precedes all page listeners.
  messages.length = 0;
  const dispatch = message => receive?.(message, null, () => {});
  return {
    ports, messages, notices, flush, panelHost, capture, chrome, runtime, timers, faults, listeners, document, selections,
    pin(value) { pinned = value; },
    entryError(error, anchor) { entryError(error, anchor); },
    get actions() { return actions; }, get task() { return rendered; },
    stats: () => ({ captureStarts, opened, closed, renders, focused }),
    tick() { now += 10; return 1000 + now; },
    pointer(path = [{}]) { const event = { composedPath: () => path, preventDefault() { assert.fail('page click was blocked'); }, stopPropagation() { assert.fail('page click was swallowed'); } }; listeners.get('pointerdown')?.(event); },
    prepare(callback) { prepare = callback; },
    dispatch, response(message) { return new Promise(resolve => receive(message, null, resolve)); },
    async open(id = 'image-source-1') { dispatch({ type: 'OPEN_SOURCE', source: { kind: 'image', id }, anchor: null }); await flush(); },
  };
}

test('missing text geometry recovers only the matching local selection before focus moves', async () => {
  for (const [text, frameId, matches] of [['selected text', 0, true], ['unrelated', 0, false], ['selected text', 3, false]]) {
    const h = await controller();
    h.dispatch({ type: 'OPEN_SOURCE', source: { kind: 'text', id: 'word', text, frameId }, anchor: null });
    await h.flush();
    assert.deepEqual(h.task.anchor && { ...h.task.anchor }, matches ? { left: 10, right: 50, top: 20, bottom: 40 } : null);
    assert.equal(h.ports.length, 1);
  }
});

test('selection errors keep the click anchor and late iframe placement cannot replace a newer panel', async () => {
  const h = await controller(), anchor = { left: 70, right: 95, top: 200, bottom: 224 };
  const startedAt = h.tick(); h.tick();
  h.entryError({ code: 'LIMIT' }, anchor);
  assert.equal(h.task.anchor, anchor);
  const response = await h.response({ type: 'OPEN_SOURCE', startedAt, source: { kind: 'text', id: 'late-frame', text: 'old', frameId: 2 } });
  assert.equal(response.suppressed, true);
  assert.equal(h.task.anchor, anchor);
  assert.equal(h.ports.length, 0);
});

test('outside pointer closes and cancels without restoring old focus or accepting late stream events', async () => {
  const h = await controller(); await h.open();
  const port = h.ports[0], requestId = port.payload.requestId, before = h.stats();
  h.tick(); h.pointer();
  assert.equal(h.stats().closed, 1); assert.equal(h.stats().focused, 0);
  assert.equal(port.closed, true); assert(h.messages.some(m => m.type === 'CANCEL' && m.requestId === requestId));
  for (const type of ['RECOGNIZED', 'PROGRESS', 'DONE', 'ERROR']) port.receive({ type, requestId, data: { text: 'late', translation: 'late', outcome: 'translated' } });
  port.disconnected(); await h.flush();
  assert.equal(h.stats().opened, before.opened); assert.equal(h.stats().renders, before.renders);
});
test('a late source binding failure cannot open a closed task again', async () => {
  const h = await controller(); let reject;
  h.faults.send = type => type === 'SOURCE_BIND' ? new Promise((_resolve, fail) => { reject = fail; }) : { ok: true, data: {} };
  h.dispatch({ type: 'OPEN_SOURCE', source: { kind: 'image', id: 'binding' } }); await h.flush();
  const opened = h.stats().opened; h.actions.close(); reject(Object.assign(Error('storage'), { code: 'STORAGE' })); await h.flush();
  assert.equal(h.stats().opened, opened); assert.equal(h.ports.length, 0);
});
test('image access results are bound to the task intent even when the source is reused', async () => {
  const h = await controller(); await h.open('same-source'); h.actions.access(); await h.flush();
  const access = h.messages.find(message => message.type === 'REQUEST_ACCESS');
  h.actions.close(); await h.open('same-source');
  const before = h.ports.length;
  h.dispatch({ type: 'ACCESS_FINISHED', purpose: 'image', sourceId: 'same-source', intent: access.intent, granted: true }); await h.flush();
  assert.equal(h.ports.length, before);
  h.dispatch({ type: 'ACCESS_FINISHED', purpose: 'image', sourceId: 'same-source', intent: h.task.id, granted: true }); await h.flush();
  assert.equal(h.ports.length, before + 1);
});

test('entry failure replaces a running task in the same panel and rejects stale stream updates', async () => {
  const h = await controller(); await h.open();
  const old = h.ports[0], requestId = old.payload.requestId;
  const error = { sourceKind: 'image', message: '网页脚本未连接', code: 'PAGE_CONNECTION', hint: '请刷新网页', details: 'request-123' };
  const response = await h.response({ type: 'ENTRY_ERROR', expectedUrl: 'https://page.example/', error });
  assert.equal(response.ok, true); assert.equal(old.closed, true);
  assert.equal(h.task.entryError, error); assert.equal(h.task.state, 'error');
  old.receive({ type: 'DONE', requestId, data: { translation: 'stale' } });
  assert.equal(h.task.translation, '');
  h.actions.close(); assert.equal(h.stats().closed, 1);
});

test('entry errors cannot replace a panel after navigation and iframe failures reply without hanging', async () => {
  const h = await controller(); await h.open(); const before = h.stats().opened;
  const response = await h.response({ type: 'ENTRY_ERROR', expectedUrl: 'https://old.example/', error: {} });
  assert.equal(response.ok, false); assert.equal(h.stats().opened, before);
  const child = await controller({ child: true });
  child.faults.context = Object.assign(Error('翻译已关闭'), { code: 'DISABLED' });
  const reply = await child.response({ type: 'CONTEXT_IMAGE', url: 'https://example.test/image.png' });
  assert.equal(reply.ok, false); assert.equal(reply.code, 'DISABLED'); assert.equal(child.stats().opened, 0);
});

test('panel contents and selection trigger do not dismiss the translation', async () => {
  const h = await controller(); await h.open(); h.tick();
  h.pointer([{}, h.panelHost]); h.pointer([{ id: 'opentransai-entry' }]);
  assert.equal(h.stats().closed, 0); assert.notEqual(h.ports[0].closed, true);
});

test('capture selection keeps the previous task, including forwarded iframe clicks', async () => {
  const h = await controller(); await h.open(); h.actions.capture(); await h.flush();
  assert.equal(h.capture.active, true);
  const at = h.tick(); h.pointer(); h.dispatch({ type: 'DISMISS_PANEL', at });
  assert.equal(h.stats().closed, 0); assert.notEqual(h.ports[0].closed, true);
  h.capture.active = false; h.dispatch({ type: 'CAPTURE_VISIBILITY', active: true }); h.pointer();
  assert.equal(h.stats().closed, 0);
});

test('explicit close still restores the original focus once', async () => {
  const h = await controller(); await h.open(); h.actions.close();
  assert.equal(h.stats().focused, 1);
  h.actions.close(); assert.equal(h.stats().focused, 1);
});

test('late iframe outside click cannot dismiss a newer panel', async () => {
  const h = await controller(); await h.open(); const at = h.tick();
  h.tick(); await h.open('new-source');
  h.dispatch({ type: 'DISMISS_PANEL', at }); assert.equal(h.stats().closed, 0);
  h.dispatch({ type: 'DISMISS_PANEL', at: h.tick() }); assert.equal(h.stats().closed, 1);
});

test('iframe outside pointer forwards only a timestamp and ignores plugin/capture surfaces', async () => {
  const h = await controller({ child: true }); h.pointer([{ id: 'opentransai-entry' }]);
  assert.equal(h.messages.length, 0);
  const at = h.tick(); h.pointer(); await h.flush();
  assert.equal(h.messages.length, 1); assert.equal(h.messages[0].type, 'DISMISS_PANEL'); assert.equal(h.messages[0].at, at);
  h.dispatch({ type: 'CAPTURE_VISIBILITY', active: true }); h.pointer(); assert.equal(h.messages.length, 1);
});

for (const termination of ['close', 'replace']) {
  test(`late capture preparation cannot reopen overlay after ${termination}`, async () => {
    const h = await controller(); await h.open(); let resolve;
    h.prepare(() => new Promise(done => { resolve = done; }));
    h.actions.capture(); await h.flush();
    assert.equal(typeof resolve, 'function');
    if (termination === 'close') h.actions.close(); else await h.open('image-source-2');
    resolve({ allowed: true }); await h.flush();
    assert.equal(h.stats().captureStarts, 0, 'obsolete capture preparation opened an overlay');
  });
}

test('late capture preparation error cannot reopen an error panel after close', async () => {
  const h = await controller(); await h.open(); let reject;
  h.prepare(() => new Promise((_resolve, fail) => { reject = fail; }));
  h.actions.capture(); await h.flush(); h.actions.close();
  reject(Object.assign(Error('截图准备失败'), { code: 'CAPTURE_UNAVAILABLE' })); await h.flush();
  assert.equal(h.stats().opened, 1, 'late preparation error reopened the closed translation panel');
});

test('late capture permission completion cannot resume capture after close', async () => {
  const h = await controller(); await h.open(); h.prepare(() => ({ allowed: false }));
  h.actions.capture(); await h.flush();
  const request = h.messages.find(message => message.type === 'REQUEST_ACCESS' && message.purpose === 'capture');
  assert(request, 'capture permission was never requested');
  h.actions.close(); h.prepare(() => ({ allowed: true }));
  h.dispatch({ type: 'ACCESS_FINISHED', purpose: 'capture', granted: true, intent: request.intent }); await h.flush();
  assert.equal(h.stats().captureStarts, 0, 'obsolete capture permission opened an overlay');
});

for (const kind of ['image', 'screenshot']) {
  test(`${kind} starts with automatic language selection and retries without making the default explicit`, async () => {
    const h = await controller();
    h.dispatch({ type: 'OPEN_SOURCE', source: { kind, id: 'auto-source', image: { dataUrl: 'data:image/png;base64,eA==', width: 1, height: 1 } } });
    await h.flush();
    const first = h.ports[0], requestId = first.payload.requestId;
    assert.equal(Object.hasOwn(first.payload, 'targetLanguage'), false);
    const recognized = { text: '你好', sourceLanguage: 'zh-CN', warnings: [] };
    first.receive({ type: 'RECOGNIZED', requestId, data: recognized });
    first.receive({ type: 'ERROR', requestId, error: '暂时不可用', code: 'SERVICE' });
    h.actions.retry(); await h.flush();
    const retry = h.ports[1];
    assert.equal(Object.hasOwn(retry.payload, 'targetLanguage'), false);
    assert.deepEqual(retry.payload.recognized, recognized);
    assert.equal(retry.payload.image, undefined);
    retry.receive({ type: 'DONE', requestId: retry.payload.requestId, data: { ...recognized, targetLanguage: 'en', translation: 'Hello', outcome: 'translated' } });
    assert.equal(h.task.state, 'ready'); assert.equal(h.task.targetLanguage, 'en');
  });
}

test('a text language switch reuses the source label only for the current selection', async () => {
  const h = await controller();
  h.dispatch({ type: 'OPEN_SOURCE', source: { kind: 'text', id: 'first-selection', text: '头发', languageHint: 'zh-CN' } }); await h.flush();
  const automatic = h.ports[0];
  automatic.receive({ type: 'DONE', requestId: automatic.payload.requestId, data: { sourceLanguage: 'zh-Hans', targetLanguage: 'en', translation: 'Hair' } });

  h.actions.language('zh-TW'); await h.flush();
  const local = h.ports[1].payload;
  assert.equal(local.text, '头发');
  assert.equal(local.sourceLanguage, 'zh-Hans');
  assert.equal(local.targetLanguage, 'zh-TW');
  assert.equal(local.languageHint, 'zh-CN');

  h.dispatch({ type: 'OPEN_SOURCE', source: { kind: 'text', id: 'new-selection', text: 'Different selection' } }); await h.flush();
  assert.equal(Object.hasOwn(h.ports[2].payload, 'sourceLanguage'), false);
});

test('reopening an automatically translated Chinese image reuses its English result', async () => {
  const h = await controller(); await h.open();
  const first = h.ports[0], requestId = first.payload.requestId;
  const recognized = { text: '你好', sourceLanguage: 'zh-CN', warnings: [] };
  first.receive({ type: 'RECOGNIZED', requestId, data: recognized });
  first.receive({ type: 'DONE', requestId, data: { ...recognized, targetLanguage: 'en', translation: 'Hello', outcome: 'translated' } });
  await h.open();
  assert.equal(h.ports.length, 1, 'automatic English result triggered another translation');
  assert.equal(h.task.translation, 'Hello'); assert.equal(h.task.targetLanguage, 'en'); assert.equal(h.task.state, 'ready');
});

test('a manual same-language choice does not replace automatic direction when reopening the image', async () => {
  const h = await controller(); await h.open();
  const first = h.ports[0], requestId = first.payload.requestId;
  const recognized = { text: '你好', sourceLanguage: 'zh-CN', warnings: [] };
  first.receive({ type: 'RECOGNIZED', requestId, data: recognized });
  first.receive({ type: 'DONE', requestId, data: { ...recognized, targetLanguage: 'en', translation: 'Hello', outcome: 'translated' } });
  h.actions.language('zh-CN'); await h.flush();
  const explicit = h.ports[1];
  assert.equal(explicit.payload.targetLanguage, 'zh-CN'); assert.equal(explicit.payload.image, undefined);
  explicit.receive({ type: 'DONE', requestId: explicit.payload.requestId, data: { ...recognized, targetLanguage: 'zh-CN', translation: recognized.text, outcome: 'same-language' } });
  await h.open();
  assert.equal(h.ports.length, 3, 'manual same-language result masked automatic English translation');
  assert.equal(Object.hasOwn(h.ports[2].payload, 'targetLanguage'), false);
  assert.deepEqual(h.ports[2].payload.recognized, recognized);
  assert.equal(h.ports[2].payload.image, undefined);
});

test('target change reuses successful empty OCR without submitting image for another recognition', async () => {
  const h = await controller(); await h.open();
  const first = h.ports[0], requestId = first.payload.requestId;
  const recognized = { text: '', sourceLanguage: 'und', warnings: [] };
  first.receive({ type: 'RECOGNIZED', requestId, data: recognized });
  first.receive({ type: 'DONE', requestId, data: { ...recognized, targetLanguage: 'zh-CN', translation: '', outcome: 'empty' } });
  assert.equal(h.task.state, 'empty');
  h.actions.language('ja'); await h.flush();
  for (const port of h.ports.slice(1)) {
    assert.equal(port.payload.image, undefined, 'target-only change resubmitted pixels for recognition');
    assert.deepEqual(port.payload.recognized, recognized);
    assert.equal(port.payload.targetLanguage, 'ja');
  }
  assert.equal(h.messages.filter(message => message.type === 'READ_SOURCE').length, 1, 'target-only change reread the source image');
  assert.equal(h.task.explicitTarget, 'ja');
  assert.deepEqual(h.task.recognized, recognized);
});

test('matching permission intent resumes the still-current capture request', async () => {
  const h = await controller(); await h.open(); h.prepare(() => ({ allowed: false }));
  h.actions.capture(); await h.flush();
  const request = h.messages.find(message => message.type === 'REQUEST_ACCESS' && message.purpose === 'capture');
  assert.equal(typeof request?.intent, 'string'); assert(request.intent.length > 0);
  h.prepare(() => ({ allowed: true }));
  h.dispatch({ type: 'ACCESS_FINISHED', purpose: 'capture', granted: true, intent: request.intent }); await h.flush();
  assert.equal(h.stats().captureStarts, 1, 'valid permission intent was ignored');
});

test('A09 switching to image B rejects every late recognized/progress/done update from image A', async () => {
  const h = await controller(); await h.open('image-source-A');
  const old = h.ports[0], oldRequest = old.payload.requestId;
  await h.open('image-source-B');
  const current = h.ports[1], requestId = current.payload.requestId;
  assert.notEqual(requestId, oldRequest);
  const stale = [
    { type: 'RECOGNIZED', data: { text: 'stale A', sourceLanguage: 'en', warnings: [] } },
    { type: 'PROGRESS', data: { sourceLanguage: 'en', targetLanguage: 'zh-CN', translation: '过期图片 A' } },
    { type: 'DONE', data: { sourceLanguage: 'en', targetLanguage: 'zh-CN', translation: '过期图片 A 完成', outcome: 'translated' } },
  ];
  for (const message of stale) {
    old.receive({ ...message, requestId: oldRequest });
    assert.equal(h.task.source.id, 'image-source-B'); assert.equal(h.task.requestId, requestId);
    assert.equal(h.task.recognized, undefined); assert.equal(h.task.translation, ''); assert.equal(h.task.busy, true);
  }
  const recognized = { text: 'fresh B', sourceLanguage: 'en', warnings: [] };
  current.receive({ type: 'RECOGNIZED', requestId, data: recognized });
  current.receive({ type: 'DONE', requestId, data: { sourceLanguage: 'en', targetLanguage: 'zh-CN', translation: '当前图片 B', outcome: 'translated' } });
  for (const message of stale) old.receive({ ...message, requestId: oldRequest });
  assert.equal(h.task.source.id, 'image-source-B'); assert.equal(h.task.translation, '当前图片 B');
  assert.deepEqual(h.task.recognized, recognized); assert.equal(h.task.state, 'ready'); assert.equal(h.task.busy, false);
});

test('A16 consecutive target changes reject older language responses while retaining OCR and latest result', async () => {
  const h = await controller(); await h.open();
  const first = h.ports[0], requestId = first.payload.requestId;
  const recognized = { text: 'Hello', sourceLanguage: 'en', warnings: [] };
  first.receive({ type: 'RECOGNIZED', requestId, data: recognized });
  first.receive({ type: 'DONE', requestId, data: { sourceLanguage: 'en', targetLanguage: 'zh-CN', translation: '你好', outcome: 'translated' } });
  h.actions.language('ja'); await h.flush(); const old = h.ports[1];
  h.actions.language('fr'); await h.flush(); const current = h.ports[2];
  assert.equal(old.payload.targetLanguage, 'ja'); assert.equal(current.payload.targetLanguage, 'fr');
  assert.deepEqual(old.payload.recognized, recognized); assert.deepEqual(current.payload.recognized, recognized);
  assert.equal(old.payload.image, undefined); assert.equal(current.payload.image, undefined);
  const stale = [
    { type: 'RECOGNIZED', data: { text: 'Wrong stale text', sourceLanguage: 'ja', warnings: [] } },
    { type: 'PROGRESS', data: { sourceLanguage: 'en', targetLanguage: 'ja', translation: 'こんにちは' } },
    { type: 'DONE', data: { sourceLanguage: 'en', targetLanguage: 'ja', translation: 'こんにちは 完成', outcome: 'translated' } },
  ];
  for (const message of stale) {
    old.receive({ ...message, requestId: old.payload.requestId });
    assert.equal(h.task.explicitTarget, 'fr'); assert.equal(h.task.translation, '你好');
    assert.deepEqual(h.task.recognized, recognized); assert.equal(h.task.busy, true); assert.equal(h.task.switching, true);
  }
  current.receive({ type: 'PROGRESS', requestId: current.payload.requestId, data: { sourceLanguage: 'en', targetLanguage: 'fr', translation: 'Bon' } });
  current.receive({ type: 'DONE', requestId: current.payload.requestId, data: { sourceLanguage: 'en', targetLanguage: 'fr', translation: 'Bonjour', outcome: 'translated' } });
  for (const message of stale) old.receive({ ...message, requestId: old.payload.requestId });
  assert.equal(h.task.targetLanguage, 'fr'); assert.equal(h.task.explicitTarget, 'fr'); assert.equal(h.task.translation, 'Bonjour');
  assert.deepEqual(h.task.recognized, recognized); assert.equal(h.task.busy, false); assert.equal(h.task.state, 'ready');
  assert.equal(h.messages.filter(message => message.type === 'READ_SOURCE').length, 1);
});

test('missing runtime at injection installs no controller widgets or page listeners', async () => {
  const h = await controller({ missingRuntime: true });
  assert.equal(h.actions, undefined);
  assert.equal(h.listeners.size, 0);
  assert.equal(h.timers.size, 0);
});

test('runtime removal retires the old page controller, including throwing port disconnect and late events', async () => {
  const h = await controller(); await h.open();
  const old = h.ports[0], before = h.stats(), count = h.messages.length;
  h.faults.disconnect = Error('Extension context invalidated.');
  delete h.chrome.runtime;
  assert.doesNotThrow(() => h.pointer());
  assert.equal(old.closed, true); assert.equal(h.timers.size, 0); assert.equal(h.listeners.size, 0);
  assert.equal(h.stats().closed, before.closed + 1);
  old.receive({ type: 'DONE', requestId: old.payload.requestId, data: { translation: 'late' } });
  old.disconnected(); h.dispatch({ type: 'OPEN_SOURCE', source: { kind: 'text', text: 'late' } }); await h.flush();
  assert.equal(h.stats().renders, before.renders); assert.equal(h.stats().opened, before.opened);
  assert.equal(h.messages.length, count, 'invalidated context attempted new service work');
});

test('invalidation during connect closes the task instead of opening another error panel', async () => {
  const h = await controller(); h.faults.connect = Error('Extension context invalidated.');
  await h.open();
  assert.equal(h.stats().opened, 1); assert.equal(h.stats().closed, 1);
  assert.equal(h.timers.size, 0); assert.equal(h.listeners.size, 0);
  await h.open('ignored'); assert.equal(h.stats().opened, 1);
});

test('invalidation during heartbeat stops timers even if no disconnect event arrives', async () => {
  const h = await controller(); await h.open(); h.faults.post = Error('Extension context invalidated.');
  const heartbeat = [...h.timers.values()].at(-1); heartbeat();
  assert.equal(h.timers.size, 0); assert.equal(h.stats().closed, 1);
});

test('invalidation cancels pending screenshot preparation and rejects late permission completion', async () => {
  const h = await controller(); await h.open(); let resolve;
  h.prepare(() => new Promise(done => { resolve = done; }));
  h.actions.capture(); await h.flush(); delete h.runtime.id; h.pointer();
  resolve({ allowed: true }); await h.flush();
  h.dispatch({ type: 'ACCESS_FINISHED', granted: true, purpose: 'capture' });
  assert.equal(h.stats().captureStarts, 0); assert.equal(h.timers.size, 0);
  assert.equal(h.stats().closed, 1);
});

test('temporary port connection errors keep retry available and do not retire the controller', async () => {
  const h = await controller(); h.faults.connect = Error('Could not establish connection. Receiving end does not exist.');
  await h.open(); assert.equal(h.task.state, 'error'); assert.equal(h.stats().closed, 0);
  delete h.faults.connect; h.actions.retry(); await h.flush();
  assert.equal(h.ports.length, 1); assert.equal(h.task.busy, true);
});

test('a non-string active element id does not prevent starting a translation or restoring focus', async () => {
  const h = await controller(); h.document.activeElement.id = { tagName: 'INPUT' };
  await h.open();
  assert.equal(h.ports.length, 1, 'translation failed before reaching its port');
  assert.equal(h.task.busy, true); assert.notEqual(h.task.state, 'error');
  h.actions.close(); assert.equal(h.stats().focused, 1);
});

test('selection event paths tolerate non-string ids and still exclude plugin nodes', async () => {
  const h = await controller(), namedWindow = { id: { tagName: 'INPUT' } };
  const mouseup = path => h.listeners.get('mouseup')({ button: 0, composedPath: () => path });
  assert.doesNotThrow(() => mouseup([{}, namedWindow])); await h.flush();
  assert.equal(h.selections.length, 1); assert.equal(h.selections[0].text, 'selected text');
  assert.doesNotThrow(() => mouseup([{}, namedWindow, { id: 'opentransai-root' }])); await h.flush();
  assert.equal(h.selections.length, 1, 'selecting plugin text must not create a page entry');
});


test('pinning keeps an active stream across page and iframe clicks; explicit close still cancels', async () => {
  const h = await controller(); await h.open(); h.pin(true); h.tick();
  const port = h.ports[0], requestId = port.payload.requestId;
  h.pointer(); h.dispatch({ type: 'DISMISS_PANEL', at: h.tick() });
  assert.equal(h.stats().closed, 0); assert.equal(port.closed, undefined);
  port.receive({ type: 'PROGRESS', requestId, data: { translation: 'still streaming' } });
  assert.equal(h.task.translation, 'still streaming');
  h.actions.close(); assert.equal(h.stats().closed, 1); assert.equal(port.closed, true);
});


test('Escape from an iframe closes a pinned top panel without accepting a stale event or interrupting capture', async () => {
  const top = await controller(), child = await controller({ child: true });
  const stale = child.tick(); await top.open(); top.pin(true);
  top.dispatch({ type: 'CLOSE_PANEL', at: stale - 20 }); assert.equal(top.stats().closed, 0);
  child.listeners.get('keydown')({ key: 'Escape' }); await child.flush();
  const close = child.messages.find(m => m.type === 'CLOSE_PANEL'); assert(close, 'iframe Esc was not forwarded');
  top.capture.active = true; top.dispatch(close); assert.equal(top.stats().closed, 0);
  top.capture.active = false; top.dispatch(close); assert.equal(top.stats().closed, 1);
  child.dispatch({ type: 'CAPTURE_VISIBILITY', active: true });
  child.messages.length = 0; child.listeners.get('keydown')({ key: 'Escape' }); await child.flush();
  assert.equal(child.messages.length, 0, 'iframe Escape interrupted screenshot selection');
});

for (const action of ['settings', 'access']) {
  test(`${action} failure is an auxiliary notice and preserves the active translation`, async () => {
    const h = await controller(); await h.open();
    const old = h.ports[0], id = old.payload.requestId;
    old.receive({ type: 'PROGRESS', requestId: id, data: { translation: '已生成部分' } });
    h.faults.send = async () => { throw Error('browser failure https://private.test'); };
    h.actions[action](); await h.flush();
    assert.equal(h.task.busy, true); assert.equal(h.task.state, 'translating');
    assert.equal(h.task.translation, '已生成部分'); assert.equal(old.closed, undefined);
    assert.equal(h.notices.length, 1); assert.doesNotMatch(h.notices[0], /private/);
    old.receive({ type: 'DONE', requestId: id, data: { translation: '正常完成', outcome: 'translated' } });
    assert.equal(h.task.state, 'ready'); assert.equal(h.task.translation, '正常完成');
  });
}

test('late settings failure cannot reopen a dismissed translation panel', async () => {
  const h = await controller(); await h.open(); let reject;
  h.faults.send = type => type === 'OPEN_SETTINGS' ? new Promise((_, fail) => { reject = fail; }) : { ok: true, data: {} };
  h.actions.settings(); h.actions.close(); const before = h.stats();
  reject(Error('settings unavailable')); await h.flush();
  assert.equal(h.stats().opened, before.opened); assert.equal(h.stats().renders, before.renders);
  assert.equal(h.notices.length, 0);
});

test('repeated settings clicks share one pending action and can retry after failure', async () => {
  const h = await controller(); await h.open(); let reject, calls = 0;
  h.faults.send = type => {
    if (type !== 'OPEN_SETTINGS') return { ok: true, data: {} };
    calls++; return new Promise((_resolve, fail) => { reject = fail; });
  };
  h.actions.settings(); h.actions.settings(); await h.flush(); assert.equal(calls, 1);
  reject(Error('native failure')); await h.flush();
  h.actions.settings(); await h.flush(); assert.equal(calls, 2);
  reject(Error('native failure')); await h.flush(); assert.equal(h.task.busy, true);
});

test('terminal authentication failure rejects duplicate errors and disconnect notifications', async () => {
  const h = await controller(); await h.open(); const port = h.ports[0], requestId = port.payload.requestId;
  port.receive({ type: 'PROGRESS', requestId, data: { translation: '已有片段' } });
  port.receive({ type: 'ERROR', requestId, error: 'private-key', code: 'AUTH' });
  assert.equal(h.task.busy, false); assert.equal(h.task.translation, '已有片段');
  assert.doesNotMatch(h.task.error, /private-key/); assert.equal(h.timers.size, 0);
  const renders = h.stats().renders;
  h.actions.retry(); await h.flush(); assert.equal(h.ports.length, 1);
  port.receive({ type: 'ERROR', requestId, code: 'AUTH' }); port.disconnected();
  assert.equal(h.stats().renders, renders);
});

test('cancelled entry does not open a panel or interrupt an unrelated translation', async () => {
  const h = await controller(); h.entryError({ name: 'AbortError' });
  assert.equal(h.stats().opened, 0);
});

test('cancelled auxiliary operation remains silent and preserves loading', async () => {
  const h = await controller(); await h.open();
  h.faults.send = async () => ({ ok: false, code: 'CANCELLED' });
  h.actions.settings(); await h.flush();
  assert.equal(h.task.busy, true); assert.equal(h.notices.length, 0);
});

test('repeated retry while pending does not send another translation request', async () => {
  const h = await controller(); await h.open();
  h.actions.retry(); h.actions.retry(); await h.flush();
  assert.equal(h.ports.length, 1); assert.equal(h.ports[0].closed, undefined);
});

test('terminal stream failure clears timers and preserves partial content with safe feedback', async () => {
  const h = await controller(); await h.open(); const port = h.ports[0], requestId = port.payload.requestId;
  port.receive({ type: 'PROGRESS', requestId, data: { translation: '保留片段' } });
  port.receive({ type: 'ERROR', requestId, code: 'SERVICE', error: 'Internal raw token-secret' });
  assert.equal(h.timers.size, 0); assert.equal(h.task.busy, false); assert.equal(h.task.translation, '保留片段');
  assert.equal(h.task.code, 'SERVICE'); assert.doesNotMatch(h.task.error, /raw|token-secret/);
});

test('a repeated entry error cannot resurrect its dismissed panel', async () => {
  const h = await controller();
  const error = { requestId: 'failed-entry-1', sourceKind: 'image', code: 'ENTRY_FAILED', message: '入口失败' };
  await h.response({ type: 'ENTRY_ERROR', expectedUrl: 'https://page.example/', error });
  h.actions.close(); const before = h.stats();
  const response = await h.response({ type: 'ENTRY_ERROR', expectedUrl: 'https://page.example/', error });
  assert.equal(h.stats().opened, before.opened); assert.equal(response.ok, true); assert.equal(response.suppressed, true);
});

test('entry failure started before a newer task cannot replace the current translation', async () => {
  const h = await controller(), startedAt = h.tick(); h.tick(); await h.open('newer-image');
  const before = h.stats(), port = h.ports[0];
  const response = await h.response({ type: 'ENTRY_ERROR', expectedUrl: 'https://page.example/', error: { requestId: 'old-entry', startedAt, sourceKind: 'image', code: 'ENTRY_FAILED', message: '入口失败' } });
  assert.equal(h.stats().opened, before.opened); assert.equal(h.task.source.id, 'newer-image');
  assert.equal(port.closed, undefined); assert.equal(response.suppressed, true);
});

test('Escape cancels screenshot preparation before the first panel exists', async () => {
  const h = await controller(); let reject;
  h.prepare(() => new Promise((_, fail) => { reject = fail; }));
  h.dispatch({ type: 'BEGIN_CAPTURE' }); await h.flush();
  h.listeners.get('keydown')({ key: 'Escape' });
  reject(Error('prepare failed')); await h.flush();
  assert.equal(h.stats().opened, 0); assert.equal(h.stats().captureStarts, 0);
});

test('Escape dismisses a pending entry error before the first panel exists', async () => {
  const h = await controller(), startedAt = h.tick(); h.tick();
  h.listeners.get('keydown')({ key: 'Escape' });
  const response = await h.response({ type: 'ENTRY_ERROR', expectedUrl: 'https://page.example/', error: { requestId: 'first-pending', startedAt, sourceKind: 'image', code: 'ENTRY_FAILED' } });
  assert.equal(h.stats().opened, 0); assert.equal(response.suppressed, true);
});

test('iframe Escape cancels preparation before the first panel exists', async () => {
  const h = await controller(); let reject;
  h.prepare(() => new Promise((_, fail) => { reject = fail; }));
  h.dispatch({ type: 'BEGIN_CAPTURE' }); await h.flush();
  h.dispatch({ type: 'CLOSE_PANEL', at: h.tick() });
  reject(Error('prepare failed')); await h.flush();
  assert.equal(h.stats().opened, 0); assert.equal(h.stats().captureStarts, 0);
});

test('iframe Escape dismisses an initial pending entry error', async () => {
  const h = await controller(), startedAt = h.tick();
  h.dispatch({ type: 'CLOSE_PANEL', at: h.tick() });
  const response = await h.response({ type: 'ENTRY_ERROR', expectedUrl: 'https://page.example/', error: { requestId: 'iframe-first', startedAt, sourceKind: 'image', code: 'ENTRY_FAILED' } });
  assert.equal(h.stats().opened, 0); assert.equal(response.suppressed, true);
});

test('a stale iframe Escape does not cancel a newer first screenshot preparation', async () => {
  const h = await controller(), at = h.tick(); h.tick(); let resolve;
  h.prepare(() => new Promise(done => { resolve = done; }));
  h.dispatch({ type: 'BEGIN_CAPTURE' }); await h.flush();
  h.dispatch({ type: 'CLOSE_PANEL', at }); resolve({ allowed: true }); await h.flush();
  assert.equal(h.stats().captureStarts, 1);
});

test('a late entry failure cannot cancel a newer screenshot selection', async () => {
  const h = await controller(), startedAt = h.tick(); h.tick();
  h.dispatch({ type: 'BEGIN_CAPTURE' }); await h.flush();
  assert.equal(h.capture.active, true);
  const response = await h.response({ type: 'ENTRY_ERROR', expectedUrl: 'https://page.example/', error: { requestId: 'older-before-capture', startedAt, sourceKind: 'image', code: 'ENTRY_FAILED' } });
  assert.equal(h.capture.active, true); assert.equal(h.stats().opened, 0); assert.equal(response.suppressed, true);
});

test('switching restores the previous language on cancellation or failure and retries the failed target', async () => {
  const h = await controller(); await h.open();
  const deliver = (port, type, data, code) => port.receive({ type, data, code, requestId: port.payload.requestId });
  const first = h.ports[0];
  deliver(first, 'RECOGNIZED', { text: 'Hello', sourceLanguage: 'en', warnings: [] });
  deliver(first, 'DONE', { sourceLanguage: 'en', targetLanguage: 'zh-CN', translation: '你好', outcome: 'translated' });
  h.actions.language('ja'); await h.flush();
  assert.equal(h.task.translation, '你好'); assert.equal(h.task.targetLanguage, 'zh-CN');
  h.actions.cancel(); await h.flush();
  assert.equal(h.task.state, 'ready'); assert.equal(h.task.switchCancelled, true);
  assert.equal(h.task.targetLanguage, 'zh-CN'); assert.equal(h.task.explicitTarget, undefined);
  deliver(h.ports[1], 'DONE', { targetLanguage: 'ja', translation: 'late' });
  assert.equal(h.task.translation, '你好');
  h.actions.language('fr'); await h.flush();
  deliver(h.ports[2], 'ERROR', null, 'SERVICE');
  assert.equal(h.task.failedTarget, 'fr'); assert.equal(h.task.targetLanguage, 'zh-CN'); assert.equal(h.task.translation, '你好');
  h.actions.retry(); await h.flush();
  const retry = h.ports[3];
  assert.equal(retry.payload.targetLanguage, 'fr');
  deliver(retry, 'PROGRESS', { targetLanguage: 'fr', translation: 'Bon' });
  h.actions.cancel();
  assert.equal(h.task.state, 'cancelled'); assert.equal(h.task.translation, 'Bon'); assert.equal(h.task.targetLanguage, 'fr');
});

test('successful reconfiguration offers a manual retry without replaying an old request', async () => {
  const h = await controller(); await h.open();
  const first = h.ports[0];
  first.receive({ type: 'ERROR', code: 'AUTH', requestId: first.payload.requestId });
  h.actions.retry(); await h.flush(); assert.equal(h.ports.length, 1);
  h.dispatch({ type: 'STATUS_CHANGED', data: { enabled: true, configured: true, configRevision: 'revision-2' } });
  await h.flush(); assert.equal(h.ports.length, 1); assert.equal(h.task.state, 'configured'); assert.equal(h.task.error, '');
  h.actions.retry(); await h.flush(); assert.equal(h.ports.length, 2);
});
