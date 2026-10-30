import test from 'node:test';
import assert from 'node:assert/strict';
import { createPreviewParser } from '../extension/lib/preview-parser.js';
import { partialTranslation } from '../extension/lib/stream.js';
import { createProgressSender } from '../extension/lib/progress-sender.js';
function clock() {
  let now = 0, id = 0; const timers = new Map();
  return { now: () => now, schedule(fn, ms) { timers.set(++id, { at: now + ms, fn }); return id; }, cancel: id => timers.delete(id),
    advance(ms) { const end = now + ms; while (true) { const next = [...timers].sort(([, a], [, b]) => a.at - b.at)[0]; if (!next || next[1].at > end) break; now = next[1].at; timers.delete(next[0]); next[1].fn(); } now = end; }, timers };
}
for (const body of ['你好 "quotes" \\path\n😀', 'x'.repeat(12000)]) test('incremental preview preserves escapes and consumes input once: ' + body.length, () => {
  const raw = JSON.stringify({ sourceLanguage: 'en', targetLanguage: 'zh-CN', translation: body });
  const parser = createPreviewParser(); let output;
  for (let i = 0; i < raw.length; i++) {
    output = parser.push(raw[i]); const reference = partialTranslation(raw.slice(0, i + 1));
    if (reference?.translation) assert.deepEqual(output, { ...reference });
  }
  assert.equal(output.translation, body); assert.equal(parser.consumedChars, raw.length);
});
test('incremental preview handles field order, fences and split Unicode escapes', () => {
  for (const raw of ['```json\n{"translation":"a\\uD83D\\uDE00","targetLanguage":"zh-CN","sourceLanguage":"en"}\n```', '{"sourceLanguage":"en","targetLanguage":"zh-CN","translation":"x\\n\\t\\\\\\\""}']) {
    const parser = createPreviewParser(); let value;
    for (const char of raw) value = parser.push(char);
    assert.deepEqual(value, { ...partialTranslation(raw) });
  }
  for (const raw of ['{"extra":"bad"}', '{"translation":"bad\\q"}', '{"translation":"a","translation":"b"}']) assert.equal(createPreviewParser().push(raw), null);
});
test('12000 Chinese characters in four-character chunks stay below 32 snapshots and 1 MiB', () => {
  const time = clock(), snapshots = [], parser = createPreviewParser(); let activities = 0;
  const sender = createProgressSender({ ...time, progress: value => snapshots.push(value), activity: () => activities++ });
  const raw = JSON.stringify({ sourceLanguage: 'en', targetLanguage: 'zh-CN', translation: '译'.repeat(12000) });
  for (let i = 0; i < raw.length; i += 4) { time.advance(1); sender.activity(); const value = parser.push(raw.slice(i, i + 4)); if (value?.sourceLanguage && value.targetLanguage && value.translation) sender.push(value); }
  sender.flush(); sender.stop();
  const bytes = snapshots.reduce((sum, value) => sum + Buffer.byteLength(JSON.stringify(value)), 0);
  assert(snapshots.length <= 32, `snapshots=${snapshots.length}`); assert(bytes < 1024 * 1024, `bytes=${bytes}`);
  assert(activities <= 5); assert.equal(snapshots.at(-1).translation.length, 12000); assert.equal(time.timers.size, 0);
});
test('first progress is immediate, terminal flush is immediate and cancellation discards queued data', () => {
  const time = clock(), values = [], sender = createProgressSender({ ...time, progress: x => values.push(x), activity() {} });
  sender.push('first'); assert.deepEqual(values, ['first']);
  sender.push('second'); assert.deepEqual(values, ['first']); sender.flush(); assert.deepEqual(values, ['first', 'second']);
  sender.push('late'); sender.stop(); time.advance(1000); sender.flush(); assert.deepEqual(values, ['first', 'second']);
  assert.equal(time.timers.size, 0);
});
