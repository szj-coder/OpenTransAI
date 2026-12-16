const posts = document.querySelector('#posts'), output = document.querySelector('#results');
const nativeStyle = getComputedStyle, nativeQuery = Document.prototype.querySelectorAll, NativeIntersection = globalThis.IntersectionObserver;
const nativeTimeout = globalThis.setTimeout;
let metrics = { globalButtons: 0, styles: 0, owners: new Set(), reconcileMs: 0 }, instance;
globalThis.setTimeout = (callback, ms, ...args) => {
  const measured = new Error().stack.includes('/extension/');
  return nativeTimeout(() => { const start = performance.now(); try { callback(...args); } finally { if (measured) metrics.reconcileMs += performance.now() - start; } }, ms);
};
globalThis.getComputedStyle = element => { metrics.styles++; const owner = element.closest?.('article,shreddit-post'); if (owner) metrics.owners.add(owner.id); return nativeStyle(element); };
Document.prototype.querySelectorAll = function(selector) { if (selector === 'button,[role="button"]' || selector === 'button, [role="button"]') metrics.globalButtons++; return nativeQuery.call(this, selector); };
const listeners = new Set();
Object.defineProperty(window, 'chrome', { value: { runtime: { id: 'scan-fixture', getURL: path => '/extension/' + path,
  onMessage: { addListener: fn => listeners.add(fn), removeListener: fn => listeners.delete(fn) },
  sendMessage: async () => ({ ok: true, data: { enabled: true, configured: true, configRevision: 'one', defaultLanguage: 'zh-CN' } }),
} } });
for (const file of ['errors-shared', 'text-limits', 'page-shared', 'inline-progress']) await import('/extension/lib/' + file + '.js');
if ((await fetch('/extension/lib/inline-scan.js')).ok) await import('/extension/lib/inline-scan.js');
for (const file of ['x-translation', 'reddit-translation']) await import('/extension/lib/' + file + '.js');
const delay = ms => new Promise(done => setTimeout(done, ms));
const until = async predicate => { const end = performance.now() + 10000; while (!predicate()) { if (performance.now() > end) throw Error('扫描初始化超时'); await delay(20); } };
const entry = site => `[data-opentransai-${site}-entry]`;
function populate(site, count) {
  posts.innerHTML = Array.from({ length: count }, (_, id) => site === 'x'
    ? `<article data-testid="tweet" id="post-${id}"><a href="https://x.com/example/status/${id}">Author</a><button data-testid="translateTweet">Show translation</button><div data-testid="tweetText">Hello post ${id}</div></article>`
    : `<shreddit-post id="post-${id}" permalink="/example/${id}"><div class="md" slot="text-body"><p>Hello post ${id}</p></div></shreddit-post>`).join('');
}
globalThis.runInlineBenchmark = async (site, lazy = false) => {
  instance?.dispose(); globalThis.IntersectionObserver = lazy ? NativeIntersection : undefined;
  populate(site, 500); instance = OpenTransAIPage[site === 'x' ? 'createXTranslation' : 'createRedditTranslation']();
  await until(() => posts.querySelectorAll(entry(site)).length > 0);
  if (!lazy) await until(() => posts.querySelectorAll(entry(site)).length === 500);
  await delay(100);
  const initialized = posts.querySelectorAll(entry(site)).length;
  metrics = { globalButtons: 0, styles: 0, owners: new Set(), reconcileMs: 0 };
  const target = posts.firstElementChild.querySelector(site === 'x' ? '[data-testid="tweetText"]' : 'p');
  const start = performance.now(); target.firstChild.data += ' changed'; await delay(100);
  const result = { site, globalButtons: metrics.globalButtons, styles: metrics.styles, owners: metrics.owners.size, initialized, reconcileMs: metrics.reconcileMs, elapsedMs: performance.now() - start };
  instance.dispose(); instance = null; globalThis.IntersectionObserver = NativeIntersection; return result;
};
document.querySelector('#run').onclick = async () => {
  output.dataset.complete = 'false'; const rows = [];
  for (const site of ['x', 'reddit']) for (const lazy of [false, true]) {
    const name = site + (lazy ? ' 邻近视口初始化' : ' 500 帖子仅检查变更项');
    try {
      const result = await runInlineBenchmark(site, lazy);
      if (!lazy && (result.globalButtons !== 0 || result.owners > 3)) throw Error(JSON.stringify(result));
      if (lazy && result.initialized >= 500) throw Error('初始化了全部远处帖子');
      rows.push('PASS ' + name + ': ' + JSON.stringify(result));
    } catch (error) { rows.push('FAIL ' + name + ': ' + error.message); }
    output.textContent = rows.join('\n');
  }
  output.dataset.complete = 'true';
};
