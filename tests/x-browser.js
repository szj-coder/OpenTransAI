const posts = document.querySelector('#posts'), output = document.querySelector('#results');
const messages = [], ports = [], errors = [], listeners = new Set();
let status = { enabled: true, configured: true, defaultLanguage: 'zh-CN', configRevision: 'one' }, instance;
addEventListener('error', event => errors.push(event.message));
addEventListener('unhandledrejection', event => errors.push(String(event.reason)));
const api = { runtime: { id: 'x-fixture', getURL: p => '/extension/' + p,
  onMessage: { addListener: fn => listeners.add(fn), removeListener: fn => listeners.delete(fn) },
  async sendMessage(message) { messages.push(message); return { ok: true, data: message.type === 'STATUS' ? { ...status } : {} }; },
  connect() {
    const port = { onMessage: { addListener: fn => { port.receive = fn; } }, onDisconnect: { addListener: fn => { port.disconnected = fn; } },
      postMessage(message) { if (message.type !== 'PING') port.request = message; }, disconnect() { port.closed = true; },
      done(translation = '你好，世界！') { port.receive({ type: 'DONE', requestId: port.request.requestId, data: { translation, sourceLanguage: 'en', targetLanguage: 'zh-CN' } }); },
      fail(code = 'SERVICE') { port.receive({ type: 'ERROR', requestId: port.request.requestId, code }); },
    }; ports.push(port); return port;
  },
} };
Object.defineProperty(window, 'chrome', { value: api, configurable: true });
await import('/extension/lib/errors-shared.js'); await import('/extension/lib/text-limits.js'); await import('/extension/lib/page-shared.js'); await import('/extension/lib/inline-progress.js'); await import('/extension/lib/inline-scan.js');
const { registerInlineProgressTests, createInlineProgressDemo, waitForInlineEntries } = await import('/tests/inline-progress-browser.js');
const demo = createInlineProgressDemo();
// Missing feature must fail the visible entry assertion before implementation.
const resource = await fetch('/extension/lib/x-translation.js');
if (resource.ok) await import('/extension/lib/x-translation.js');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const waitForOriginal = async node => {
  const deadline = Date.now() + 6000;
  while (!ports.length && button(node)?.textContent !== '重试翻译' && Date.now() < deadline) await delay(50);
};
const check = (ok, message) => { if (!ok) throw Error(message); };
const notify = data => { status = { ...status, ...data }; listeners.forEach(fn => fn({ type: 'STATUS_CHANGED', data: { ...status } })); };
function post({ id = '100', native = true, nativeBox = false, translated = false, text = 'Hello, world!\nStay curious.', quote = false } = {}) {
  const node = document.createElement(quote ? 'div' : 'article'); node.dataset.testid = quote ? 'quoteTweet' : 'tweet';
  if (nativeBox) node.classList.add('native-geometry');
  node.innerHTML = `<div class="author"><a href="https://x.com/example/status/${id}">Example · <time>18 小时</time></a></div>${native ? '<div class="controls"><button data-testid="translateTweet"></button><button aria-label="翻译设置">⚙</button></div>' : ''}<div data-testid="tweetText" lang="en"></div>`;
  const body = node.querySelector('[data-testid=tweetText]'), control = node.querySelector('[data-testid=translateTweet]'); body.textContent = translated ? 'X 已翻译的文字' : text;
  let isTranslated = translated;
  if (control) {
    const renderControl = () => {
      const text = isTranslated ? '显示原文' : '显示翻译';
      if (nativeBox) control.innerHTML = `<span class="native-label"><span>${text}</span></span>`;
      else control.textContent = text;
    };
    renderControl();
    control.addEventListener('click', () => { isTranslated = !isTranslated; renderControl(); body.textContent = isTranslated ? 'X 已翻译的文字' : text; body.lang = isTranslated ? 'zh' : 'en'; });
  }
  return node;
}
const entry = node => node.querySelector('[data-opentransai-x-entry]');
const button = node => entry(node)?.shadowRoot.querySelector('button');
const result = node => node.querySelector('[data-opentransai-x-result]');
const body = node => node.querySelector('[data-testid=tweetText]');
const currentBody = node => node.querySelector('div[dir="auto"].letterforms-chirp');
function currentPost({ id, text, detail = false, quote = false }) {
  const node = document.createElement(quote ? 'div' : 'article');
  if (!detail) {
    node.dataset.tfTweetId = id;
    if (quote) node.dataset.tfQuoteCard = '1';
    else node.dataset.tfTweetRoot = '';
  }
  if (quote) {
    node.dataset.slot = 'embedded-tweet-frame';
    node.dataset.href = `/example/status/${id}`;
    node.setAttribute('role', 'link');
  }
  const size = detail && !quote ? 'text-lead' : 'text-body';
  const content = quote ? node.appendChild(document.createElement('article')) : node;
  content.innerHTML = `<a href="/example/status/${id}">Example</a><div dir="auto" lang="en" class="${size} whitespace-pre-wrap letterforms-chirp wrap-anywhere"></div>`;
  currentBody(node).textContent = text;
  return node;
}
function attributedQuote() {
  const quote = post({ quote: true, native: false, id: '901', text: 'Quoted text with its own translation row.' });
  quote.removeAttribute('data-testid'); quote.setAttribute('role', 'link');
  quote.style.cssText = 'border:1px solid #cfd9de;border-radius:12px;padding:12px;margin-top:12px;';
  const content = document.createElement('div'), source = body(quote), row = document.createElement('div');
  row.className = 'attribution'; row.dir = 'ltr'; row.style.cssText = 'font:13px/16px system-ui;color:rgb(83,100,113);';
  row.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" style="width:14px;height:14px;margin-right:4px"><path d="M4 4h10M9 2v2M6 7c1 4 4 7 8 9M12 4c0 5-3 9-8 12M13 21l4-11 4 11M15 17h4" fill="none" stroke="currentColor"/></svg><span>翻译自 英语</span>';
  source.replaceWith(content); content.append(row, source); return quote;
}
async function reset(nodes = [post()]) {
  instance?.dispose(); demo.reset(); status = { enabled: true, configured: true, defaultLanguage: 'zh-CN', configRevision: 'one' };
  posts.replaceChildren(...nodes); ports.length = 0; messages.length = 0;
  instance = OpenTransAIPage.createXTranslation?.();
  if (nodes.length) await waitForInlineEntries(nodes, '[data-opentransai-x-entry]');
  else await delay(100);
  return nodes;
}
const tests = [];
const test = (name, fn) => tests.push({ name, fn });
test('所有文字帖子都有入口，原生翻译和设置齿轮后同排追加，无控件时在正文上方', async () => {
  const [a, b] = await reset([post(), post({ id: '101', native: false })]);
  check(button(a) && button(b), '文字帖子缺少 OpenTransAI 入口');
  const native = a.querySelector('[data-testid=translateTweet]'), gear = a.querySelector('[aria-label="翻译设置"]');
  check(native.nextElementSibling === gear && gear.nextElementSibling === entry(a), '入口没有放在原生翻译和设置齿轮之后');
  check(entry(b).nextElementSibling === body(b), '无原生控件入口未在正文上方');
});
test('新版时间线、详情和嵌入引用帖分别识别正文，跳过资料卡与展开控件', async () => {
  const feed = currentPost({ id: '110', text: 'Timeline post' });
  const detail = currentPost({ id: '111', text: 'Detail post', detail: true });
  const quote = currentPost({ id: '112', text: 'Quoted post', detail: true, quote: true });
  const preview = document.createElement('div');
  preview.setAttribute('role', 'link');
  preview.innerHTML = '<div dir="auto" class="text-body whitespace-pre-wrap wrap-anywhere">Profile preview</div>';
  feed.append(preview);
  currentBody(detail).insertAdjacentHTML('beforeend', '<button type="button" dir="auto" lang="">显示更多</button>');
  detail.append(quote);
  await reset([feed, detail]);
  check(entry(feed)?.nextElementSibling === currentBody(feed) && !entry(preview), '新版时间线缺少入口或误匹配资料卡');
  check(entry(detail)?.nextElementSibling === currentBody(detail) && entry(quote)?.nextElementSibling === currentBody(quote), '新版详情或引用帖缺少独立入口');
  check(posts.querySelectorAll('[data-opentransai-x-entry]').length === 3, '新版帖子重复注入入口');
  button(detail).click(); button(quote).click(); await delay(50);
  check(ports.length === 2 && ports[0].request.text === 'Detail post' && ports[1].request.text === 'Quoted post', '新版请求混入展开控件或引用内容');
  ports[1].done('引用帖译文'); await delay(20);
  check(currentBody(quote).hidden && !currentBody(detail).hidden && result(quote)?.textContent === '引用帖译文', '新版引用译文影响外层帖子');
});
test('新版自动译文可恢复原文，按钮在原生翻译和设置之后保持居中', async () => {
  const node = currentPost({ id: '113', text: 'X 自动译文' });
  const translated = currentBody(node);
  translated.removeAttribute('lang');
  const row = document.createElement('div');
  row.innerHTML = '<div style="display:flex;align-items:center"><span>翻译自 英语</span><button type="button">显示原文</button></div><button type="button" aria-label="关于自动翻译" aria-haspopup="dialog">?</button>';
  const native = row.querySelector('button');
  const settings = row.lastElementChild;
  translated.before(row);
  native.addEventListener('click', () => {
    native.textContent = '显示翻译';
    const original = translated.cloneNode(false);
    original.lang = 'en'; original.textContent = 'Actual original';
    translated.replaceWith(original);
  });
  await reset([node]);
  check(settings.nextElementSibling === entry(node), 'AI 翻译按钮打断新版原生翻译行');
  const center = element => { const { top, height } = element.getBoundingClientRect(); return top + height / 2; };
  check(Math.abs(center(native) - center(button(node))) < 1, '新版翻译按钮未垂直居中');
  button(node).click(); await waitForOriginal(node);
  check(ports.length === 1 && ports[0].request.text === 'Actual original', '新版自动译文没有切回原文');
  ports[0].done('真实原文的译文'); await delay(20);
  check(currentBody(node).hidden && result(node)?.textContent === '真实原文的译文' && settings.nextElementSibling === entry(node), '新版自动翻译结果未正确显示');
  button(node).click();
  check(!currentBody(node).hidden && !result(node) && node.querySelectorAll('[data-opentransai-x-entry]').length === 1, '恢复新版原文后入口丢失或重复');
});
test('新版虚拟列表仅更新帖子 ID 或引用路径时丢弃旧翻译', async () => {
  for (const [node, attribute, value] of [
    [currentPost({ id: '114', text: 'Reused feed' }), 'data-tf-tweet-id', '214'],
    [currentPost({ id: '115', text: 'Reused quote', detail: true, quote: true }), 'data-href', '/example/status/215'],
  ]) {
    await reset([node]); button(node).click(); await delay(50);
    const stale = ports[0];
    node.setAttribute(attribute, value); await delay(100);
    stale.done('过期译文');
    check(stale.closed && button(node) && !result(node), `新版 ${attribute} 变更后旧任务未清理`);
    button(node).click(); await delay(50);
    check(ports.length === 2 && ports[1].request.text === currentBody(node).textContent, `新版 ${attribute} 变更后无法翻译`);
  }
});
test('点击等待保留原文，首段切换，完成后恢复完整原节点和缓存', async () => {
  const [a] = await reset(); const original = body(a); original.innerHTML = 'Hello <a href="https://example.com/">world</a>!<br><img alt="😀">'; await delay(80);
  let navigated = 0; a.addEventListener('click', () => navigated++);
  button(a).click(); await delay(60);
  check(ports.length === 1 && !original.hidden, '重复请求或等待隐藏了原文');
  check(ports[0].request.text === 'Hello world!\n😀', '原文链接/换行/表情提取错误');
  check(ports[0].request.scope === 'x-post' && ports[0].request.taskId, '缺少任务作用域');
  ports[0].receive({ type: 'PROGRESS', requestId: ports[0].request.requestId, data: { translation: '不完整' } }); await delay(20);
  check(original.hidden && result(a)?.textContent === '不完整', '首段未渐进显示');
  ports[0].done('<script>literal</script>\n你好'); await delay(50);
  check(original.hidden && result(a)?.textContent.includes('<script>literal</script>') && !result(a).querySelector('script'), '译文切换或纯文本渲染失败');
  button(a).click(); await delay(20); check(body(a) === original && !original.hidden && original.querySelector('a'), '原始节点或链接丢失');
  button(a).click(); await delay(40); check(ports.length === 1 && original.hidden && navigated === 0, '缓存复用或阻止误导航失败');
});
test('外层与引用帖独立，发送内容不含作者、时间或引用正文', async () => {
  const a = post({ text: 'Outer text' }), q = post({ quote: true, id: '102', text: 'Quoted text' }); a.append(q); await reset([a]);
  check(a.querySelectorAll('[data-opentransai-x-entry]').length === 2, '引用帖入口错误');
  button(a).click(); button(q).click(); await delay(40);
  check(ports.length === 2 && ports[0].request.text === 'Outer text' && ports[1].request.text === 'Quoted text', '正文跨帖串联');
  ports[1].receive({ type: 'PROGRESS', requestId: ports[1].request.requestId, data: { translation: '引用片段' } });
  check(body(q).hidden && !body(a).hidden && result(q)?.textContent === '引用片段', '引用帖渐进结果影响外层');
  ports[1].done('引用译文'); ports[0].done('外层译文'); await delay(40);
  check(body(a).hidden && body(q).hidden && result(q).textContent === '引用译文', '并行译文串帖');
});
test('X 自动翻译先切回原文，原生按钮随后仍能操作', async () => {
  const [a] = await reset([post({ translated: true, text: 'Actual original' })]);
  button(a).click(); await waitForOriginal(a);
  check(ports.length === 1 && ports[0].request.text === 'Actual original', `未取得 X 原文：${entry(a)?.shadowRoot.textContent}`);
  ports[0].done(); await delay(40); a.querySelector('[data-testid=translateTweet]').click(); await delay(100);
  check(!body(a).hidden && body(a).textContent === 'X 已翻译的文字', '原生翻译没有恢复控制');
});
test('网络错误保留原文并可重试，配置错误提供设置入口', async () => {
  const [a] = await reset(); button(a).click(); await delay(40); ports[0].fail(); await delay(40);
  check(!body(a).hidden && entry(a).shadowRoot.textContent.includes('服务暂时不可用'), '错误没有内联显示');
  button(a).click(); await delay(40); check(ports.length === 2, '重试未创建请求'); ports[1].fail('CONFIG'); await delay(40);
  const settings = [...entry(a).shadowRoot.querySelectorAll('button')].find(node => node.textContent === '打开设置'); check(settings, '缺少设置入口'); settings.click(); await delay(20);
  check(messages.some(m => m.type === 'OPEN_SETTINGS'), '设置消息未发送');
});
test('正文更新和虚拟列表复用丢弃迟到结果，新内容重新翻译', async () => {
  const [a] = await reset(); button(a).click(); await delay(40); const old = ports[0];
  body(a).textContent = 'Expanded new text'; a.querySelector('a').href = 'https://x.com/example/status/999'; await delay(100);
  old.done('过期译文'); await delay(40); check(!body(a).hidden && !result(a), '过期译文污染新帖');
  button(a).click(); await delay(40); check(ports[1].request.text === 'Expanded new text', '未重新读取正文');
});
test('动态追加幂等，删除帖子取消任务，迟到结果不再挂载', async () => {
  await reset([]); const a = post(); posts.append(a); await waitForInlineEntries([a], '[data-opentransai-x-entry]');
  a.append(document.createElement('span')); await delay(100);
  check(a.querySelectorAll('[data-opentransai-x-entry]').length === 1, '重复注入'); button(a).click(); await delay(40); a.remove(); await delay(100);
  check(ports[0].closed && messages.some(m => m.type === 'CANCEL' && m.scope === 'x-post'), '移除帖子未清理任务'); ports[0].done(); await delay(40); check(!posts.querySelector('[data-opentransai-x-result]'), '迟到结果重新挂载');
});
test('设置变化失效缓存，总开关关闭恢复正文，再启用重新挂载', async () => {
  const [a] = await reset(); button(a).click(); await delay(40); ports[0].done(); await delay(40);
  notify({ configRevision: 'two' }); await delay(80); check(!body(a).hidden, '配置变更仍显示旧译文');
  button(a).click(); await delay(40); check(ports.length === 2 && ports[1].request.configRevision === 'two', '缓存未失效'); ports[1].done(); await delay(30);
  notify({ enabled: false }); await delay(70); check(!body(a).hidden && !entry(a), '关闭未移除入口或恢复正文');
  notify({ enabled: true }); await delay(70); check(button(a), '重新开启没有入口');
});
test('超长正文不发送，未配置在帖子内引导设置', async () => {
  const [a] = await reset([post({ text: 'a'.repeat(12001) })]); button(a).click(); await delay(40); check(ports.length === 0 && !body(a).hidden, '超长正文仍发送');
  await reset(); status.configured = false; button(posts.firstElementChild).click(); await delay(40);
  check(ports.length === 0 && entry(posts.firstElementChild).shadowRoot.textContent.includes('打开设置'), '未配置处理错误');
});
test('原生切回原文时重建正文节点不会重复注入或遗留任务', async () => {
  const a = post({ native: false });
  const row = document.createElement('div'); row.className = 'controls';
  const native = document.createElement('button'); native.textContent = '显示原文'; row.append(native); body(a).before(row);
  body(a).textContent = 'Translated by X';
  native.addEventListener('click', () => {
    native.textContent = '显示翻译'; const replacement = document.createElement('div'); replacement.dataset.testid = 'tweetText'; replacement.lang = 'ja'; replacement.textContent = '本当の原文'; body(a).replaceWith(replacement);
  });
  await reset([a]); button(a).click(); await waitForOriginal(a);
  check(ports.length === 1 && ports[0].request.text === '本当の原文', '重建正文后未取得原文');
  check(a.querySelectorAll('[data-opentransai-x-entry]').length === 1, '切回原文时出现重复入口');
  ports[0].done(); await delay(40); instance.dispose();
  check(!a.querySelector('[data-opentransai-x-entry]') && !body(a).hidden, '重建正文后卸载有残留');
});
test('原生按钮打断等待后迟到结果不覆盖 X 的译文', async () => {
  const [a] = await reset(); button(a).click(); await delay(40); const port = ports[0];
  port.receive({ type: 'PROGRESS', requestId: port.request.requestId, data: { translation: '已生成片段' } });
  port.receive({ type: 'PROGRESS', requestId: port.request.requestId, data: { translation: '排队片段' } });
  a.querySelector('[data-testid=translateTweet]').click(); await delay(90); port.done('过期结果'); await delay(30);
  check(port.closed && !body(a).hidden && body(a).textContent === 'X 已翻译的文字' && !result(a), '原生操作后仍显示插件过期结果');
});
test('配置变更打断等待且不接受旧版本的流式结果', async () => {
  const [a] = await reset(); button(a).click(); await delay(40); const port = ports[0];
  notify({ configRevision: 'new-config' }); await delay(70); port.done('旧模型结果'); await delay(20);
  check(port.closed && !body(a).hidden && !result(a), '旧配置结果写入正文');
  button(a).click(); await delay(40); check(ports.at(-1).request.configRevision === 'new-config', '新任务未使用新配置');
});
test('站内导航清理等待任务，返回后仍只挂载一个入口', async () => {
  const [a] = await reset(); button(a).click(); await delay(40); const port = ports[0];
  history.pushState({}, '', '?route=detail'); dispatchEvent(new PopStateEvent('popstate')); await delay(90); port.done('前一页结果'); await delay(20);
  check(port.closed && !body(a).hidden && !result(a) && a.querySelectorAll('[data-opentransai-x-entry]').length === 1, '导航没有清理任务');
  history.replaceState({}, '', location.pathname);
});
test('仅更换帖子链接的虚拟列表复用仍有入口并取消旧任务', async () => {
  const [a] = await reset(); button(a).click(); await delay(150); const old = ports[0];
  a.querySelector('a').href = 'https://x.com/example/status/567'; await delay(100);
  check(old.closed && button(a), '仅更换身份后入口消失'); old.done('旧帖结果'); await delay(20); check(!result(a), '旧身份结果写入新帖');
  button(a).click(); await delay(40); check(ports.length === 2, '新帖子未能请求翻译');
});
test('后退恢复浏览器缓存页面时重新挂载入口且不恢复旧请求', async () => {
  const [a] = await reset(); button(a).click(); await delay(40); const old = ports[0];
  dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
  check(old.closed && !entry(a), '进入缓存未清理');
  dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })); await delay(100);
  check(button(a) && a.querySelectorAll('[data-opentransai-x-entry]').length === 1, '缓存恢复缺少入口');
  old.done('旧页面结果'); await delay(20); check(!result(a), '恢复页面接受了旧请求');
  instance = OpenTransAIPage.createXTranslation();
});
test('繁体显示原文先恢复源文，未知原生状态不会误翻译', async () => {
  const a = post({ native: false }); const native = document.createElement('button'); native.dataset.testid = 'translateTweet'; native.textContent = '顯示原文'; body(a).before(native); body(a).textContent = 'X 翻译结果';
  native.addEventListener('click', () => { native.textContent = '顯示翻譯'; body(a).textContent = 'Genuine original'; });
  await reset([a]); button(a).click(); await waitForOriginal(a);
  check(ports.length === 1 && ports[0].request.text === 'Genuine original', '繁体原生状态把译文当原文');
  const b = post(); b.querySelector('[data-testid=translateTweet]').textContent = 'Unknown native state'; await reset([b]); button(b).click(); await delay(70);
  check(ports.length === 0 && !body(b).hidden && entry(b).shadowRoot.textContent.includes('原文'), '未知原生状态仍发送了正文');
});
test('真实 X 的 aria-label 控件与内部文字样式、role link 引用帖适配', async () => {
  const a = post(), control = a.querySelector('[data-testid=translateTweet]');
  control.removeAttribute('data-testid'); control.setAttribute('aria-label', '显示翻译'); control.style.color = 'rgb(83,100,113)';
  control.innerHTML = '<span style="color:rgb(29,155,240);font:13px/16px system-ui">显示翻译</span>';
  const quote = post({ quote: true, id: '700', text: 'Real quote shape' }); quote.removeAttribute('data-testid'); quote.setAttribute('role', 'link'); a.append(quote);
  await reset([a]);
  check(getComputedStyle(button(a)).color === 'rgb(29, 155, 240)' && getComputedStyle(button(a)).lineHeight === '16px', '没有继承实际可见按钮文字的样式');
  button(quote).click(); await delay(60); check(ports.length === 1 && ports[0].request.text === 'Real quote shape', '真实引用帖边界未识别');
});
test('引用帖只有翻译来源提示时入口同行，切换译文和缓存后保持位置且不影响外层', async () => {
  const outer = post(), quote = attributedQuote(), row = quote.querySelector('.attribution'); outer.append(quote);
  quote.style.width = '240px'; await reset([outer]);
  const aligned = () => {
    check(entry(quote).parentElement === row && row.lastElementChild === entry(quote), '引用帖入口没有放进原生翻译提示行');
    const label = row.querySelector('span').getBoundingClientRect(), own = button(quote).getBoundingClientRect();
    check(own.left >= label.right && Math.abs((own.top + own.bottom) - (label.top + label.bottom)) < 1 && own.height === 22, '引用帖入口换行或未与来源文字垂直居中');
    check(getComputedStyle(button(quote)).color === 'rgb(29, 155, 240)', '入口沿用了提示文字的灰色');
    check(outer.querySelector('[aria-label="翻译设置"]').nextElementSibling === entry(outer), '引用帖入口改变了外层按钮顺序');
  };
  aligned(); let opened = 0; quote.addEventListener('click', () => opened++);
  button(quote).click(); await delay(60); aligned(); ports[0].done('引用帖译文'); await delay(60); aligned();
  check(result(quote)?.textContent === '引用帖译文' && !body(outer).hidden && opened === 0, '引用帖译文串帖或按钮误打开详情');
  button(quote).click(); await delay(60); aligned(); button(quote).click(); await delay(60); aligned();
  check(ports.length === 1 && result(quote), '引用帖缓存切换失败');
  instance.dispose(); check(!quote.querySelector('[data-opentransai-x-entry]') && !row.style.display && !body(quote).hidden, '卸载后残留翻译行布局或隐藏的正文');
});
test('引用帖翻译来源行动态出现或重建会跟随，正文中的相同文案不作为翻译行', async () => {
  const quote = attributedQuote(), row = quote.querySelector('.attribution'); row.remove();
  body(quote).textContent = '翻译自 英语：这是帖子正文'; await reset([quote]);
  check(entry(quote).nextElementSibling === body(quote), '正文文字被误认为翻译来源提示');
  body(quote).before(row); await delay(100); check(row.lastElementChild === entry(quote), '新增来源提示后没有迁移入口');
  const replacement = row.cloneNode(true); replacement.querySelector('[data-opentransai-x-entry]')?.remove();
  replacement.querySelector('span').textContent = 'Translated from English'; row.replaceWith(replacement); await delay(100);
  check(replacement.lastElementChild === entry(quote) && quote.querySelectorAll('[data-opentransai-x-entry]').length === 1, '重建来源提示后缺少入口或重复挂载');
  replacement.remove(); await delay(100); check(entry(quote).nextElementSibling === body(quote), '来源提示移除后入口丢失');
});
test('原生按钮与正文同一容器时仍在原生按钮之后，动态加入原生控件后迁移入口', async () => {
  const a = post({ native: false }), control = document.createElement('button'); control.textContent = '显示翻译';
  await reset([a]); a.append(control); await delay(100);
  check(control.nextElementSibling === entry(a), '原生按钮在正文后时入口仍留在正文上方');
  check(a.querySelectorAll('[data-opentransai-x-entry]').length === 1, '移动入口产生重复按钮');
});
test('译文完成后的控件重排会归位，恢复原文及缓存切换保持原生翻译和齿轮在前', async () => {
  const [a] = await reset([post({ nativeBox: true })]), native = a.querySelector('[data-testid=translateTweet]'), gear = a.querySelector('[aria-label="翻译设置"]');
  const ordered = () => {
    const anchor = gear.isConnected ? gear : native;
    check(anchor.nextElementSibling === entry(a) && (!gear.isConnected || native.nextElementSibling === gear), '入口没有跟在完整的原生控件之后');
    const first = anchor.getBoundingClientRect(), reference = native.getBoundingClientRect(), second = button(a).getBoundingClientRect();
    check(second.left >= first.right && Math.abs(second.top - reference.top) < 1 && second.height === reference.height, '按钮可见顺序或同行位置错误');
  };
  button(a).click(); await delay(60); ordered();
  ports[0].done(); await delay(60);
  // A page update may move the extension-owned sibling while retaining X's controls.
  native.before(entry(a)); await delay(100);
  check(result(a), '控件重排丢失了译文'); ordered();
  native.before(entry(a)); button(a).click();
  check(!body(a).hidden, '未恢复原文'); ordered();
  button(a).click(); await delay(60); check(result(a) && ports.length === 1, '未复用缓存译文'); ordered();
  gear.remove(); await delay(100); ordered();
  native.parentElement.append(gear); await delay(100); ordered();
});
test('原生控件暂时重绘标签及重建后补充 aria-label，译文入口仍跟随原生控件', async () => {
  const a = post(), native = a.querySelector('[data-testid=translateTweet]'); native.removeAttribute('data-testid');
  await reset([a]); button(a).click(); await delay(60); ports[0].done(); await delay(60);
  native.textContent = ''; await delay(100);
  check(a.querySelector('[aria-label="翻译设置"]').nextElementSibling === entry(a), '原生控件标签重绘期间入口未保持在齿轮后面');
  native.setAttribute('aria-label', '显示翻译'); await delay(100);
  const row = document.createElement('div'), replacement = document.createElement('button'); row.className = 'controls'; row.append(replacement);
  native.parentElement.replaceWith(row); await delay(100);
  replacement.setAttribute('aria-label', '显示翻译'); await delay(100);
  check(replacement.nextElementSibling === entry(a), '新原生控件更新可访问标签后入口未归位');
  check(a.querySelectorAll('[data-opentransai-x-entry]').length === 1 && result(a), '重建控件导致重复入口或丢失译文');
});
test('按钮同步原生文字的完整字体和行高，保持同排对齐', async () => {
  const a = post(), control = a.querySelector('[data-testid=translateTweet]');
  control.removeAttribute('data-testid'); control.setAttribute('aria-label', '翻译这个帖子');
  control.style.cssText = 'color:rgb(83,100,113);font:12px/normal serif;display:inline-flex;align-items:center;min-height:22px;border:1px solid transparent;padding:0 4px;margin-top:-3px';
  control.innerHTML = '<span style="font:500 15px/20px system-ui;letter-spacing:.25px;color:rgb(29,155,240)">显示翻译</span>';
  const b = post({ id: '800', native: false }); await reset([a,b]);
  const expected = getComputedStyle(control.firstElementChild), actual = getComputedStyle(button(a));
  for (const name of ['fontFamily','fontSize','fontWeight','fontStyle','lineHeight','letterSpacing','color']) check(actual[name] === expected[name], '文字样式不一致: ' + name);
  const rect = control.getBoundingClientRect(), own = button(a).getBoundingClientRect();
  check(own.left >= rect.right && Math.abs(own.top - rect.top) < 1 && Math.abs(own.height - rect.height) < 1, '按钮不在同一排或高度不一致');
  check(getComputedStyle(button(b)).fontSize === '15px' && getComputedStyle(button(b)).lineHeight === '20px', '没有原生控件的帖子未沿用页面原生字号');
});
test('13px 文字保持不变，22px 原生按钮与入口的文字垂直对齐', async () => {
  const [a, fallback] = await reset([post({ nativeBox: true }), post({ id: '802', native: false })]);
  const native = a.querySelector('[data-testid=translateTweet]'), own = button(a);
  const rect = native.getBoundingClientRect(), actual = own.getBoundingClientRect();
  const textRect = node => { const range = document.createRange(); range.selectNodeContents(node); return range.getBoundingClientRect(); };
  const expectedText = textRect(native.querySelector('.native-label > span')), actualText = textRect(own);
  check(getComputedStyle(own).fontSize === '13px' && getComputedStyle(own).lineHeight === '16px', '字号或文字行高被改变');
  check(rect.height === 22 && actual.height === 22 && Math.abs(actual.top - rect.top) < .5, '按钮高度或顶部不一致');
  check(Math.abs(expectedText.top - actualText.top) < .5 && Math.abs(expectedText.height - actualText.height) < .5, '文字垂直位置不一致');
  check(button(fallback).getBoundingClientRect().height === 22 && button(fallback).getBoundingClientRect().bottom <= body(fallback).getBoundingClientRect().top, '无原生按钮的入口与正文重叠');
});
test('译文保留已有关联用户的蓝色链接，标点、重复提及与纯文本安全不受影响', async () => {
  const a = post({ native: false });
  body(a).innerHTML = 'Thanks <a href="https://x.com/OpenAI" style="color:rgb(29,155,240);text-decoration:none"><span>@OpenAI</span></a>. Also <a href="https://x.com/sama">@sama</a>.';
  const source = body(a).querySelector('a'); let sourceClicks = 0, postClicks = 0;
  source.addEventListener('click', e => { e.preventDefault(); sourceClicks++; }); a.addEventListener('click', () => postClicks++);
  await reset([a]); button(a).click(); await delay(50);
  const translated = '谢谢 @OpenAI. 和 @sama；再次 @OpenAI！未知 @nobody、邮箱 mail@OpenAI。<script>literal</script>';
  ports[0].done(translated); await delay(50);
  const links = [...result(a).querySelectorAll('a')];
  check(links.length === 3 && links[0].href === 'https://x.com/OpenAI' && links[1].href === 'https://x.com/sama', '关联用户丢失或错误链接了未知账号/邮箱');
  check(getComputedStyle(links[0]).color === 'rgb(29, 155, 240)' && getComputedStyle(links[0]).textDecorationLine === 'none', '提及链接丢失原有蓝色或默认样式');
  check(result(a).textContent === translated && !result(a).querySelector('script'), '标点文本被改动或插入了模型 HTML');
  links[0].addEventListener('click', e => e.preventDefault()); links[0].click(); check(postClicks === 0, '链接点击冒泡打开了帖子详情');
  button(a).click(); source.click(); check(sourceClicks === 1 && body(a).querySelector('a') === source, '恢复原文丢失原始链接节点或事件');
  button(a).click(); await delay(50); check(ports.length === 1 && result(a).querySelectorAll('a').length === 3, '缓存译文丢失提及链接');
});
test('译文不会把外部同名链接或引用帖提及当作当前帖的用户链接', async () => {
  const a = post({ native: false }), quote = post({ native: false, quote: true, id: '810' });
  body(a).innerHTML = '<a href="https://example.com/OpenAI">@OpenAI</a>'; body(quote).innerHTML = '<a href="https://x.com/sama">@sama</a>'; a.append(quote);
  await reset([a]); button(a).click(); await delay(50); ports[0].done('@OpenAI @sama'); await delay(50);
  check(result(a).querySelectorAll('a').length === 0, '创建了非源文用户链接或混入了引用帖链接');
});
registerInlineProgressTests({ test, reset, makePost: post, sourceOf: body, entryOf: source => entry(source.closest('[data-testid="tweet"]')), buttonOf: source => button(source.closest('[data-testid="tweet"]')), resultOf: source => result(source.closest('[data-testid="tweet"]')), ports, messages, notify, delay, check, posts });
test('卸载恢复正文并清理全部 UI，扩展失效后不再发请求', async () => {
  const [a] = await reset(); button(a).click(); await delay(40); ports[0].done(); await delay(40); instance.dispose();
  check(!body(a).hidden && !entry(a) && !result(a) && !document.querySelector('[data-opentransai-x-style]'), '卸载残留界面或链接样式');
  await reset(); delete api.runtime.id; button(posts.firstElementChild).click(); await delay(60);
  check(!entry(posts.firstElementChild) && ports.length === 0, '失效后仍挂载入口或发送请求'); api.runtime.id = 'x-fixture';
});
document.querySelector('#run').addEventListener('click', async () => {
  if (!OpenTransAIPage.alive()) { location.reload(); return; }
  output.textContent = ''; output.dataset.complete = 'false'; let passed = 0;
  for (const item of tests) { try { await item.fn(); passed++; output.textContent += `PASS ${item.name}\n`; } catch (e) { output.textContent += `FAIL ${item.name}: ${e.message}\n`; } }
  output.textContent += `${passed}/${tests.length} passed; uncaught errors: ${errors.length}`; output.dataset.complete = 'true';
});
document.querySelector('#preview').addEventListener('click', async () => {
  if (!OpenTransAIPage.alive()) { location.reload(); return; }
  const a = post({ text: 'A thoughtful update from @OpenAI. Thanks @sama!' });
  body(a).innerHTML = 'A thoughtful update from <a href="https://x.com/OpenAI">@OpenAI</a>. Thanks <a href="https://x.com/sama">@sama</a>!';
  a.querySelector('.controls').style.cssText = 'font:13px/16px system-ui;';
  await reset([a, post({ id: '101', native: false, text: 'Good design makes everyday things feel simple.' })]);
  button(a).click(); await delay(60); demo.start(ports.at(-1), '来自 @OpenAI 的用心更新。', '来自 @OpenAI 的用心更新。谢谢 @sama！');
  output.textContent = '渐进交互示例 · 模拟译文';
});
document.querySelector('#theme').addEventListener('click', () => document.documentElement.classList.toggle('dark'));
document.querySelector('#native-style').addEventListener('click', async () => {
  await reset([post({ nativeBox: true }), post({ id: '803', native: false })]);
  output.textContent = '原生样式对照 · 13px 字号，22px 按钮；仅本地模拟，不请求模型';
});
await reset();

document.querySelector('#run').dataset.ready = 'true';
