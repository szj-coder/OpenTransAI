export function createInlineProgressDemo() {
  let port = null, complete = '';
  const controls = [];
  const disable = () => controls.forEach(button => { button.disabled = true; });
  for (const [id, label, action] of [
    ['progress-step', '追加片段', () => port.receive({ type: 'PROGRESS', requestId: port.request.requestId, data: { translation: complete } })],
    ['progress-done', '完成译文', () => { port.done(complete); disable(); }],
    ['progress-fail', '模拟断流', () => { port.fail('CONNECTION'); disable(); }],
  ]) {
    const button = document.createElement('button'); button.id = id; button.type = 'button'; button.textContent = label; button.disabled = true;
    button.addEventListener('click', () => { if (port && !port.closed) action(); });
    document.querySelector('.toolbar').append(button); controls.push(button);
  }
  return {
    reset() { port = null; disable(); },
    start(nextPort, first, final) {
      port = nextPort; complete = final; controls.forEach(button => { button.disabled = false; });
      port.receive({ type: 'PROGRESS', requestId: port.request.requestId, data: { translation: first } });
    },
  };
}

// The initial scan and IntersectionObserver callback may span several frames.
export async function waitForInlineEntries(nodes, selector) {
  const deadline = performance.now() + 2000;
  while (nodes.some(node => !node.querySelector(selector)?.shadowRoot?.querySelector('button'))) {
    if (performance.now() >= deadline) throw Error('等待翻译入口超时 ' + selector);
    await new Promise(resolve => setTimeout(resolve, 16));
  }
}

