globalThis.OpenTransAIPage?.whenEnabled(() => {
  if (globalThis.__openTransAILoaded) return globalThis.__openTransAILoaded;
  globalThis.__openTransAILoaded = () => {
    captureHidden = false;
    pendingActions.clear();
    close({ restoreFocus: false });
  };
  const A = globalThis.OpenTransAIPage;
  if (!A?.alive()) return;
  const isTop = window === window.top;
  let task = null, revision = 0, port = null, heartbeat, activityTimer, focusBefore, openedAt = 0, capture = null, captureHidden = false, captureIntent = null, entries = null, view = null;
  const timestamp = () => performance.timeOrigin + performance.now();
  const pendingActions = new Map(), seenEntryErrors = new Set();
  let dismissedAt = 0, captureStartedAt = 0;
  A.onInvalidated(() => {
    revision++; captureIntent = null; task = null; focusBefore = null;
    disconnect(); capture?.cancel(); view?.close(); entries?.hide();
  });
  entries = A.createEntries({ suspended: () => captureHidden || capture?.active || false, onError: (error, anchor) => { if (isTop) showError(error, anchor); } });
  if (!A.alive()) return;
  view = isTop ? A.createPanel({
    close, cancel: cancelTask, language: changeLanguage,
    retry() {
      if (!task || task.busy || (task.error && !A.errorRecovery(task.code, task.kind).retry)) return;
      if (task.failedTarget) changeLanguage(task.failedTarget);
      else void run({ force: true }).catch(showError);
    },
    settings: () => void auxiliary('OPEN_SETTINGS'),
    capture: () => void beginCapture(),
    access: () => void auxiliary('REQUEST_ACCESS', { purpose: 'image', sourceId: task?.source.id, intent: task?.id }),
  }) : null;
  if (!A.alive()) return;
  if (isTop) capture = A.createCapture({
    async onStart() {
      entries.hide(); view.pause(true);
      await A.send('CAPTURE_MODE', { active: true });
    },
    onCancel({ reason } = {}) {
      if (reason !== 'start-error') { captureIntent = null; dismissedAt = timestamp(); }
      if (!A.alive()) return;
      view.pause(false);
      void A.send('CAPTURE_MODE', { active: false }).catch(() => {});
    },
    onAccess: () => void beginCapture(true),
    onImage(image, anchor, previousFocus) {
      void A.send('CAPTURE_MODE', { active: false }).catch(() => {});
      void openSource({ kind: 'screenshot', id: A.uid(), image }, anchor, previousFocus).catch(showError);
    },
  });
  function disconnect() { clearInterval(heartbeat); clearInterval(activityTimer); if (port) { const old = port; port = null; try { old.disconnect(); } catch (error) { A.runtimeError(error); } } }
  function invalidate() {
    revision++;
    const id = task?.requestId; if (task) task.requestId = null; disconnect();
    if (id && A.alive()) void A.send('CANCEL', { requestId: id }).catch(() => {});
  }
  function close({ restoreFocus = true } = {}) { dismissedAt = timestamp(); captureIntent = null; capture?.cancel(); invalidate(); view?.close(); task = null; entries.hide(); if (restoreFocus && focusBefore?.isConnected) focusBefore.focus?.({ preventScroll: true }); focusBefore = null; }
  function dismiss(at, explicit = false) {
    if (!task && explicit && !capture?.active && !captureHidden && Number.isFinite(at) && at >= Math.max(openedAt, dismissedAt, captureStartedAt)) { dismissedAt = at; captureIntent = null; entries.hide(); return; }
    // Frame clicks are asynchronous: a click preceding this panel must not close it.
    if (task && (explicit || !view?.pinned) && !capture?.active && !captureHidden && Number.isFinite(at) && at >= openedAt) close({ restoreFocus: explicit });
  }
  function changeLanguage(code) {
    if (!task) return;
    if (code === task.explicitTarget) { view.render(task); return; }
    // Until the first new fragment arrives, the visible translation still belongs
    // to the old target. Consecutive changes must keep that same fallback.
    if (task.translation && !task.fallback) {
      const { explicitTarget, localConversion, state } = task;
      task.fallback = { explicitTarget, localConversion, state: task.busy ? 'cancelled' : state };
    }
    task.explicitTarget = code;
    void run({ switching: true }).catch(showError);
  }
  function restoreLanguage(current) {
    if (!current.fallback) return false;
    Object.assign(current, current.fallback);
    current.fallback = null;
    return true;
  }
  function cancelTask() {
    if (!A.alive() || !task) return;
    invalidate();
    if (!A.alive() || !task) return;
    task.busy = task.switching = task.slow = false;
    task.switchCancelled = restoreLanguage(task);
    if (!task.switchCancelled) task.state = 'cancelled';
    view.render(task);
  }
  async function auxiliary(type, payload = {}) {
    const current = task, version = revision;
    const pending = pendingActions.get(type);
    if (pending?.task === current && pending?.version === version) return;
    const operation = { task: current, version }; pendingActions.set(type, operation);
    try { await A.send(type, payload); }
    catch (error) {
      const failure = A.normalizeError(error);
      if (A.alive() && task === current && revision === version && current && failure.code !== 'CANCELLED') view.notice(failure.message);
    } finally { if (pendingActions.get(type) === operation) pendingActions.delete(type); }
  }
  function showError(error, anchor) {
    if (!A.alive() || !view) return;
    const failure = A.normalizeError(error);
    if (failure.code === 'CANCELLED') { cancelTask(); return; }
    invalidate();
    if (!A.alive()) return;
    if (!task) { task = { source: { kind: 'text', text: '' }, kind: 'text', anchor, defaultLanguage: 'zh-CN', state: 'error', busy: false, translation: '' }; openedAt = timestamp(); view.open(task); }
    task.busy = false; task.switching = false; task.slow = false;
    const failedTarget = task.explicitTarget;
    if (restoreLanguage(task)) task.failedTarget = failedTarget;
    else task.state = 'error';
    task.error = failure.message; task.code = failure.code; view.render(task);
  }
  async function beginCapture(forceAccess = false) {
    if (!A.alive() || capture?.active) return;
    const intent = captureIntent = A.uid(); captureStartedAt = timestamp();
    try {
      const status = await A.send('PREPARE_CAPTURE');
      if (captureIntent !== intent) return;
      if (forceAccess || !status.allowed) { await A.send('REQUEST_ACCESS', { purpose: 'capture', intent }); return; }
      await capture.begin();
    } catch (error) { if (captureIntent === intent) { captureIntent = null; if (task) view.notice(A.normalizeError(error).message); else showError(error); } }
  }
  async function openSource(source, anchor, previousFocus = document.activeElement) {
    if (!A.alive() || !view) return;
    captureIntent = null; capture?.cancel();
    if (task?.busy && task.source.id === source.id) { view.focus(); return; }
    if (!anchor && source.kind === 'text' && !source.frameId) {
      // Recover only a matching local selection, before focus moves to the panel.
      const current = selection(previousFocus);
      if (current?.text === source.text) anchor = current.anchor;
    }
    const previous = task?.state === 'ready' || task?.state === 'same-language' ? task : null;
    invalidate(); entries.hide();
    if (!A.alive()) return;
    focusBefore = A.isExtensionNode(previousFocus) ? focusBefore : previousFocus;
    task = { id: A.uid(), source, kind: source.kind, anchor, defaultLanguage: 'zh-CN', state: source.kind === 'text' ? 'waiting' : 'reading', busy: true, translation: '', previous };
    openedAt = timestamp(); view.open(task);
    const current = task;
    if (source.kind === 'image') {
      try { await A.send('SOURCE_BIND', { sourceId: source.id }); }
      catch (error) { if (task === current) showError(error); return; }
      if (task !== current) return;
    }
    await run({ reread: true });
  }
  async function run({ force = false, switching = false, reread = false } = {}) {
    if (!A.alive() || !task || (force && task.busy)) return;
    invalidate(); const version = revision, current = task;
    if (!A.alive() || !current) return;
    const valid = () => A.alive() && revision === version && task === current;
    current.requestId = A.uid(); current.busy = true; current.error = ''; current.code = ''; current.slow = false; current.switching = switching; current.localConversion = false;
    current.failedTarget = null; current.switchCancelled = false; current.localOptions = false;
    if (!switching) { current.translation = ''; current.fallback = null; view.resetScroll(); }
    current.state = current.kind === 'text' ? 'waiting' : current.recognized ? 'translating' : 'reading'; view.render(current);
    let lastProgress = Date.now();
    const progress = () => { lastProgress = Date.now(); current.slow = false; };
    activityTimer = setInterval(() => {
      if (!valid() || !current.busy) return;
      const idle = Date.now() - lastProgress;
      if (idle >= 60000) { showError({ code: 'TIMEOUT' }); return; }
      if (idle >= 15000 && !current.slow) { current.slow = true; view.render(current); }
    }, 1000);
    try {
      const config = await A.send('STATUS'); if (!valid()) return;
      if (!config.enabled) throw Object.assign(new Error('翻译功能已关闭，请在扩展菜单中开启。'), { code: 'DISABLED' });
      if (current.configRevision && current.configRevision !== config.configRevision) current.recognized = null;
      current.configRevision = config.configRevision; current.defaultLanguage = config.defaultLanguage;
      if (current.kind === 'text' && !current.explicitTarget) view.render(current);
      const mayConvertLocally = ['zh-CN', 'zh-TW'].includes(current.explicitTarget) && (current.kind === 'text' || current.recognized);
      if (!config.configured && !mayConvertLocally) {
        if (current.kind === 'text' && /\p{Script=Han}/u.test(current.source.text)) {
          const local = await A.send('LOCAL_LANGUAGE', { text: current.source.text, languageHint: current.source.languageHint });
          if (!valid()) return;
          if (local?.sourceLanguage) {
            current.sourceLanguage = local.sourceLanguage;
            current.localOptions = true;
          }
        }
        throw Object.assign(new Error('请先配置翻译服务。'), { code: 'CONFIG' });
      }
      if (current.kind !== 'text') {
        if (reread || !current.image) {
          current.state = 'reading'; view.render(current);
          const data = current.kind === 'screenshot' ? { image: current.source.image } : await A.send('READ_SOURCE', { sourceId: current.source.id, requestId: current.requestId });
          if (!valid()) return;
          current.image = data.image; current.imageDigest = await A.digest(data.image); if (!valid()) return; progress();
          const cache = current.previous;
          if (!force && cache?.imageDigest === current.imageDigest && cache.configRevision === config.configRevision) {
            current.recognized = cache.recognized;
            // Automatic direction may resolve to English instead of the default language.
            if (cache.explicitTarget === current.explicitTarget && cache.defaultLanguage === config.defaultLanguage) {
              Object.assign(current, { translation: cache.translation, state: cache.state, targetLanguage: cache.targetLanguage, localConversion: cache.localConversion, busy: false }); current.previous = null; disconnect(); view.render(current); return;
            }
          }
          current.previous = null;
        }
      }
      if (!valid()) return;
      const payload = { type: current.kind === 'text' ? 'TRANSLATE' : 'TRANSLATE_IMAGE', requestId: current.requestId, taskId: current.id, configRevision: current.configRevision, imageDigest: current.imageDigest, sourceKind: current.kind };
      if (current.kind === 'text') {
        payload.text = current.source.text;
        if (current.explicitTarget) {
          payload.targetLanguage = current.explicitTarget;
          if (current.sourceLanguage) payload.sourceLanguage = current.sourceLanguage;
          if (current.source.languageHint) payload.languageHint = current.source.languageHint;
        }
      }
      else { if (current.explicitTarget) payload.targetLanguage = current.explicitTarget; if (current.recognized) payload.recognized = current.recognized; else payload.image = current.image; }
      const stream = A.connect({ name: 'translation' }); port = stream;
      let finished = false;
      stream.onMessage.addListener(message => {
        if (!valid() || finished || message.requestId !== current.requestId) return;
        if (message.type === 'ACTIVITY') { progress(); return; }
        if (message.type === 'PHASE') { current.state = message.phase; progress(); }
        if (message.type === 'RECOGNIZED') { current.recognized = message.data; progress(); }
        if (message.type === 'PROGRESS' && message.data?.translation) {
          Object.assign(current, message.data);
          current.fallback = null; current.state = 'translating'; current.switching = false; progress();
        }
        if (['DONE', 'ERROR'].includes(message.type)) {
          finished = true; current.busy = false; current.switching = false;
          if (message.type === 'DONE') { current.fallback = null; Object.assign(current, message.data); current.state = message.data.outcome === 'empty' ? 'empty' : message.data.outcome === 'same-language' ? 'same-language' : 'ready'; }
          else { showError(A.errorFromResponse(message)); return; }
          disconnect();
        }
        if (valid()) view.render(current);
      });
      stream.onDisconnect.addListener(() => {
        // Read lastError in its callback so Chrome does not report it as unchecked.
        try { if (chrome.runtime?.lastError) A.runtimeError(chrome.runtime.lastError); } catch (error) { A.runtimeError(error); }
        if (!valid() || finished) return;
        finished = true; disconnect();
        if (valid()) showError(Object.assign(new Error('翻译连接中断，请重试。'), { code: 'CONNECTION' }));
      });
      stream.postMessage(payload);
      if (valid() && !finished) heartbeat = setInterval(() => { if (!valid()) return; try { stream.postMessage({ type: 'PING' }); } catch (error) { const failure = A.runtimeError(error); if (valid()) { disconnect(); showError(failure); } } }, 20000);
    } catch (error) { if (valid()) { const failure = A.runtimeError(error); disconnect(); showError(error.code ? error : failure); } }
  }
  function selectionSnapshot(text, anchor, node) {
    const element = node?.nodeType === 1 ? node : node?.parentElement;
    const languageHint = element?.closest('[lang]')?.getAttribute('lang');
    return languageHint ? { text, anchor, languageHint } : { text, anchor };
  }
  function selection(target, point) {
    if (target?.isConnected === false) return null;
    if (target instanceof HTMLInputElement && !['text', 'search', 'url', 'tel', 'email'].includes(target.type)) return null;
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
      if (target.selectionStart === target.selectionEnd || (!target.matches(':focus') && document.activeElement?.id !== 'opentransai-entry')) return null;
      const text = target.value.slice(target.selectionStart, target.selectionEnd).trim();
      if (!text) return null;
      const { left, right, top, bottom } = target.getBoundingClientRect();
      const anchor = point ? { left: point.x, right: point.x, top: point.y - 12, bottom: point.y + 5 } : { left, right, top, bottom };
      return selectionSnapshot(text, anchor, target);
    }
    const selected = getSelection(); if (!selected?.rangeCount || selected.isCollapsed || !selected.toString().trim()) return null;
    const range = selected.getRangeAt(0), r = range.getBoundingClientRect();
    const node = range.commonAncestorContainer;
    if (A.isExtensionNode(node?.getRootNode?.().host) || A.isExtensionNode(node)) return null;
    const anchor = point && !(r.bottom > r.top)
      ? { left: point.x, right: point.x, top: point.y - 12, bottom: point.y + 5 }
      : { left: Number.isFinite(point?.x) ? Math.max(r.left, Math.min(point.x, r.right)) : r.left, right: r.right, top: r.top, bottom: r.bottom };
    return selectionSnapshot(selected.toString().trim(), anchor, node);
  }
  A.listen(document, 'pointerdown', event => {
    if (captureHidden || capture?.active || view?.contains(event) || event.composedPath().some(node => ['opentransai-entry', 'opentransai-capture'].includes(node?.id))) return;
    const at = timestamp();
    if (isTop) dismiss(at);
    else void A.send('DISMISS_PANEL', { at }).catch(() => {});
  }, { capture: true, passive: true });
  function offerSelection(event, point) {
    if (captureHidden || capture?.active || event.composedPath().some(A.isExtensionNode)) return;
    const target = event.composedPath()[0];
    const read = () => selection(target, point);
    const selected = read();
    if (selected) void entries.selection(selected, read).catch(() => {});
    else entries.hide();
  }
  A.listen(document, 'mouseup', event => {
    if (!event.button) offerSelection(event, { x: event.clientX, y: event.clientY });
  });
  A.listen(document, 'keyup', event => {
    if ((event.shiftKey && /^(Arrow|Home|End|Page)/.test(event.key)) ||
        ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a')) offerSelection(event);
  });
  A.listen(document, 'keydown', event => {
    if (event.key !== 'Escape' || capture?.active || captureHidden) return;
    if (task) close();
    else {
      dismissedAt = timestamp(); captureIntent = null;
      entries.hide();
      if (!isTop) void A.send('CLOSE_PANEL', { at: timestamp() }).catch(() => {});
    }
  });
  A.listen(window, 'pagehide', () => { capture?.cancel(); close(); });
  const receive = (message, _sender, sendResponse) => {
    if (!A.alive() || !A.enabled) return;
    const reply = value => { if (A.alive()) { try { sendResponse(value); } catch (error) { A.runtimeError(error); } } };
    if (message.type === 'CAPTURE_SUPPORTED') { reply({ ok: isTop && document.contentType !== 'application/pdf' }); return; }
    if (message.type === 'STATUS_CHANGED') {
      const config = message.data;
      if (!config.enabled) entries.hide();
      if (task && !task.entryError && (task.state === 'error' || task.failedTarget) && A.errorRecovery(task.code, task.kind).settings &&
          config.enabled && config.configured && (task.code === 'DISABLED' || task.configRevision !== config.configRevision)) {
        task.state = 'configured'; task.error = ''; task.code = ''; task.localOptions = false;
        view.render(task);
      }
      reply({ ok: true }); return;
    }
    if (message.type === 'CAPTURE_VISIBILITY') { captureHidden = message.active; if (captureHidden) entries.hide(); reply({ ok: true }); return; }
    if (message.type === 'HIDE_ENTRY') { entries.claim(message.owner); reply({ ok: true }); return; }
    if (message.type === 'FRAME_GEOMETRY') {
      const geometry = A.frameGeometry(message.path);
      if (geometry) reply(geometry);
      return;
    }
    if (message.type === 'READ_IMAGE') { void entries.read(message.token, message.url).then(reply).catch(() => reply({ code: 'READ', error: '无法读取这张图片，请重试。' })); return true; }
    if (message.type === 'CONTEXT_IMAGE') { void entries.context(message.url).then(() => reply({ ok: true })).catch(error => reply({ ok: false, code: A.normalizeError(error).code, error: A.normalizeError(error).message })); return true; }
    if (!isTop) return;
    if (message.type === 'SOURCE_RESOLVE') { reply(task?.source.id === message.sourceId ? { url: task.source.url, token: task.source.token } : null); return; }
    if (message.type === 'CAPTURE_RESET') { captureIntent = null; captureHidden = false; capture?.cancel(); view.pause(false); if (task) view.notice('后台已重启，请重新框选。'); reply({ ok: true }); return; }
    if (message.type === 'ENTRY_ERROR') {
      if (message.expectedUrl !== location.href) { reply({ ok: false }); return; }
      const error = message.error || {};
      if ((error.requestId && seenEntryErrors.has(error.requestId)) ||
          (Number.isFinite(error.startedAt) && error.startedAt < Math.max(openedAt, dismissedAt, captureStartedAt))) {
        reply({ ok: true, suppressed: true }); return;
      }
      if (error.requestId) { seenEntryErrors.add(error.requestId); if (seenEntryErrors.size > 100) seenEntryErrors.delete(seenEntryErrors.values().next().value); }
      captureIntent = null; capture?.cancel(); invalidate(); entries.hide();
      task = { source: { kind: error.sourceKind }, kind: error.sourceKind, state: 'error', busy: false, translation: '', error: error.message, code: error.code, entryError: error, defaultLanguage: 'zh-CN' };
      openedAt = timestamp(); view.open(task); reply({ ok: true }); return;
    }
    if (message.type === 'DISMISS_PANEL') { dismiss(message.at); reply({ ok: true }); }
    if (message.type === 'CLOSE_PANEL') { dismiss(message.at, true); reply({ ok: true }); }
    if (message.type === 'OPEN_SOURCE') {
      if (Number.isFinite(message.startedAt) && message.startedAt < Math.max(openedAt, dismissedAt, captureStartedAt)) {
        reply({ ok: true, suppressed: true }); return;
      }
      void openSource(message.source, message.anchor).catch(showError); reply({ ok: true });
    }
    if (message.type === 'BEGIN_CAPTURE') { void beginCapture(); reply({ ok: true }); }
    if (message.type === 'CAPTURE_VERIFY') reply(capture.verify(message.nonce));
    if (message.type === 'ACCESS_FINISHED') {
      if (message.granted) { if (message.purpose === 'capture') { if (captureIntent && captureIntent === message.intent) void beginCapture(); } else if (task?.source.id === message.sourceId && task.id === message.intent) void run({ reread: true }).catch(showError); }
      reply({ ok: true });
    }
  };
  try {
    const messages = chrome.runtime.onMessage;
    messages.addListener(receive);
    A.onInvalidated(() => messages.removeListener(receive));
  } catch (error) { A.runtimeError(error); }
  return globalThis.__openTransAILoaded;
});
