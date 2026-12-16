import test from 'node:test';
import assert from 'node:assert/strict';
import { send, notice } from '../extension/lib/client.js';

test('identical feedback is rendered once while changed feedback still appears', () => {
  let writes = 0, text = '';
  const element = { dataset: {}, get textContent() { return text; }, set textContent(value) { text = value; writes++; } };
  notice(element, '连接失败', 'error'); notice(element, '连接失败', 'error');
  assert.equal(writes, 1);
  notice(element, '连接成功', 'success'); assert.equal(writes, 2);
});

test('settings client preserves service error codes for recovery', async () => {
  globalThis.chrome = { runtime: { id: 'test', sendMessage: async () => ({ ok: false, code: 'AUTH', error: 'API Key 无效，请检查设置。' }) } };
  try { await assert.rejects(send('TEST'), { code: 'AUTH' }); }
  finally { delete globalThis.chrome; }
});

test('settings client separates extension context from transient transport failures', async () => {
  globalThis.chrome = { runtime: { id: 'test', sendMessage: async () => { throw Error('Extension context invalidated.'); } } };
  try {
    await assert.rejects(send('SETTINGS_EDIT'), { code: 'EXTENSION_CONTEXT' });
    chrome.runtime.sendMessage = async () => { throw Error('Could not establish connection. Receiving end does not exist.'); };
    await assert.rejects(send('SETTINGS_EDIT'), { code: 'CONNECTION' });
  } finally { delete globalThis.chrome; }
});

test('settings client never displays unexpected raw browser or service messages', async () => {
  const secret = 'private-token-value';
  globalThis.chrome = { runtime: { id: 'test', sendMessage: async () => ({ ok: false, code: 'SERVICE', error: `Quota exceeded at https://private.example/?key=${secret}` }) } };
  try {
    await assert.rejects(send('SETTINGS_SAVE'), error => error.code === 'SERVICE' && !error.message.includes(secret) && !error.message.includes('private.example'));
  } finally { delete globalThis.chrome; }
});

test('settings client does not replay a possibly accepted operation after transport failure', async () => {
  let calls = 0;
  globalThis.chrome = { runtime: { id: 'test', sendMessage: async () => { calls++; throw Error('message port closed'); } } };
  try { await assert.rejects(send('TEST')); assert.equal(calls, 1); }
  finally { delete globalThis.chrome; }
});

test('owned actionable messages survive the serialized worker boundary', async () => {
  const { TranslationError, errorResponse } = await import('../extension/lib/errors.js');
  const message = '请求不被支持（HTTP 404），请检查模型名称、服务类型和 API 地址。';
  const wire = JSON.parse(JSON.stringify(errorResponse(new TranslationError(message, 'SERVICE'))));
  globalThis.chrome = { runtime: { id: 'test', sendMessage: async () => ({ ok: false, ...wire }) } };
  try { await assert.rejects(send('TEST'), { code: 'SERVICE', message }); }
  finally { delete globalThis.chrome; }
});