export function registerInlineProgressTests({ test, reset, makePost, sourceOf, entryOf, buttonOf, resultOf, ports, messages, notify, delay, check, posts }) {
  const start = async () => { const [post] = await reset(); const source = sourceOf(post); buttonOf(source).click(); await delay(40); return { post, source, port: ports[0] }; };
  const progress = (port, translation) => port.receive({ type: 'PROGRESS', requestId: port.request.requestId, data: { translation } });
  test('含扩展汉字的 12000 字原文和 10 万字译文可完整显示并恢复', async () => {
    const input = '𠀀'.repeat(11_999) + '😀', output = '译𠀀'.repeat(50_000);
    const post = makePost(), source = sourceOf(post);
    source.textContent = input;
    await reset([post]); buttonOf(source).click(); await delay(40);
    check(ports.length === 1 && ports[0].request.text === input, '上限内的原文被拦截或截断');
    progress(ports[0], output);
    check(resultOf(source)?.textContent === output && source.hidden, '上限内的流式译文未展示');
    ports[0].done(output); await delay(30);
    check(resultOf(source)?.textContent === output && buttonOf(source).textContent === '显示原文' &&
      !entryOf(source).shadowRoot.querySelector('[role="status"]').textContent, '上限内的最终译文被拒绝');
    buttonOf(source).click();
    check(!source.hidden && source.textContent === input, '原文恢复不完整');
  });
  test('含扩展汉字的 12001 字原文在页面拦截，不发起翻译', async () => {
    const post = makePost(), source = sourceOf(post);
    source.textContent = '𠀀'.repeat(12_000) + 'a';
    await reset([post]); buttonOf(source).click(); await delay(40);
    check(!ports.length && !source.hidden && !resultOf(source), '超长内容发送给了后台或隐藏了原文');
    check(entryOf(source).shadowRoot.querySelector('[role="status"]').textContent.includes('内容过长'), '未提示内容过长');
  });
  test('超出 10 万字的快照和最终译文不覆盖有效片段', async () => {
    const { source, port } = await start(), oversized = '𠀀'.repeat(100_000) + '😀';
    progress(port, '可读片段'); progress(port, oversized); port.done(oversized); await delay(130);
    check(resultOf(source)?.textContent === '可读片段', '超限内容覆盖了有效片段');
    check(entryOf(source).shadowRoot.querySelector('[role="status"]').textContent.includes('内容过长'), '未说明译文过长');
  });
  test('渐进：等待首段可取消，请求取消后不接受迟到进度或完成结果', async () => {
    const { source, port } = await start();
    check(!source.hidden && buttonOf(source).textContent === '取消翻译' && !buttonOf(source).disabled, '等待阶段没有取消入口');
    buttonOf(source).click(); progress(port, '迟到片段'); port.done('迟到完成'); await delay(130);
    check(port.closed && !resultOf(source) && !source.hidden && buttonOf(source).textContent === 'AI 翻译', '取消后仍显示旧结果');
    check(messages.some(message => message.type === 'CANCEL' && message.requestId === port.request.requestId), '未发送取消请求');
    buttonOf(source).click(); await delay(40); check(ports.length === 2, '取消任务错误命中缓存');
  });
  test('渐进：首段立即显示，累计快照更新同一容器与文本节点', async () => {
    const { source, port } = await start(); progress(port, '第一段');
    const container = resultOf(source), text = container?.firstChild;
    check(source.hidden && container?.textContent === '第一段' && buttonOf(source).textContent === '显示原文', '首段没有立即展示');
    check(container.getAttribute('aria-live') === 'off' && container.getAttribute('aria-busy') === 'true', '增量全文会反复播报或缺少忙碌状态');
    const notice = entryOf(source).shadowRoot.querySelector('[role="status"]'), noticeText = notice.firstChild;
    progress(port, '第一段\n第二段'); progress(port, '第一段\n第二段'); progress(port, '第一段\n第二段\n第三段'); await delay(130);
    check(resultOf(source) === container && container.firstChild === text && container.textContent === '第一段\n第二段\n第三段', '增量被重复拼接或重建了节点');
    check(notice.firstChild === noticeText, '每个片段都重建了状态提示，会导致重复播报');
  });
  test('渐进：完成立即刷新最终结果，旧队列不能覆盖，只有最终结果进入缓存', async () => {
    const { source, port } = await start(); progress(port, '部分'); const container = resultOf(source);
    progress(port, '队列中的片段'); port.done('最终校验结果'); await delay(130);
    check(resultOf(source) === container && container.textContent === '最终校验结果' && container.getAttribute('aria-busy') === 'false', '完成后仍显示缓冲片段或重建容器');
    buttonOf(source).click(); check(!source.hidden, '完成后不能恢复原文'); buttonOf(source).click(); await delay(40);
    check(ports.length === 1 && resultOf(source).textContent === '最终校验结果', '缓存没有复用完整结果');
  });
  test('渐进：生成中恢复原文会取消并清理待刷新片段，再次翻译重新请求', async () => {
    const { source, port } = await start(); progress(port, '部分'); progress(port, '尚未显示的片段');
    buttonOf(source).click(); await delay(130); port.done('旧任务结果');
    check(port.closed && !source.hidden && !resultOf(source), '恢复原文没有清理增量队列');
    buttonOf(source).click(); await delay(40); check(ports.length === 2, '未完成结果被错误缓存');
  });
  for (const failure of ['error', 'disconnect', 'invalid-final']) test(`渐进：${failure} 保留最后片段并标未完成，恢复后不缓存`, async () => {
    const { source, port } = await start(); progress(port, '已显示'); progress(port, '最后收到的有效片段');
    if (failure === 'error') port.fail('TIMEOUT'); else if (failure === 'disconnect') port.disconnected(); else port.done('');
    await delay(30);
    check(source.hidden && resultOf(source)?.textContent === '最后收到的有效片段' && entryOf(source).shadowRoot.textContent.includes('译文未完成'), '失败丢失缓冲片段或没有未完成提示');
    const retry = [...entryOf(source).shadowRoot.querySelectorAll('button')].find(node => node.textContent === '重试翻译' && !node.hidden);
    check(retry && !buttonOf(source).disabled, '部分失败缺少恢复或重试入口');
    buttonOf(source).click(); buttonOf(source).click(); await delay(40); check(ports.length === 2, '失败片段被缓存');
  });
  for (const partial of [false, true]) test(`配置错误只提供有效操作（已有片段 ${partial}）`, async () => {
    const { source, port } = await start();
    if (partial) progress(port, '已有译文');
    port.fail('CONFIG'); await delay(30);
    const visible = [...entryOf(source).shadowRoot.querySelectorAll('button')].filter(b => !b.hidden).map(b => b.textContent);
    check(visible.join() === (partial ? '显示原文,打开设置' : '打开设置'), '配置失败仍提供无效重试或丢失恢复入口');
    if (partial) { buttonOf(source).click(); check(!source.hidden, '未恢复原文'); }
  });
  test('渐进：重试先清除旧片段并保留原文，新旧任务不会混合', async () => {
    const { source, port } = await start(); progress(port, '旧片段'); port.fail('SERVICE'); await delay(30);
    const retry = [...entryOf(source).shadowRoot.querySelectorAll('button')].find(node => node.textContent === '重试翻译' && !node.hidden); retry.focus({ preventScroll: true }); retry.click();
    check(!source.hidden && !resultOf(source), '重试没有清理旧片段'); await delay(40); const next = ports[1];
    check(entryOf(source).shadowRoot.activeElement === buttonOf(source), '键盘重试后焦点落到了被隐藏的按钮');
    progress(port, '旧任务迟到片段'); port.done('旧任务完成'); progress(next, '新片段'); next.done('新译文'); await delay(130);
    check(ports.length === 2 && resultOf(source)?.textContent === '新译文', '重试混入了旧任务');
  });
  test('渐进：活动消息、空片段和错误请求编号不会绘制，非流式完成仍可用', async () => {
    const { source, port } = await start();
    for (const value of ['', '   ', null, 10, {}]) progress(port, value);
    port.receive({ type: 'ACTIVITY', requestId: port.request.requestId }); port.receive({ type: 'PHASE', requestId: port.request.requestId, phase: 'thinking' });
    port.receive({ type: 'PROGRESS', requestId: 'another-request', data: { translation: '串任务' } });
    check(!source.hidden && !resultOf(source), '非有效片段提前隐藏原文'); port.done('直接完成'); await delay(30);
    check(resultOf(source)?.textContent === '直接完成', '只有完成消息时无法显示');
  });
  test('渐进：配置变化清理正在显示和排队的片段', async () => {
    const { source, port } = await start(); progress(port, '片段'); progress(port, '排队片段');
    notify({ configRevision: 'progress-new-config' }); await delay(150); port.done('旧配置完成');
    check(port.closed && !source.hidden && !resultOf(source), '配置改变仍显示旧结果');
    buttonOf(source).click(); await delay(40); check(ports.at(-1).request.configRevision === 'progress-new-config', '新任务没有使用新配置');
  });
  test('渐进：关闭开关清理片段，重新启用后不会恢复未完成缓存', async () => {
    const { source, port } = await start(); progress(port, '片段'); progress(port, '排队片段');
    notify({ enabled: false }); await delay(150); port.done('关闭前结果');
    check(port.closed && !source.hidden && !entryOf(source) && !resultOf(source), '关闭后仍显示旧片段');
    notify({ enabled: true }); await delay(80); buttonOf(source).click(); await delay(40);
    check(ports.length === 2 && !source.hidden, '重新启用复用了未完成内容');
  });
  test('渐进：多个帖子同时更新，其中一个取消不影响另一个', async () => {
    const [a, b] = await reset([makePost({ id: 'parallel-a' }), makePost({ id: 'parallel-b' })]), first = sourceOf(a), second = sourceOf(b);
    buttonOf(first).click(); buttonOf(second).click(); await delay(50);
    progress(ports[0], '第一帖'); progress(ports[1], '第二帖'); progress(ports[0], '第一帖排队'); progress(ports[1], '第二帖排队');
    buttonOf(first).click(); ports[1].done('第二帖完整译文'); await delay(130); ports[0].done('第一帖迟到译文');
    check(ports[0].closed && !first.hidden && !resultOf(first) && resultOf(second)?.textContent === '第二帖完整译文', '并行任务发生串联或相互取消');
  });
  test('渐进：正文变更即拒绝旧消息，后续清理原位译文', async () => {
    const { source, port } = await start(); progress(port, '旧片段'); progress(port, '排队片段'); source.textContent = 'Changed original';
    progress(port, '迟到更新'); port.done('迟到完成'); await delay(150);
    check(port.closed && !source.hidden && !resultOf(source), '原文改变后旧内容继续写入');
    buttonOf(source).click(); await delay(40); check(ports.at(-1).request.text === 'Changed original', '新请求仍使用旧原文');
  });
  test('渐进：用户上滑后保持阅读位置与焦点', async () => {
    const { source, port } = await start(), spacer = document.createElement('div'); spacer.style.height = '1500px'; posts.prepend(spacer);
    progress(port, '第一段'); window.scrollTo(0, 0); const focused = document.activeElement;
    progress(port, '第一段\n' + '追加段落\n'.repeat(150)); await delay(150);
    check(scrollY === 0 && document.activeElement === focused, '增量更新主动滚动或抢走焦点');
    spacer.remove();
  });
}
