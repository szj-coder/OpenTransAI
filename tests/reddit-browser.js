const posts = document.querySelector('#posts'), output = document.querySelector('#results');
const messages = [], ports = [], errors = [], listeners = new Set();
let status, instance;
addEventListener('error', event => errors.push(event.message));
addEventListener('unhandledrejection', event => errors.push(String(event.reason)));
const api = { runtime: { id: 'reddit-fixture', getURL: p => '/extension/' + p,
  onMessage: { addListener: fn => listeners.add(fn), removeListener: fn => listeners.delete(fn) },
  async sendMessage(message) { messages.push(message); return { ok: true, data: message.type === 'STATUS' ? { ...status } : {} }; },
  connect() {
    const port = { onMessage: { addListener: fn => { port.receive = fn; } }, onDisconnect: { addListener: fn => { port.disconnected = fn; } },
      postMessage(message) { if (message.type !== 'PING') port.request = message; }, disconnect() { port.closed = true; },
      done(translation = '你好，Reddit！') { port.receive({ type: 'DONE', requestId: port.request.requestId, data: { translation } }); },
      fail(code = 'SERVICE') { port.receive({ type: 'ERROR', requestId: port.request.requestId, code }); },
    }; ports.push(port); return port;
  },
} };
Object.defineProperty(window, 'chrome', { value: api, configurable: true });
await import('/extension/lib/errors-shared.js'); await import('/extension/lib/text-limits.js'); await import('/extension/lib/page-shared.js'); await import('/extension/lib/inline-progress.js'); await import('/extension/lib/inline-scan.js'); await import('/extension/lib/reddit-translation.js');
const { registerInlineProgressTests, createInlineProgressDemo, waitForInlineEntries } = await import('/tests/inline-progress-browser.js');
const demo = createInlineProgressDemo();
// Real Shreddit renders light DOM through named slots inside its shadow root.
customElements.define('shreddit-post', class extends HTMLElement {
  connectedCallback() { if (!this.shadowRoot) this.attachShadow({ mode: 'open' }).innerHTML = '<slot name="full-post-link"></slot><slot name="credit-bar"></slot><slot name="title"></slot><slot name="text-body"></slot><slot name="post-media-container"></slot><slot name="actions"></slot>'; }
});
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const check = (ok, message) => { if (!ok) throw Error(message); };
const notify = data => { status = { ...status, ...data }; listeners.forEach(fn => fn({ type: 'STATUS_CHANGED', data: { ...status } })); };
function post({ id = '100', text = 'A thoughtful question for the community.', body = 'First paragraph.\nSecond paragraph.', titleOnly = false } = {}) {
  const node = document.createElement('shreddit-post'); node.id = 't3_' + id; node.setAttribute('permalink', `/r/example/comments/${id}/example/`);
  node.style.position = 'relative';
  node.innerHTML = '<div slot="credit-bar" class="credit">r/example · u/author · 2h ago</div><a slot="title"></a><shreddit-post-text-body slot="text-body"><div slot="text-body"><div class="md" property="schema:articleBody"></div><button>Read more</button></div></shreddit-post-text-body><div slot="actions" class="actions">↑ 128 · 24 comments · Share</div>';
  node.querySelector('[slot=title]').textContent = text; node.querySelector('[slot=title]').href = 'https://www.reddit.com' + node.getAttribute('permalink');
  node.querySelector('.md').replaceChildren(...body.split('\n').map(text => { const p = document.createElement('p'); p.textContent = text; return p; }));
  const overlay = document.createElement('a'); overlay.slot = 'full-post-link'; overlay.href = '#native-detail'; overlay.style.cssText = 'position:absolute;inset:0;';
  node.nativeNavigations = 0; overlay.addEventListener('click', event => { event.preventDefault(); node.nativeNavigations++; }); node.prepend(overlay);
  if (titleOnly) node.querySelector('shreddit-post-text-body').remove();
  return node;
}
function comment({ id = '200', text = 'A helpful reply.', child = null } = {}) {
  const node = document.createElement('shreddit-comment'); node.setAttribute('thingid', 't1_' + id); node.setAttribute('permalink', '/r/example/comments/100/comment/' + id);
  node.innerHTML = '<details open><summary>u/commenter · 1h ago</summary><div slot="comment" class="md"><p></p></div><div class="actions">↑ 12 · Reply · Share</div></details>';
  node.querySelector('p').textContent = text; if (child) node.querySelector('details').append(child); return node;
}
function withImages(source) {
  // Existing local assets only; native media nodes must never be cloned or moved.
  source.innerHTML = '<p>Before the photos.</p><figure><a href="/extension/icons/icon-128.png" data-comment-image-lightbox><picture><source srcset="/extension/icons/icon-128.png"><img src="/extension/icons/icon-128.png" srcset="/extension/icons/icon-128.png 1x" loading="lazy" width="240" height="160" alt="Image description must not be translated"></picture></a><figcaption>A useful caption.</figcaption><button type="button">Zoom image</button></figure><p>After the photos.</p>';
  source.style.cssText = 'max-height:100px;overflow:hidden;-webkit-line-clamp:3;';
  return source;
}
const mediaVisible = source => [...source.querySelectorAll('img')].every(img => img.getBoundingClientRect().width > 0 && img.getBoundingClientRect().height > 0 && !img.closest('[hidden]'));
const title = node => node.querySelector('[slot=title]:not([data-opentransai-reddit-entry]):not([data-opentransai-reddit-result])');
const body = node => node.querySelector('[property="schema:articleBody"], [slot=comment]:not([data-opentransai-reddit-entry]):not([data-opentransai-reddit-result]), .usertext-body > .md');
const entry = source => {
  const previous = source?.previousElementSibling;
  return previous?.matches('[data-opentransai-reddit-entry]') ? previous : previous?.matches('[data-opentransai-reddit-result]') ? previous.previousElementSibling : null;
};
const button = source => entry(source)?.shadowRoot.querySelector('button');
const result = source => entry(source)?.nextElementSibling?.matches('[data-opentransai-reddit-result]') ? entry(source).nextElementSibling : null;
async function reset(nodes = [post()], postsWithText = nodes) {
  instance?.dispose(); demo.reset(); status = { enabled: true, configured: true, defaultLanguage: 'zh-CN', configRevision: 'one' };
  posts.replaceChildren(...nodes); ports.length = 0; messages.length = 0;
  instance = OpenTransAIPage.createRedditTranslation();
  if (postsWithText.length) await waitForInlineEntries(postsWithText, '[data-opentransai-reddit-entry]');
  else await delay(100);
  return nodes;
}
const tests = [], test = (name, fn) => tests.push({ name, fn });
test('Shreddit 标题、正文、评论各有一个可见入口，slot 不重复', async () => {
  const [a, c] = await reset([post(), comment()]);
  check(a.querySelectorAll('[data-opentransai-reddit-entry]').length === 2 && button(body(c)), '入口缺少或重复');
  check(button(title(a)).getBoundingClientRect().height > 0 && entry(title(a)).assignedSlot?.name === 'title', '标题入口未分配到可见 slot');
});
test('整卡透明帖子链接不能覆盖翻译按钮、设置入口或译文，原卡片点击仍可用', async () => {
  const [a] = await reset(); body(a).parentElement.style.pointerEvents = 'none';
  const hitAt = node => {
    node.scrollIntoView({ block: 'center' }); const r = node.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
    let root = document, hit;
    for (let i = 0; i < 6; i++) { hit = root.elementFromPoint(x, y); if (!hit?.shadowRoot) break; root = hit.shadowRoot; }
    return hit;
  };
  for (const source of [title(a), body(a)]) {
    check(hitAt(button(source)) === button(source), '按钮中心被整卡透明帖子链接截获');
    hitAt(button(source)).click(); await delay(40); ports.at(-1).done('测试译文'); await delay(40);
    check(source.hidden && hitAt(result(source)) === result(source), '译文仍被透明帖子链接覆盖');
    hitAt(result(source)).click(); check(a.nativeNavigations === 0, '点击译文误打开帖子');
    check(hitAt(button(source)) === button(source), '显示原文按钮被覆盖'); hitAt(button(source)).click();
    check(!source.hidden && a.nativeNavigations === 0, '恢复原文误打开帖子');
  }
  button(body(a)).click(); await delay(40); // Cached results still preserve the clickable layer.
  button(body(a)).click(); notify({ configRevision: 'settings-check' }); await delay(80);
  button(body(a)).click(); await delay(40); ports.at(-1).fail('CONFIG'); await delay(40);
  const settings = [...entry(body(a)).shadowRoot.querySelectorAll('button')].find(node => node.textContent === '打开设置');
  check(!settings.hidden && hitAt(settings) === settings, '设置入口被覆盖'); hitAt(settings).click(); await delay(20);
  check(messages.some(message => message.type === 'OPEN_SETTINGS') && a.nativeNavigations === 0, '设置入口误打开帖子');
  const r = title(a).getBoundingClientRect(), nativeHit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
  check(nativeHit === a.querySelector('[slot="full-post-link"]'), '改动影响了原卡片链接'); nativeHit.click();
  check(a.nativeNavigations === 1, '原卡片链接不能打开帖子');
});
test('按需发送当前文字块，保留段落和链接，等待时显示原文', async () => {
  const [a] = await reset(), source = body(a); source.innerHTML = '<p>Hello <a href="https://example.com/">world</a>!</p><p>Next<br>line 😀</p>'; await delay(70);
  button(source).click(); await delay(40);
  check(ports.length === 1 && !source.hidden && ports[0].request.text === 'Hello world!\n\nNext\nline 😀', '正文边界、段落或重复请求错误');
  check(ports[0].request.scope === 'reddit-post' && ports[0].request.taskId, '缺少任务隔离');
  ports[0].receive({ type: 'PROGRESS', requestId: ports[0].request.requestId, data: { translation: '部分结果' } });
  check(source.hidden && result(source)?.textContent === '部分结果', '首段未渐进显示');
  ports[0].done('<script>literal</script>\n你好'); await delay(50);
  check(source.hidden && result(source)?.textContent === '<script>literal</script>\n你好' && !result(source).querySelector('script'), '纯文本译文未安全显示');
  button(source).click(); check(!source.hidden && source.querySelector('a'), '恢复时破坏原始节点');
  button(source).click(); await delay(40); check(ports.length === 1 && source.hidden, '重复查看未复用缓存');
});
test('图文正文只翻译文字，渐进生成和完成时原图片、picture、链接与原生控件保持可见', async () => {
  const a = post(), source = withImages(body(a)), html = source.innerHTML, style = source.getAttribute('style');
  const image = source.querySelector('img'), picture = source.querySelector('picture'), link = image.closest('a'), attrs = image.outerHTML;
  let zooms = 0; source.querySelector('button').addEventListener('click', () => zooms++);
  await reset([a]); button(source).click(); await delay(40);
  check(ports[0].request.text === 'Before the photos.\n\nA useful caption.\n\nAfter the photos.', '把图片 alt、资源地址或媒体控件发送给模型');
  ports[0].receive({ type: 'PROGRESS', requestId: ports[0].request.requestId, data: { translation: '照片前的文字。' } }); await delay(70);
  check(result(source)?.textContent === '照片前的文字。' && !source.hidden && mediaVisible(source), '生成中图片被隐藏');
  check(!source.innerText.includes('Before') && !source.innerText.includes('After') && !source.innerText.includes('caption'), '译文旁重复显示原文字');
  check(image === source.querySelector('img') && picture === image.closest('picture') && link === image.closest('a') && image.outerHTML === attrs, '图片、资源属性或父节点被重建');
  check(source.getBoundingClientRect().height > 100, '正文预览仍裁剪图片');
  source.querySelector('button').click(); check(zooms === 1, '媒体原生控件失效');
  ports[0].done('照片前的文字。\n\n有用的说明。\n\n照片后的文字。'); await delay(70);
  check(result(source) && mediaVisible(source) && image.isConnected, '完成后图片丢失');
  button(source).click(); check(source.innerHTML === html && source.getAttribute('style') === style, '恢复原文未还原内容与裁剪样式');
  button(source).click(); await delay(40); check(ports.length === 1 && mediaVisible(source), '缓存译文隐藏图片');
});
test('评论内联多图与裸文本保留原图片顺序，取消后原节点、事件和 HTML 完整恢复', async () => {
  const c = comment(), source = body(c);
  source.innerHTML = '<p>First <a href="/extension/icons/icon-128.png" data-comment-image-lightbox><img src="/extension/icons/icon-128.png" width="100" height="80" alt="Comment Image"></a> middle <img src="/extension/icons/icon-48.png" width="48" height="48" alt="😀"> last.</p> Bare text.';
  const html = source.innerHTML, p = source.firstChild, text = p.firstChild, images = [...source.querySelectorAll('img')], link = images[0].parentElement;
  let opens = 0; link.addEventListener('click', e => { e.preventDefault(); opens++; });
  await reset([c]); button(source).click(); await delay(40); const port = ports[0];
  check(!port.request.text.includes('Comment Image') && !port.request.text.includes('😀'), '图片描述参与翻译');
  port.receive({ type: 'PROGRESS', requestId: port.request.requestId, data: { translation: '第一段' } }); await delay(70);
  check(mediaVisible(source) && !source.innerText.includes('middle') && !source.innerText.includes('Bare'), '内联图片不可见或裸文本未隐藏');
  link.click(); check(opens === 1, '图片原链接事件失效');
  button(source).click(); check(port.closed && source.innerHTML === html && source.firstChild === p && p.firstChild === text && images.every((img, i) => source.querySelectorAll('img')[i] === img), '取消重建了原文或图片');
  port.done('迟到的译文'); await delay(80); check(!result(source) && source.innerHTML === html, '取消后迟到结果覆盖图片');
});
test('图片帖子独立媒体区不受标题翻译影响，只有图片的正文和评论不创建翻译任务', async () => {
  const a = post(), c = comment(), source = body(a), reply = body(c);
  source.innerHTML = reply.innerHTML = '<p><img src="/extension/icons/icon-128.png" width="128" height="128" alt="Do not translate this image"></p>';
  const separate = document.createElement('div'); separate.slot = 'post-media-container'; separate.innerHTML = '<img src="/extension/icons/icon-48.png" width="48" height="48">'; a.append(separate);
  const media = separate.firstChild; await reset([a, c], [a]);
  check(!entry(source) && !entry(reply) && button(title(a)), '纯图片内容按 alt 创建翻译入口');
  button(title(a)).click(); await delay(40); ports[0].done('图片帖标题'); await delay(60);
  check(media === separate.firstChild && media.isConnected && mediaVisible(source) && mediaVisible(reply) && separate.getBoundingClientRect().height > 0, '标题翻译影响了独立图片区');
});
test('部分失败保留译文和图片，重试清理旧片段但保留媒体，最终可恢复完整原文', async () => {
  const c = comment(), source = withImages(body(c)), html = source.innerHTML, image = source.querySelector('img'); await reset([c]);
  button(source).click(); await delay(40); const old = ports[0];
  old.receive({ type: 'PROGRESS', requestId: old.request.requestId, data: { translation: '部分' } });
  old.receive({ type: 'PROGRESS', requestId: old.request.requestId, data: { translation: '部分译文' } }); old.fail(); await delay(60);
  check(result(source)?.textContent === '部分译文' && entry(source).shadowRoot.textContent.includes('译文未完成') && mediaVisible(source), '失败丢失片段或图片');
  [...entry(source).shadowRoot.querySelectorAll('button')].find(b => b.textContent === '重试翻译').click(); await delay(40);
  check(!result(source) && source.innerHTML === html && mediaVisible(source), '重试未清理旧片段或损坏原图片');
  old.done('旧任务'); ports[1].done('新的完整译文'); await delay(70);
  check(result(source)?.textContent === '新的完整译文' && source.querySelector('img') === image && mediaVisible(source), '重试混入旧任务或图片被重建');
  button(source).click(); check(source.innerHTML === html, '重试后原文未完整恢复');
});
test('图片新增或删除立即拒绝旧进度，恢复原文后按新结构重新翻译', async () => {
  const [a] = await reset(), source = body(a); button(source).click(); await delay(40); const old = ports[0];
  old.receive({ type: 'PROGRESS', requestId: old.request.requestId, data: { translation: '已有片段' } });
  const img = document.createElement('img'); img.src = '/extension/icons/icon-128.png'; img.width = img.height = 128; source.append(img);
  old.receive({ type: 'PROGRESS', requestId: old.request.requestId, data: { translation: '不应写入' } });
  check(result(source).textContent === '已有片段', '新增图片后仍接受旧进度'); await delay(80);
  check(old.closed && !result(source) && !source.hidden && mediaVisible(source), '新增图片后没有取消并恢复');
  button(source).click(); await delay(40); ports[1].done('含图的新译文'); await delay(60); check(mediaVisible(source), '新增图片重新翻译后被隐藏');
  img.remove(); await delay(80); check(!result(source) && !source.hidden && button(source), '删除图片后残留了旧展示状态');
});
test('图片懒加载属性变化不取消翻译，清理时保留站点更新的图片和无关样式', async () => {
  const a = post(), source = withImages(body(a)), image = source.querySelector('img'); await reset([a]); button(source).click(); await delay(40);
  ports[0].receive({ type: 'PROGRESS', requestId: ports[0].request.requestId, data: { translation: '正在翻译' } });
  image.src = '/extension/icons/icon-48.png'; image.srcset = '/extension/icons/icon-48.png 1x'; source.style.color = 'red'; await delay(80);
  check(!ports[0].closed && mediaVisible(source), '懒加载更新误取消了任务'); ports[0].done('翻译完成'); await delay(60); button(source).click();
  check(source.style.color === 'red' && source.style.maxHeight === '100px' && source.style.overflow === 'hidden' && image.getAttribute('srcset').includes('icon-48'), '恢复覆盖了站点的新样式或图片资源');
});
test('配置变化、总开关关闭和卸载均还原图文节点与预览裁剪', async () => {
  for (const cleanup of [() => notify({ configRevision: 'media-two' }), () => notify({ enabled: false }), () => instance.dispose()]) {
    const a = post(), source = withImages(body(a)), html = source.innerHTML, style = source.getAttribute('style'), wrapper = source.parentElement;
    wrapper.style.cssText = 'max-height:110px;overflow:hidden;'; const wrapperStyle = wrapper.getAttribute('style'); await reset([a]);
    button(source).click(); await delay(40); ports[0].done('图文译文'); await delay(60);
    check(wrapper.style.maxHeight === 'none' && mediaVisible(source), '外层预览仍裁剪图片'); cleanup(); await delay(80);
    check(!result(source) && source.innerHTML === html && source.getAttribute('style') === style && wrapper.getAttribute('style') === wrapperStyle, '清理未恢复图文或原预览样式');
  }
});
test('旧版 Reddit 图文混排保留图片原链接与文本节点', async () => {
  const a = document.createElement('div'); a.className = 'thing link'; a.dataset.fullname = 't3_old_image';
  a.innerHTML = '<div class="entry"><a class="title" href="https://old.reddit.com/r/example/comments/old/">Old image post</a><div class="usertext-body"><div class="md"></div></div></div>';
  const source = withImages(body(a)), html = source.innerHTML, image = source.querySelector('img'); await reset([a]); button(source).click(); await delay(40); ports[0].done('旧版图文译文'); await delay(60);
  check(mediaVisible(source) && image === source.querySelector('img'), '旧版正文翻译隐藏或重建图片'); button(source).click(); check(source.innerHTML === html, '旧版图文恢复不完整');
});
test('标题译文保留 slot、字号，点击入口不会打开帖子链接', async () => {
  const [a] = await reset([post({ titleOnly: true })]), source = title(a); let navigations = 0;
  a.addEventListener('click', () => navigations++); button(source).click(); await delay(40); ports[0].done('给社区的一个问题'); await delay(50);
  check(source.hidden && result(source).assignedSlot?.name === 'title' && result(source).getBoundingClientRect().height > 0, '标题译文不可见');
  check(getComputedStyle(result(source)).fontSize === getComputedStyle(source).fontSize && navigations === 0, '标题字号错误或误打开帖子');
});
test('正文预览裁剪和 pointer-events:none 不会隐藏或禁用翻译入口', async () => {
  const a = post({ body: Array.from({ length: 30 }, () => 'Long feed preview text.').join('\n') });
  const source = body(a), wrapper = source.parentElement;
  wrapper.style.cssText = 'max-height:120px;overflow:hidden;pointer-events:none;'; await reset([a]);
  const rect = button(source).getBoundingClientRect(), clip = wrapper.getBoundingClientRect();
  check(rect.height > 0 && rect.top >= clip.top && rect.bottom <= clip.bottom, '正文入口被预览裁剪');
  check(getComputedStyle(button(source)).pointerEvents === 'auto', '入口继承了原站的点击禁用');
  button(source).click(); await delay(40); check(ports.length === 1, '预览正文未发起翻译');
});
test('父评论、子评论、标题与正文同时翻译不串内容', async () => {
  const child = comment({ id: '201', text: 'Child reply' }), parent = comment({ child, text: 'Parent reply' }), a = post(); await reset([a, parent]);
  for (const source of [title(a), body(a), body(parent), body(child)]) button(source).click(); await delay(50);
  check(ports.length === 4 && ports[2].request.text === 'Parent reply' && ports[3].request.text === 'Child reply', '混入了作者、投票或子评论');
  ports.forEach((port, i) => port.done('译文' + i)); await delay(50);
  check(result(body(parent)).textContent === '译文2' && result(body(child)).textContent === '译文3', '评论串结果');
});
test('网络错误可重试，配置错误在文字块内引导设置', async () => {
  const [a] = await reset(), source = body(a); button(source).click(); await delay(40); ports[0].fail(); await delay(40);
  check(!source.hidden && button(source).textContent === '重试翻译', '失败隐藏原文或不能重试');
  button(source).click(); await delay(40); ports[1].fail('CONFIG'); await delay(40);
  const settings = [...entry(source).shadowRoot.querySelectorAll('button')].find(node => node.textContent === '打开设置');
  check(!settings.hidden, '配置错误没有设置引导'); settings.click(); await delay(20); check(messages.some(m => m.type === 'OPEN_SETTINGS'), '未请求打开设置');
});
test('空结果、超长文本和未配置状态均保留原文', async () => {
  const [a] = await reset(), source = body(a); button(source).click(); await delay(40); ports[0].done(''); await delay(40); check(!source.hidden && !result(source), '空译文覆盖原文');
  source.textContent = 'a'.repeat(12001); await delay(70); button(source).click(); await delay(40); check(ports.length === 1 && !source.hidden, '超长内容仍发请求');
  await reset([a]); notify({ configured: false }); await delay(50); button(title(a)).click(); await delay(40); check(ports.length === 0 && !title(a).hidden, '未配置仍发请求');
});
test('动态追加帖子与评论、重建正文后仍只挂载一次', async () => {
  await reset([]); const a = post(), c = comment(); posts.append(a, c);
  await waitForInlineEntries([a, c], '[data-opentransai-reddit-entry]');
  const replacement = body(a).cloneNode(true); body(a).replaceWith(replacement); await delay(80);
  check(button(title(a)) && button(replacement) && button(body(c)) && a.querySelectorAll('[data-opentransai-reddit-entry]').length === 2, '动态加载入口错误');
  entry(replacement).remove(); await delay(80); check(button(replacement), 'Reddit 移除入口后没有恢复');
});
test('正文展开、身份复用和节点移除会取消旧请求并拒绝迟到结果', async () => {
  const [a] = await reset(), source = body(a); button(source).click(); await delay(40); const old = ports[0];
  source.textContent = 'Expanded body'; await delay(80); old.done('旧正文'); await delay(20);
  check(old.closed && !result(source) && !source.hidden, '展开后旧结果覆盖正文');
  button(source).click(); await delay(40); const reused = ports[1]; a.id = 't3_new'; await delay(80); reused.done('旧帖子'); await delay(20);
  check(reused.closed && !result(source) && button(source), '身份复用未丢弃旧任务');
  button(source).click(); await delay(40); const removed = ports[2]; a.remove(); await delay(80); check(removed.closed, '节点移除未取消请求');
});
test('配置、语言和总开关变化会清理缓存、恢复原文并重新挂载', async () => {
  const [a] = await reset(), source = body(a); button(source).click(); await delay(40); ports[0].done(); await delay(40);
  notify({ enabled: false }); await delay(80); check(!source.hidden && !entry(source) && !result(source), '禁用未恢复原文');
  notify({ enabled: true }); await delay(80); button(source).click(); await delay(40); const old = ports[1];
  notify({ defaultLanguage: 'ja', configRevision: 'two' }); await delay(80); old.done('旧配置'); await delay(20);
  check(old.closed && !result(source), '旧配置结果仍显示'); button(source).click(); await delay(40);
  check(ports[2].request.configRevision === 'two', '新请求配置未更新');
});
test('SPA 导航与浏览器后退缓存清理旧任务并恢复入口', async () => {
  const [a] = await reset(), source = body(a); button(source).click(); await delay(40); const old = ports[0];
  history.pushState({}, '', '?route=detail'); dispatchEvent(new PopStateEvent('popstate')); await delay(80); old.done('旧页面'); await delay(20);
  check(old.closed && !result(source) && button(source), '导航未清理'); history.replaceState({}, '', location.pathname);
  button(source).click(); await delay(40); const beforeCache = ports[1];
  dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })); check(beforeCache.closed && !entry(source), '进入缓存未清理');
  dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })); await delay(100); check(button(source), '后退恢复没有入口');
  beforeCache.done('缓存前结果'); check(!result(source), '恢复后接受了旧结果'); instance = OpenTransAIPage.createRedditTranslation();
});
test('旧版 Reddit 的标题、正文和嵌套评论保留各自边界', async () => {
  const a = document.createElement('div'); a.className = 'thing link'; a.dataset.fullname = 't3_old';
  a.innerHTML = '<div class="entry"><a class="title" href="https://old.reddit.com/r/example/comments/old/">Old title</a><div class="usertext-body"><div class="md"><p>Old body</p></div></div><div class="actions">128 points · share</div></div><div class="thing comment" data-fullname="t1_old"><div class="entry"><div class="usertext-body"><div class="md"><p>Old reply</p></div></div></div></div>';
  await reset([a]); const sources = a.querySelectorAll('a.title,.md'); check(a.querySelectorAll('[data-opentransai-reddit-entry]').length === 3, '旧版入口缺少或重复');
  sources.forEach(source => button(source).click()); await delay(50); check(ports.map(p => p.request.text).join('|') === 'Old title|Old body|Old reply', '旧版内容混入操作区或评论');
});
test('断流可重试，错误 requestId 不会替换正文', async () => {
  const [a] = await reset(), source = body(a); button(source).click(); await delay(40);
  ports[0].receive({ type: 'DONE', requestId: 'other', data: { translation: '错误任务' } }); check(!result(source), '接受错误任务');
  ports[0].disconnected(); await delay(40); check(button(source).textContent === '重试翻译' && !source.hidden, '断流后不能重试');
});
registerInlineProgressTests({ test, reset, makePost: post, sourceOf: body, entryOf: entry, buttonOf: button, resultOf: result, ports, messages, notify, delay, check, posts });
test('卸载和扩展失效恢复原文并清理全部入口', async () => {
  const [a] = await reset(), source = body(a); button(source).click(); await delay(40); ports[0].done(); await delay(40); instance.dispose();
  check(!source.hidden && !posts.querySelector('[data-opentransai-reddit-entry], [data-opentransai-reddit-result]'), '卸载残留');
  await reset([a]); delete api.runtime.id; button(source).click(); await delay(60);
  check(!entry(source) && ports.length === 0, '扩展失效仍发请求'); api.runtime.id = 'reddit-fixture';
});
document.querySelector('#run').addEventListener('click', async () => {
  if (!OpenTransAIPage.alive()) { location.reload(); return; }
  output.textContent = ''; output.dataset.complete = 'false'; let passed = 0;
  for (const item of tests) { try { await item.fn(); passed++; output.textContent += `PASS ${item.name}\n`; } catch (error) { output.textContent += `FAIL ${item.name}: ${error.message}\n`; } }
  output.textContent += `${passed}/${tests.length} passed; uncaught errors: ${errors.length}`; output.dataset.complete = 'true';
});
document.querySelector('#preview').addEventListener('click', async () => {
  if (!OpenTransAIPage.alive()) { location.reload(); return; }
  const [a] = await reset([post({ text: 'What small habit has made your day better?', body: 'I started taking a short walk before work.\nSometimes a little change makes a big difference.' }), comment({ text: 'Reading a few pages each evening helps me unwind.' })]);
  button(body(a)).click(); await delay(40); demo.start(ports.at(-1), '我开始在上班前散一小会儿步。', '我开始在上班前散一小会儿步。\n\n有时，一个小小的改变就能带来很大的不同。');
  output.textContent = '渐进交互示例 · 模拟译文';
});
document.querySelector('#preview-images').addEventListener('click', async () => {
  if (!OpenTransAIPage.alive()) { location.reload(); return; }
  const a = post({ text: 'A project update with an original image.' }); withImages(body(a)); await reset([a]);
  button(body(a)).click(); await delay(40);
  demo.start(ports.at(-1), '照片前的文字。', '照片前的文字。\n\n有用的图片说明。\n\n照片后的文字。');
  output.textContent = '本地图文示例 · 模拟译文，图片保留原节点';
});
document.querySelector('#theme').addEventListener('click', () => { document.documentElement.style.colorScheme = getComputedStyle(document.documentElement).colorScheme === 'dark' ? 'light' : 'dark'; });
await reset();

document.querySelector('#run').dataset.ready = 'true';
