import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS } from '../extension/lib/core.js';
import { createService } from '../extension/lib/service.js';
import { PRIVACY_VERSION } from '../extension/lib/settings-store.js';
import { BROWSER_STATE_KEY } from '../extension/lib/browser-state.js';
import { memoryStorage } from './memory-storage.js';

const popup = { id: 'fixture', url: 'chrome-extension://fixture/popup.html' };
const page = { id: 'fixture', tab: { id: 8 }, frameId: 0, documentId: 'doc', url: 'https://example.test' };
const settings = { ...DEFAULT_SETTINGS, baseUrl: 'https://model.example/v1', apiKey: 'fixture-session-key', defaultLanguage: 'fr' };
function fixture(local = {}, session = {}, fetchImpl) {
  const opened = [], sent = [], requests = [], levels = {};
  const storage = { local: memoryStorage(local), session: memoryStorage(session) };
  for (const area of Object.keys(storage)) storage[area].setAccessLevel = async ({ accessLevel }) => { levels[area] = accessLevel; };
  const api = {
    storage,
    runtime: { id: popup.id, getURL: name => 'chrome-extension://fixture/' + name },
    permissions: { contains: async () => true },
    tabs: { query: async () => [page.tab], sendMessage: async (...args) => { sent.push(args); } },
    windows: { create: async options => { opened.push(options.url); } },
  };
  const service = createService(api, { fetchImpl: async (url, options) => {
    requests.push(url);
    if (!fetchImpl) throw new Error('Unexpected network request');
    return fetchImpl(url, options);
  } });
  const send = (type, data = {}, sender = popup) => service.handle({ type, ...data }, sender);
  return { send, accept: () => send('PRIVACY_ACCEPT', { version: PRIVACY_VERSION }), service, tabs: api.tabs, levels, storage, local, session, opened, sent, requests };
}

test('首次使用和政策版本过期时，只有设置页可以同意，网页、右键和连接测试均不处理内容', async () => {
  for (const initial of [{}, { privacyConsentVersion: PRIVACY_VERSION - 1, settings }]) {
    const { send, service, opened, requests, sent, local, session } = fixture(structuredClone(initial));
    assert.deepEqual(await send('STATUS', {}, page), { enabled: false, configured: false });
    assert.deepEqual(await send('SETTINGS_EDIT'), { consentRequired: true, version: PRIVACY_VERSION, hasLegacyKey: Boolean(initial.settings) });
    await assert.rejects(send('PRIVACY_ACCEPT', { version: PRIVACY_VERSION - 1 }), { code: 'DISABLED' });
    for (const type of ['PRIVACY_ACCEPT', 'PRIVACY_REVOKE', 'SETTINGS_CLEAR', 'SETTINGS_EDIT']) {
      await assert.rejects(send(type, { version: PRIVACY_VERSION }, page), /权限/);
    }
    for (const type of ['SETTINGS_GET', 'SETTINGS_SAVE', 'SETTINGS_DRAFT_SAVE', 'TEST', 'START_CAPTURE']) {
      await assert.rejects(send(type, { settings }), { code: 'DISABLED' });
    }
    for (const type of ['LOCAL_LANGUAGE', 'TRANSLATE', 'TRANSLATE_IMAGE', 'IMAGE_DIGEST', 'CAPTURE_REGION', 'TASK_OPEN', 'REQUEST_ACCESS']) {
      await assert.rejects(send(type, { text: 'example' }, page), { code: 'DISABLED' });
    }
    await service.contextClicked({ menuItemId: 'image-translation', srcUrl: 'https://example.test/private' }, page.tab);
    assert.deepEqual(opened, [popup.url]);
    assert.deepEqual([requests, sent, local, session], [[], [], initial, {}]);
  }
});

test('可在同意前清除旧 Key，不触发启用或向网页广播旧配置', async () => {
  const { local, session, send, sent } = fixture({ settings });
  await send('SETTINGS_CLEAR');
  assert.equal(local.privacyConsentVersion, undefined);
  assert.equal((await send('SETTINGS_EDIT')).hasLegacyKey, false);
  assert.deepEqual(sent[0][1].data, { enabled: false, configured: false });
  assert.ok(!JSON.stringify([local, session, sent]).includes(settings.apiKey));
});

test('旧 Key 仅在明确同意后迁入受限会话，后台重启可用，会话清空后需重新填写', async () => {
  const { accept, send, session, local, sent, levels } = fixture({ settings });
  const status = await accept();
  assert.ok(status.configured);
  assert.deepEqual(levels, { local: 'TRUSTED_CONTEXTS', session: 'TRUSTED_CONTEXTS' });
  assert.equal(sent[0].length, 2, 'the notification reaches all frames');
  assert.equal(session.serviceKey.apiKey, settings.apiKey);
  assert.equal(session.serviceKey.configRevision, local.configurationRevision);
  await send('SET_ENABLED', { enabled: false });
  await send('SET_DEFAULT_LANGUAGE', { defaultLanguage: 'de' });
  assert.ok(!Object.hasOwn(local.settings, 'apiKey'));
  assert.ok(!JSON.stringify([local, sent]).includes(settings.apiKey));
  assert.equal((await fixture(local, session).send('SETTINGS_GET')).apiKey, settings.apiKey);
  const restarted = await fixture(local).send('SETTINGS_EDIT');
  assert.equal(restarted.settings.apiKey, '');
  assert.equal(restarted.settings.defaultLanguage, 'de');
  assert.equal(restarted.settings.enabled, false);
  assert.equal(restarted.settings.baseUrl, settings.baseUrl);
  for (const change of [{ baseUrl: 'https://other.example' }, { provider: 'gemini' }, { configRevision: 'outdated' }]) {
    const stale = { serviceKey: { ...session.serviceKey, ...change } };
    assert.equal((await fixture(local, stale).send('SETTINGS_GET')).apiKey, '');
  }
});

