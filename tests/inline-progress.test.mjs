import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
const limits = await readFile(new URL('../extension/lib/text-limits.js', import.meta.url), 'utf8');
const script = await readFile(new URL('../extension/lib/inline-progress.js', import.meta.url), 'utf8');
function fixture() {
  let time = 0, id = 0, valid = true;
  const timers = new Map(), paints = [];
  const context = vm.createContext({ OpenTransAIPage: {}, Date: { now: () => time },
    setTimeout(fn, delay) { const key = ++id; timers.set(key, { fn, at: time + delay }); return key; },
    clearTimeout(key) { timers.delete(key); },
  });
  vm.runInContext(limits, context);
  vm.runInContext(script, context);
  const progress = context.OpenTransAIPage.createInlineProgress({ isCurrent: () => valid, render: text => paints.push({ text, at: time }) });
  return { progress, paints, timers, invalidate() { valid = false; }, advance(ms) {
    const end = time + ms;
    while (true) {
      const next = [...timers].filter(([, task]) => task.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      time = next[1].at; timers.delete(next[0]); next[1].fn();
    }
    time = end;
  } };
}
test('first valid snapshot is immediate and later snapshots are deduplicated/coalesced at 100ms', () => {
  const f = fixture();
  for (const value of [null, 7, {}, '', '  ', 'a'.repeat(100001)]) assert.equal(f.progress.push(value), false);
  f.progress.push('你'); assert.deepEqual(f.paints, [{ text: '你', at: 0 }]);
  f.advance(20); f.progress.push('你好'); f.progress.push('你好'); f.advance(20); f.progress.push('你好，世界');
  assert.equal(f.timers.size, 1); f.advance(59); assert.equal(f.paints.length, 1);
  f.advance(1); assert.deepEqual(f.paints[1], { text: '你好，世界', at: 100 });
  f.progress.push('你好，世界'); f.advance(100); assert.equal(f.paints.length, 2);
});
test('inline snapshots accept 100,000 code points and discard oversized updates and completions', () => {
  const f = fixture(), allowed = '𠀀'.repeat(100_000);
  assert.equal(f.progress.push(allowed), true);
  assert.equal(f.progress.push(allowed + '😀'), false);
  f.progress.flush(allowed + 'x');
  f.advance(150);
  assert.deepEqual(f.paints, [{ text: allowed, at: 0 }]);
});
test('completion flush overrides queued preview and stopping prevents late writes', () => {
  const f = fixture(); f.progress.push('Partial'); f.advance(10); f.progress.push('Queued');
  f.progress.flush('Final'); f.progress.stop(); f.advance(1000); f.progress.push('Late'); f.progress.flush('Later');
  assert.deepEqual(f.paints.map(p => p.text), ['Partial', 'Final']); assert.equal(f.timers.size, 0);
});
test('failure flush renders the latest buffered snapshot before stopping', () => {
  const f = fixture(); f.progress.push('第一段'); f.progress.push('第一段\n第二段'); f.progress.flush(); f.progress.stop(); f.advance(1000);
  assert.deepEqual(f.paints.map(p => p.text), ['第一段', '第一段\n第二段']);
});
test('cancel discards queued previews and does not cache or revive the task', () => {
  const f = fixture(); f.progress.push('First'); f.progress.push('Buffered'); f.progress.stop(); f.advance(1000);
  assert.equal(f.progress.push('Late'), false); assert.deepEqual(f.paints.map(p => p.text), ['First']);
});
test('task validity is checked again inside delayed callbacks', () => {
  const f = fixture(); f.progress.push('First'); f.progress.push('Buffered'); f.invalidate(); f.advance(100);
  f.progress.flush('Final'); assert.deepEqual(f.paints.map(p => p.text), ['First']); assert.equal(f.timers.size, 0);
});
test('latest snapshots can correct a preview instead of being appended as deltas', () => {
  const f = fixture(); f.progress.push('A'); f.progress.push('AB'); f.progress.push('A'); f.advance(100);
  assert.deepEqual(f.paints.map(p => p.text), ['A']); f.progress.flush('Corrected');
  assert.deepEqual(f.paints.map(p => p.text), ['A', 'Corrected']);
});
test('separate progress controllers do not cancel or coalesce each other', () => {
  const a = fixture(), b = fixture(); a.progress.push('A'); b.progress.push('B'); a.progress.push('AA'); b.progress.push('BB');
  a.progress.stop(); b.advance(100);
  assert.deepEqual(a.paints.map(p => p.text), ['A']); assert.deepEqual(b.paints.map(p => p.text), ['B', 'BB']);
});
