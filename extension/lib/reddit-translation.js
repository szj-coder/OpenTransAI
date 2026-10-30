// Reddit keeps ownership of the source nodes, including slotted Shreddit content.
(() => {
  const initialize = () => {
  const A = globalThis.OpenTransAIPage, E = globalThis.OpenTransAIErrors;
  if (!A?.createInlineProgress || !E || A.createRedditTranslation) return;
  const HOSTS = ['reddit.com', 'www.reddit.com', 'new.reddit.com', 'old.reddit.com', 'sh.reddit.com'];
  const OWNER = 'shreddit-post, shreddit-comment, .thing.link, .thing.comment';
  const OWN = '[data-opentransai-reddit-entry], [data-opentransai-reddit-result]';
  const MEDIA = 'img, picture, video, audio, iframe, svg, canvas, object, embed, shreddit-gallery, shreddit-player, shreddit-embed';
  const CONTROLS = 'script, style, button, input, textarea, select, faceplate-screen-reader-content';
  const suppressed = new WeakSet();
  const ownerOf = node => node?.parentElement?.closest(OWNER);
  const owned = node => (node?.nodeType === 1 ? node : node?.parentElement)?.closest(OWN);
  function parts(owner) {
    const select = selector => [...owner.querySelectorAll(selector)].filter(node => ownerOf(node) === owner && !owned(node));
    if (owner.matches('shreddit-comment')) return select('[slot="comment"]');
    if (owner.matches('.thing')) return select('.entry a.title, .entry .usertext-body > .md');
    const title = select('[slot="title"]');
    const bodies = select('[slot="text-body"]');
    // Prefer the rich-text root; wrappers also contain expand buttons and loaders.
    const body = bodies.flatMap(node => {
      const rich = [...node.querySelectorAll('[property="schema:articleBody"], [id$="-post-rtjson-content"], .md')].filter(child => ownerOf(child) === owner);
      return rich.length ? rich : bodies.some(parent => parent !== node && parent.contains(node)) ? [] : [node];
    });
    const candidates = [...new Set([...title, ...body])];
    return candidates.filter(node => !candidates.some(parent => parent !== node && parent.contains(node)));
  }
  const identity = body => {
    const owner = ownerOf(body);
    return JSON.stringify([owner?.getAttribute('thingid') || owner?.getAttribute('data-fullname') || owner?.id,
      owner?.getAttribute('permalink'), body.matches('a.title, [slot="title"]') ? body.getAttribute('href') : '']);
  };
  const mediaOf = body => [...body.querySelectorAll(MEDIA)].filter(node => !owned(node) && ownerOf(node) === ownerOf(body));
  const sameMedia = record => { const nodes = mediaOf(record.body); return nodes.length === record.media.length && nodes.every((node, i) => node === record.media[i]); };
  function textOf(body) {
    const visit = (node, pre = false) => {
      if (node.nodeType === 3) return pre ? node.nodeValue : node.nodeValue.replace(/\s+/g, ' ');
      if (node.nodeType !== 1 || owned(node)) return '';
      if (node !== body && ((node.hidden && !suppressed.has(node)) || node.getAttribute('aria-hidden') === 'true')) return '';
      if (node.matches(MEDIA + ', ' + CONTROLS)) return '';
      if (node.tagName === 'BR') return '\n';
      const text = [...node.childNodes].map(child => visit(child, pre || node.tagName === 'PRE')).join('');
      if (node.tagName === 'LI') return `\n• ${text}\n`;
      return /^(P|DIV|H[1-6]|BLOCKQUOTE|PRE|UL|OL|TR|FIGURE|FIGCAPTION)$/.test(node.tagName) ? `\n${text}\n` : text;
    };
    return visit(body).replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }
  const typography = ['font-family', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'color'];
  let typographyBatch = null;
  const primeTypography = sources => {
    typographyBatch = new WeakMap();
    for (const source of sources.filter(Boolean)) if (!typographyBatch.has(source)) {
      const computed = getComputedStyle(source), values = Object.fromEntries(typography.map(name => [name, computed.getPropertyValue(name)]));
      typographyBatch.set(source, { getPropertyValue: name => values[name] });
    }
  };
  const copyTypography = (target, source) => {
    const computed = typographyBatch?.get(source) || getComputedStyle(source);
    for (const name of typography) target.style.setProperty(name, computed.getPropertyValue(name));
  };
  let instance, resumeFromHistory = false;
  A.listen(window, 'pageshow', event => {
    if (event.persisted && resumeFromHistory) { resumeFromHistory = false; A.createRedditTranslation(); }
  });
  A.createRedditTranslation = () => {
    if (instance || !A.alive()) return instance;
    let disposed = false, status = null, statusVersion = 0, timer = null, url = location.href;
    const records = new Map(), cache = new Map();
    const scan = A.createInlineScan(OWNER, schedule);
    const alive = record => !disposed && A.alive() && records.get(record.body) === record && record.body.isConnected &&
      ownerOf(record.body) === record.owner && identity(record.body) === record.identity;
    const remember = (key, value) => { cache.delete(key); cache.set(key, value); if (cache.size > 100) cache.delete(cache.keys().next().value); };
    function patchStyle(record, node, name, value) {
      if (!record.view.originalStyles.has(node)) record.view.originalStyles.set(node, { value: node.getAttribute('style') });
      const before = { node, name, value: node.style.getPropertyValue(name), priority: node.style.getPropertyPriority(name), hadStyle: node.hasAttribute('style') };
      node.style.setProperty(name, value, 'important');
      record.view.originalStyles.get(node).applied = node.getAttribute('style');
      before.applied = node.style.getPropertyValue(name); record.view.styles.push(before);
    }
    function suppress(record, node) {
      record.view.hidden.push({ node, value: node.getAttribute('hidden') }); suppressed.add(node);
      node.hidden = true; patchStyle(record, node, 'display', 'none');
    }
    function hideSourceText(record) {
      record.view = { styles: [], originalStyles: new Map(), hidden: [], wrappers: [] };
      if (!record.media.length) { suppress(record, record.body); return; }
      // Keep media and its native parents in place: srcset, lazy loading,
      // lightboxes and event handlers still belong to Reddit.
      const mask = node => {
        if (node.nodeType === 3) {
          if (!node.data.trim()) return;
          const wrapper = document.createElement('span'); node.before(wrapper); wrapper.append(node);
          record.view.wrappers.push(wrapper); suppress(record, wrapper); return;
        }
        if (node.nodeType !== 1 || node.hidden || node.getAttribute('aria-hidden') === 'true' || node.matches(MEDIA + ', ' + CONTROLS)) return;
        if (node !== record.body && !node.querySelector(MEDIA + ', ' + CONTROLS)) { suppress(record, node); return; }
        for (const child of [...node.childNodes]) mask(child);
      };
      mask(record.body);
      // Text previews may otherwise clip the retained images below the translation.
      for (let node = record.body; node && node !== record.owner; node = node.parentElement) {
        const computed = getComputedStyle(node);
        if (computed.maxHeight !== 'none') patchStyle(record, node, 'max-height', 'none');
        if (['hidden', 'clip', 'scroll', 'auto'].includes(computed.overflowY)) {
          patchStyle(record, node, 'overflow-x', 'visible'); patchStyle(record, node, 'overflow-y', 'visible');
        }
        if (computed.webkitLineClamp && computed.webkitLineClamp !== 'none') patchStyle(record, node, '-webkit-line-clamp', 'unset');
      }
    }
    function restore(record) {
      record.result?.remove(); record.result = null; record.textNode = null; record.state = 'idle';
      if (!record.view) return;
      for (const { node, value } of record.view.hidden) {
        suppressed.delete(node);
        if (node.getAttribute('hidden') === '') { if (value === null) node.removeAttribute('hidden'); else node.setAttribute('hidden', value); }
      }
      const restored = new Set();
      for (const [node, { value, applied }] of record.view.originalStyles) if (node.getAttribute('style') === applied) {
        if (value === null) node.removeAttribute('style'); else node.setAttribute('style', value);
        restored.add(node);
      }
      for (const { node, name, value, priority, applied, hadStyle } of [...record.view.styles].reverse()) {
        if (restored.has(node)) continue;
        if (node.style.getPropertyValue(name) === applied && node.style.getPropertyPriority(name) === 'important') {
          if (value) node.style.setProperty(name, value, priority); else node.style.removeProperty(name);
        }
        if (!hadStyle && !node.style.length) node.removeAttribute('style');
      }
      for (const wrapper of record.view.wrappers) if (wrapper.parentNode) wrapper.replaceWith(...wrapper.childNodes);
      record.view = null;
    }
    function cancel(record) {
      record.version++; record.busy = false;
      record.progress?.stop(); record.progress = null;
      clearInterval(record.heartbeat); clearInterval(record.watchdog);
      const port = record.port; record.port = null;
      if (port) { try { port.disconnect(); } catch (error) { A.runtimeError(error); } }
      const requestId = record.requestId; record.requestId = null;
      if (requestId && A.alive()) void A.send('CANCEL', { scope: 'reddit-post', taskId: record.taskId, requestId }).catch(() => {});
    }
    function remove(record) { cancel(record); restore(record); record.host.remove(); scan.unlink(record); records.delete(record.body); }
    function place(record) {
      // A sibling needs the same slot to remain visible in Shreddit's shadow layout.
      for (const node of [record.host, record.result].filter(Boolean)) {
        if (record.body.hasAttribute('slot')) node.setAttribute('slot', record.body.getAttribute('slot')); else node.removeAttribute('slot');
      }
      // Feed previews clip long bodies; keep the entry above the clipped text.
      if (record.result) {
        if (record.host.nextElementSibling !== record.result || record.result.nextElementSibling !== record.body) record.body.before(record.host, record.result);
      } else if (record.host.nextElementSibling !== record.body) record.body.before(record.host);
      copyTypography(record.host, record.body);
      record.host.style.fontSize = '12px'; record.host.style.fontWeight = '500'; record.host.style.lineHeight = '16px';
      record.host.style.color = getComputedStyle(record.owner).getPropertyValue('--color-primary') || 'light-dark(#006cbf, #8cbfff)';
      if (record.result) {
        copyTypography(record.result, record.body);
      }
    }
    function render(record) {
      if (!alive(record)) return;
      record.button.textContent = record.state === 'waiting' ? '取消翻译' : ['streaming', 'ready', 'incomplete'].includes(record.state) ? '显示原文' : record.state === 'error' ? '重试翻译' : 'AI 翻译';
      record.button.title = `OpenTransAI · ${record.button.textContent}`;
      record.button.setAttribute('aria-label', record.button.title);
      record.button.disabled = false;
      record.button.setAttribute('aria-busy', String(record.busy));
      record.button.setAttribute('aria-pressed', String(['streaming', 'ready', 'incomplete'].includes(record.state)));
      const notice = record.busy ? '翻译中…' : record.state === 'incomplete' ? `译文未完成 · ${record.error}` : record.error || '';
      if (record.notice.textContent !== notice) record.notice.textContent = notice;
      record.retry.hidden = record.state !== 'incomplete'; record.settings.hidden = !record.needsSettings;
      record.result?.setAttribute('aria-busy', String(record.busy));
      place(record);
    }
    function fail(record, error) {
      if (!alive(record)) return;
      record.progress?.flush(); cancel(record);
      if (!alive(record)) return;
      if (!record.result) restore(record);
      record.state = record.result ? 'incomplete' : 'error';
      const safe = E.normalizeError(error);
      record.error = safe.message; record.needsSettings = E.errorRecovery(safe.code, 'text').settings;
      render(record);
    }
    function show(record, translation) {
      if (!alive(record)) return;
      if (!record.result) {
        const result = document.createElement('div'); result.id = `opentransai-reddit-result-${record.taskId}`;
        result.dataset.opentransaiRedditResult = ''; result.style.cssText = 'white-space:pre-wrap;overflow-wrap:anywhere;pointer-events:auto;position:relative;z-index:1;';
        result.dir = 'auto'; result.setAttribute('role', 'region'); result.setAttribute('aria-label', 'OpenTransAI · 译文'); result.setAttribute('aria-live', 'off');
        record.textNode = document.createTextNode(''); result.append(record.textNode);
        result.addEventListener('click', event => { event.stopPropagation(); event.preventDefault(); });
        record.result = result;
        hideSourceText(record);
      }
      const node = record.textNode;
      if (translation.startsWith(node.data)) node.appendData(translation.slice(node.length)); else node.replaceData(0, node.length, translation);
      render(record);
    }
    async function toggle(record, retry = false) {
      if (!alive(record) || (retry && record.busy)) return;
      if (!retry && ['waiting', 'streaming', 'ready', 'incomplete'].includes(record.state)) { cancel(record); restore(record); record.error = ''; record.needsSettings = false; render(record); return; }
      const force = retry || record.state === 'error';
      cancel(record); restore(record); const version = record.version;
      const valid = () => alive(record) && record.version === version && textOf(record.body) === record.snapshot && sameMedia(record);
      record.state = 'waiting'; record.busy = true; record.error = ''; record.needsSettings = false; render(record);
      try {
        const current = await refreshStatus();
        if (!valid()) return;
        if (!current?.enabled) throw { code: 'DISABLED' };
        if (!current.configured) throw { code: 'CONFIG' };
        const text = textOf(record.body);
        if (!text) throw { code: 'FORMAT' };
        if (text.length > 12000) throw { code: 'LIMIT' };
        const key = JSON.stringify([record.identity, text, current.defaultLanguage, current.configRevision]);
        if (!force && cache.has(key)) { const value = cache.get(key); remember(key, value); record.busy = false; record.state = 'ready'; show(record, value); return; }
        const stream = A.connect({ name: 'translation' }); record.port = stream;
        record.requestId = A.uid(); const requestId = record.requestId;
        record.progress = A.createInlineProgress({ isCurrent: valid, render: text => { record.state = 'streaming'; show(record, text); } });
        let finished = false, activity = Date.now();
        stream.onMessage.addListener(message => {
          if (!valid() || finished || message.requestId !== requestId) return;
          activity = Date.now();
          if (message.type === 'PROGRESS') { record.progress.push(message.data?.translation); }
          else if (message.type === 'DONE') {
            finished = true;
            if (typeof message.data?.translation !== 'string' || !message.data.translation.trim() || message.data.translation.length > 100000) { fail(record, { code: 'FORMAT' }); return; }
            const translation = message.data.translation;
            record.progress.flush(translation); cancel(record);
            if (!alive(record)) return;
            remember(key, translation); record.state = 'ready'; show(record, translation);
          } else if (message.type === 'ERROR') { finished = true; fail(record, E.fromResponse(message)); }
        });
        stream.onDisconnect.addListener(() => {
          try { if (chrome.runtime?.lastError) A.runtimeError(chrome.runtime.lastError); } catch (error) { A.runtimeError(error); }
          if (valid() && !finished) fail(record, { code: 'CONNECTION' });
        });
        stream.postMessage({ type: 'TRANSLATE', scope: 'reddit-post', taskId: record.taskId, requestId, text, configRevision: current.configRevision, sourceKind: 'text' });
        if (!valid()) return;
        record.heartbeat = setInterval(() => { if (valid()) { try { stream.postMessage({ type: 'PING' }); } catch (error) { fail(record, A.runtimeError(error)); } } }, 20000);
        record.watchdog = setInterval(() => { if (valid() && Date.now() - activity >= 60000) fail(record, { code: 'TIMEOUT' }); }, 1000);
      } catch (error) { if (valid()) fail(record, error); }
    }
    function create(body) {
      const owner = ownerOf(body), snapshot = textOf(body);
      if (!owner || !snapshot || body.closest('[contenteditable="true"], textarea, form') || owned(body) || !scan.near(owner)) return;
      const taskId = A.uid(), host = document.createElement('span'); host.id = `opentransai-reddit-entry-${taskId}`; host.dataset.opentransaiRedditEntry = '';
      // Reddit's full-post-link covers static content. Put only our UI above it.
      host.style.cssText = 'display:block;width:fit-content;max-width:100%;margin-block:0;pointer-events:auto;position:relative;z-index:1;';
      const shadow = host.attachShadow({ mode: 'open' }), style = document.createElement('style');
      style.textContent = '*{box-sizing:border-box}span{display:inline-flex;align-items:baseline;gap:4px 8px;flex-wrap:wrap;max-width:100%;font:inherit;color:inherit}button{font:inherit;line-height:inherit;color:inherit;background:transparent;border:0;padding:0 2px;margin:0;cursor:pointer;text-align:start}button:hover{text-decoration:underline}button:focus-visible{outline:2px solid currentColor;outline-offset:-2px;border-radius:2px}button:disabled{cursor:wait;opacity:.65;text-decoration:none}[hidden]{display:none!important}.notice{opacity:.8}';
      const line = document.createElement('span'), button = document.createElement('button'), notice = document.createElement('span'), settings = document.createElement('button'), retry = document.createElement('button');
      button.type = settings.type = retry.type = 'button'; notice.className = 'notice'; notice.setAttribute('role', 'status'); notice.setAttribute('aria-atomic', 'true'); settings.textContent = '打开设置'; settings.hidden = true; retry.textContent = '重试翻译'; retry.hidden = true;
      line.append(button, notice, retry, settings); shadow.append(style, line);
      const record = { body, owner, identity: identity(body), snapshot, media: mediaOf(body), taskId, host, button, notice, settings, retry, state: 'idle', version: 0, busy: false };
      for (const type of ['click', 'pointerdown', 'mouseup', 'keydown']) host.addEventListener(type, event => { event.stopPropagation(); if (type === 'click') event.preventDefault(); });
      button.addEventListener('click', () => void toggle(record));
      retry.addEventListener('click', () => {
        const focused = shadow.activeElement === retry;
        void toggle(record, true);
        if (focused && alive(record)) button.focus({ preventScroll: true });
      });
      settings.addEventListener('click', () => { if (alive(record)) void A.send('OPEN_SETTINGS').catch(error => fail(record, error)); });
      records.set(body, record); scan.link(record); render(record);
    }
    function reconcile() {
      timer = null;
      if (disposed || !A.alive()) return;
      if (location.href !== url) { url = location.href; for (const record of [...records.values()]) remove(record); scan.add(document); }
      const { pending, affected } = scan.take(records);
      primeTypography([...affected].map(record => record.body));
      for (const record of affected) {
        if (!alive(record) || !status?.enabled || !parts(record.owner).includes(record.body)) { if (record.owner.isConnected) scan.add(record.owner); remove(record); continue; }
        const text = textOf(record.body);
        if (!text) { remove(record); continue; }
        if (text !== record.snapshot || !sameMedia(record)) { cancel(record); restore(record); record.snapshot = text; record.media = mediaOf(record.body); record.error = ''; record.needsSettings = false; render(record); }
        place(record);
      }
      typographyBatch = null;
      if (!status?.enabled) return;
      const owners = new Set();
      for (const root of pending) {
        if (root !== document && !root?.isConnected) continue;
        if (root.matches?.(OWNER)) owners.add(root);
        const parent = root.closest?.(OWNER); if (parent) owners.add(parent);
        for (const owner of root.querySelectorAll?.(OWNER) || []) owners.add(owner);
      }
      for (const owner of owners) for (const body of parts(owner)) if (!records.has(body)) create(body);
    }
    function schedule(root = document) { if (!disposed) { scan.add(root); if (timer === null) timer = setTimeout(reconcile, 40); } }
    function applyStatus(next) {
      const changed = status && (status.configRevision !== next.configRevision || status.defaultLanguage !== next.defaultLanguage || status.enabled !== next.enabled);
      status = next;
      if (changed) { cache.clear(); for (const record of [...records.values()]) remove(record); }
      schedule(); return status;
    }
    async function refreshStatus() {
      const version = ++statusVersion, next = await A.send('STATUS');
      if (disposed) return null;
      return version === statusVersion ? applyStatus(next) : status;
    }
    const observer = new MutationObserver(changes => {
      for (const change of changes) {
        if (owned(change.target)) continue;
        if (change.type === 'childList') {
          const nodes = [...change.addedNodes, ...change.removedNodes];
          if (nodes.every(node => owned(node)) && !nodes.some(node => node.nodeType === 1 && node.matches('[data-opentransai-reddit-entry]'))) continue;
        }
        const target = change.target.nodeType === 1 ? change.target : change.target.parentElement;
        if (change.type === 'childList') {
          const owner = target?.closest?.(OWNER); if (owner) schedule(owner);
          for (const node of [...change.addedNodes, ...change.removedNodes]) if (node.nodeType === 1 && !owned(node)) schedule(node);
        } else schedule(target);
      }
    });
    observer.observe(document, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['lang', 'href', 'id', 'slot', 'thingid', 'permalink', 'data-fullname'] });
    const themeObserver = new MutationObserver(() => schedule());
    for (const node of [document.documentElement, document.body]) if (node) themeObserver.observe(node, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] });
    const receive = message => { if (!disposed && A.alive() && message.type === 'STATUS_CHANGED') { statusVersion++; applyStatus(message.data); } };
    const focus = () => { if (!disposed && A.alive()) void refreshStatus().catch(() => {}); };
    const navigate = () => schedule();
    const visibility = () => { if (!document.hidden) focus(); };
    const pagehide = event => { dispose(); resumeFromHistory = event.persisted && A.alive(); };
    function dispose() {
      resumeFromHistory = false;
      if (disposed) return; disposed = true; statusVersion++;
      observer.disconnect(); themeObserver.disconnect(); clearTimeout(timer);
      for (const record of [...records.values()]) remove(record);
      cache.clear(); scan.clear();
      try { chrome.runtime.onMessage.removeListener(receive); } catch { /* Runtime may already be gone. */ }
      window.removeEventListener('focus', focus); window.removeEventListener('popstate', navigate); window.removeEventListener('pagehide', pagehide);
      document.removeEventListener('visibilitychange', visibility); instance = null;
    }
    instance = { dispose }; A.onInvalidated(dispose);
    try { chrome.runtime.onMessage.addListener(receive); } catch (error) { A.runtimeError(error); dispose(); return instance; }
    window.addEventListener('focus', focus); window.addEventListener('popstate', navigate); window.addEventListener('pagehide', pagehide);
    document.addEventListener('visibilitychange', visibility);
    void refreshStatus().catch(() => {}); return instance;
  };
  if (window === window.top && location.protocol === 'https:' && HOSTS.includes(location.hostname)) A.createRedditTranslation();
  };
  if (globalThis.OpenTransAIPage) initialize(); else globalThis.OpenTransAIBoot.wait(initialize);
})();
