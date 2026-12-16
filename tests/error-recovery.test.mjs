import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeError, errorRecovery, TranslationError } from '../extension/lib/errors.js';

test('unsupported HTTP requests keep actionable details and require configuration correction', async () => {
  const { translate, DEFAULT_SETTINGS } = await import('../extension/lib/core.js');
  const { errorResponse, fromResponse } = await import('../extension/lib/errors.js');
  for (const status of [400, 404, 422]) {
    let failure;
    try { await translate('hello', { ...DEFAULT_SETTINGS, apiKey: 'fixture' }, { fetchImpl: async () => new Response('private-token', { status }) }); }
    catch (error) { failure = error; }
    const restored = fromResponse(JSON.parse(JSON.stringify(errorResponse(failure))));
    assert.equal(restored.code, 'CONFIG'); assert.match(restored.message, new RegExp('HTTP ' + status));
    assert.equal(errorRecovery(restored.code).retry, false); assert.equal(errorRecovery(restored.code).settings, true);
    assert.doesNotMatch(restored.message, /private-token/);
  }
});

test('unknown native errors never expose arbitrary messages, codes, or stacks', () => {
  for (const error of [new Error('private token at https://private.test'), { code: 'PRIVATE_CODE', message: 'private value' }, null, 'raw-secret']) {
    const safe = normalizeError(error);
    assert.equal(safe.code, 'SERVICE'); assert.doesNotMatch(safe.message, /private|secret|https:/i);
    assert.equal(safe.stack, undefined);
  }
});

test('native lifecycle, timeout and cancellation errors use stable shared codes', () => {
  assert.equal(normalizeError(Error('Extension context invalidated.')).code, 'EXTENSION_CONTEXT');
  assert.equal(normalizeError(Error('Could not establish connection. Receiving end does not exist.')).code, 'CONNECTION');
  assert.equal(normalizeError({ name: 'TimeoutError' }).code, 'TIMEOUT');
  assert.equal(normalizeError({ name: 'AbortError' }).code, 'CANCELLED');
});

test('trusted application errors retain actionable validation detail', () => {
  const error = new TranslationError('请填写模型名称。', 'CONFIG');
  assert.deepEqual(normalizeError(error), { code: 'CONFIG', message: '请填写模型名称。' });
});

test('recovery routes corrective actions instead of retrying invalid configuration or source', () => {
  for (const code of ['AUTH', 'CONFIG', 'DISABLED', 'PERMISSION', 'UNSUPPORTED_IMAGE', 'LIMIT', 'EXTENSION_CONTEXT', 'PAGE_RESTRICTED', 'CAPTURE_CHANGED', 'CAPTURE_PERMISSION']) {
    assert.equal(errorRecovery(code).retry, false, code);
  }
  for (const code of ['CONNECTION', 'SERVICE', 'RATE_LIMIT', 'TIMEOUT', 'FORMAT', 'CONFIG_CHANGED', 'IMAGE_READ']) {
    assert.equal(errorRecovery(code).retry, true, code);
  }
  assert.equal(errorRecovery('AUTH').settings, true);
  assert.equal(errorRecovery('IMAGE_PERMISSION').access, true);
  assert.equal(errorRecovery('CAPTURE_CHANGED').capture, true);
  assert.equal(errorRecovery('LIMIT', 'text').capture, false);
});

test('invalid image dimensions keep a source-correction recovery rather than model settings', async () => {
  const { validateImage } = await import('../extension/lib/core.js');
  let failure;
  try { validateImage({ width: 8001, height: 1, dataUrl: 'data:image/png;base64,eA==' }); } catch (error) { failure = error; }
  const safe = normalizeError(failure);
  assert.equal(safe.code, 'LIMIT'); assert.equal(errorRecovery(safe.code, 'image').capture, true);
  assert.equal(errorRecovery(safe.code, 'image').settings, false);
});

test('safe message markers on arbitrary caught errors do not grant message trust', async () => {
  const { errorResponse, fromResponse } = await import('../extension/lib/errors.js');
  const raw = { code: 'SERVICE', message: 'private raw secret', safeMessage: true };
  assert.doesNotMatch(normalizeError(raw).message, /private|secret/);
  assert.equal(errorResponse(raw).safeMessage, undefined);
  const wire = errorResponse(new TranslationError('请填写模型名称。', 'CONFIG'));
  assert.equal(fromResponse(JSON.parse(JSON.stringify(wire))).message, '请填写模型名称。');
  assert.doesNotMatch(fromResponse({ code: 'SERVICE', error: 'x'.repeat(501), safeMessage: true }).message, /xxx/);
});

test('provider truncation requires a smaller source instead of repeating the identical request', async () => {
  const { translate, DEFAULT_SETTINGS } = await import('../extension/lib/core.js');
  for (const streaming of [false, true]) {
    const body = streaming
      ? 'data: {"choices":[{"delta":{},"finish_reason":"length"}]}\n\n'
      : JSON.stringify({ choices: [{ message: { content: '{}' }, finish_reason: 'length' }] });
    await assert.rejects(translate('hello', { ...DEFAULT_SETTINGS, apiKey: 'fixture' }, {
      ...(streaming ? { onProgress() {} } : {}),
      fetchImpl: async () => new Response(body, { headers: { 'content-type': streaming ? 'text/event-stream' : 'application/json' } }),
    }), { code: 'LIMIT' });
  }
});