test('迁移写入失败时不启用，原配置保留且允许修复后重试', async () => {
  for (const area of ['local', 'session']) {
    const { storage, local, session, send, accept } = fixture({ settings });
    const write = storage[area].set;
    storage[area].set = async () => { throw Error('write failure'); };
    await assert.rejects(accept(), /write failure/);
    assert.deepEqual(local, { settings });
    assert.equal(session.serviceKey, undefined);
    assert.equal((await send('STATUS', {}, page)).enabled, false);
    storage[area].set = write;
    assert.equal((await accept()).configured, true);
  }
});

test('会话写入失败时保存和草稿均不落盘，持久设置写入失败时恢复原会话 Key', async () => {
  const { accept, send, local, session, storage } = fixture();
  const { configRevision } = await accept();
  const write = storage.session.set;
  storage.session.set = async () => { throw Error('session unavailable'); };
  await assert.rejects(send('SETTINGS_DRAFT_SAVE', { draft: settings, configRevision }), /session unavailable/);
  await assert.rejects(send('SETTINGS_SAVE', { settings, configRevision }), /session unavailable/);
  assert.ok(!JSON.stringify([session, local]).includes(settings.apiKey));
  storage.session.set = write;
  const saved = await send('SETTINGS_SAVE', { settings, configRevision });
  storage.local.set = async () => { throw Error('local unavailable'); };
  await assert.rejects(send('SETTINGS_SAVE', { settings: { ...settings, apiKey: 'fixture-replacement' }, configRevision: saved.configRevision }), /local unavailable/);
  assert.equal((await send('SETTINGS_GET')).apiKey, settings.apiKey);
  assert.ok(!JSON.stringify(local).includes(settings.apiKey));
});

test('清除配置及撤回同意使草稿、原授权请求和旧设置窗口失效，保留语言及单独管理的日志', async () => {
  for (const action of ['SETTINGS_CLEAR', 'PRIVACY_REVOKE']) {
    const { accept, send, local, session, opened, requests } = fixture({ settings, diagnosticErrors: [] });
    const { configRevision } = await accept();
    await send('SETTINGS_DRAFT_SAVE', { draft: settings, configRevision });
    await send('REQUEST_ACCESS', { purpose: 'capture', intent: 'capture' }, page);
    const token = new URL(opened[0]).searchParams.get('access');
    assert.equal((await send('ACCESS_GET', { token })).purpose, 'capture');
    await send(action);
    assert.equal(session.settingsDraft, undefined);
    assert.equal(session.serviceKey, undefined);
    assert.deepEqual(session[BROWSER_STATE_KEY].pending, []);
    assert.equal(local.settings.baseUrl, '');
    assert.equal(local.settings.model, '');
    assert.equal(local.settings.defaultLanguage, 'fr');
    assert.deepEqual(local.diagnosticErrors, []);
    assert.equal((await send('STATUS', {}, page)).enabled, action !== 'PRIVACY_REVOKE');
    await send('DIAGNOSTICS_CLEAR');
    if (action === 'PRIVACY_REVOKE') await accept();
    await assert.rejects(send('ACCESS_GET', { token }), { code: 'PERMISSION' });
    for (const type of ['TEST', 'SETTINGS_SAVE', 'SETTINGS_DRAFT_SAVE']) {
      await assert.rejects(send(type, { settings, draft: settings, configRevision }), { code: 'CONFIG_CHANGED' });
    }
    assert.equal(requests.length, 0);
  }
});

test('同意通知晚于撤回时，不会重新激活旧页面', async () => {
  const { tabs, accept, send, sent } = fixture();
  const started = Promise.withResolvers(), delayed = Promise.withResolvers();
  tabs.query = async () => { started.resolve(); return delayed.promise; };
  const accepting = accept();
  await started.promise;
  tabs.query = async () => [page.tab];
  await send('PRIVACY_REVOKE');
  delayed.resolve([page.tab]);
  await accepting;
  assert.deepEqual(sent.map(([, message]) => message.data.enabled), [false]);
});

test('撤回同意同时终止正在进行的翻译和连接测试', async () => {
  const signals = [];
  const started = Promise.withResolvers();
  const { accept, send } = fixture({ settings }, {}, async (_url, { signal }) => {
    signals.push(signal);
    if (signals.length === 2) started.resolve();
    return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
  });
  const { configRevision } = await accept();
  const pending = Promise.allSettled([send('TEST', { settings, configRevision }), send('TRANSLATE', { text: 'hello', requestId: 'one' }, page)]);
  await started.promise;
  await send('PRIVACY_REVOKE');
  assert.ok(signals.every(signal => signal.aborted));
  for (const result of await pending) assert.equal(result.status, 'rejected');
});
