// X owns the original DOM. Keep its nodes intact and render only our own siblings.
(() => {
  const initialize = () => {
  const A = globalThis.OpenTransAIPage, E = globalThis.OpenTransAIErrors;
  if (!A?.createInlineProgress || !E || A.createXTranslation) return;
  const HOSTS = ['x.com', 'www.x.com', 'mobile.x.com', 'twitter.com', 'www.twitter.com', 'mobile.twitter.com'];
  const TEXT = '[data-testid="tweetText"]';
  const OWNER = 'article[data-testid="tweet"], [data-testid="quoteTweet"], [role="link"]';
  const OWN = '[data-opentransai-x-entry], [data-opentransai-x-result], [data-opentransai-x-style]';
  const originalLabel = /^(显示原文|查看原文|顯示原文|檢視原文|show original|原文を表示|原文を見る|원문 보기|mostrar original|voir l[’']original|afficher l[’']original|original anzeigen|mostrar original|mostra originale|показать оригинал)$/i;
  const translateLabel = /^(显示翻译|查看翻译|翻译帖子|翻译推文|翻譯貼文|顯示翻譯|show translation|translate (?:post|tweet)|翻訳を表示|ポストを翻訳|ツイートを翻訳|번역 보기|게시물 번역|traducir (?:post|publicación)|mostrar traducción|voir la traduction|traduire le post|übersetzung anzeigen|post übersetzen|mostrar tradução|traduzir post|mostra traduzione|показать перевод)$/i;
  const ownerOf = node => node?.parentElement?.closest(OWNER);
  const owned = node => (node?.nodeType === 1 ? node : node?.parentElement)?.closest(OWN);
  const label = node => {
    const labels = [node?.getAttribute('aria-label'), node?.textContent].filter(Boolean).map(text => text.trim());
    return labels.find(text => originalLabel.test(text) || translateLabel.test(text)) || labels[0] || '';
  };
  const textReference = node => [...node.querySelectorAll('*')].findLast(child => child.textContent.trim() && child.textContent.trim() === node.textContent.trim()) || node;
  const typography = ['font-family', 'font-size', 'font-weight', 'font-style', 'font-stretch', 'font-variant', 'line-height', 'letter-spacing', 'text-transform', 'color'];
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
  const nativeAction = node => node && !owned(node) && (originalLabel.test(label(node)) || translateLabel.test(label(node)) || node.getAttribute('data-testid') === 'translateTweet');
  function nativeFor(body) {
    const owner = ownerOf(body);
    if (!owner) return null;
    // Search the smallest shared ancestor, excluding controls belonging to a quote.
    for (let parent = body.parentElement; parent; parent = parent.parentElement) {
      const found = [...parent.querySelectorAll('button, [role="button"]')].find(node => ownerOf(node) === owner && nativeAction(node));
      if (found) return found;
      if (parent === owner) break;
    }
    return null;
  }
  function attributionFor(body) {
    // Quoted posts use a passive source-language row instead of a translation button.
    let row = body.previousElementSibling;
    while (row && owned(row)) row = row.previousElementSibling;
    if (!row || ownerOf(row) !== ownerOf(body) || !row.querySelector('svg[aria-hidden="true"]') || row.querySelector(`${TEXT},time,button,[role="button"]`)) return null;
    return [...row.querySelectorAll('span')].some(node => /^(?:翻译自|翻譯自|translated from)\s*\S/i.test(node.textContent.trim())) ? row : null;
  }
  function identity(body) {
    const owner = ownerOf(body);
    return [...(owner?.querySelectorAll('a[href*="/status/"]') || [])].find(link => ownerOf(link) === owner)?.getAttribute('href') || '';
  }
  function textOf(body) {
    const visit = node => {
      if (node.nodeType === 3) return node.nodeValue;
      if (node.nodeType !== 1 || owned(node)) return '';
      if (node.tagName === 'BR') return '\n';
      if (node.tagName === 'IMG') return node.getAttribute('alt') || '';
      if (node !== body && (node.hidden || node.getAttribute('aria-hidden') === 'true')) return '';
      return [...node.childNodes].map(visit).join('');
    };
    return visit(body).trim();
  }
  let instance, resumeFromHistory = false;
  A.listen(window, 'pageshow', event => {
    if (event.persisted && resumeFromHistory) { resumeFromHistory = false; A.createXTranslation(); }
  });
  A.createXTranslation = () => {
    if (instance || !A.alive()) return instance;
    let disposed = false, status = null, statusVersion = 0, timer = null, nativeReference = null, url = location.href;
    const records = new Map(), cache = new Map();
    const scan = A.createInlineScan(OWNER, schedule);
    const linkStyle = document.createElement('style'); linkStyle.dataset.opentransaiXStyle = '';
    linkStyle.textContent = '[data-opentransai-x-result] a[data-opentransai-x-mention]:hover,[data-opentransai-x-result] a[data-opentransai-x-mention]:focus-visible{text-decoration:underline!important}';
    (document.head || document.documentElement).append(linkStyle);
    const remember = (key, value) => { cache.delete(key); cache.set(key, value); if (cache.size > 100) cache.delete(cache.keys().next().value); };
    const alive = record => !disposed && A.alive() && records.get(record.body) === record && record.body.isConnected && ownerOf(record.body) === record.owner && identity(record.body) === record.identity;
    function restore(record) {
      record.result?.remove(); record.result = null; record.textNode = null; record.mentionLinks = []; record.state = 'idle';
      if (record.savedDisplay) {
        const { value, priority, hidden } = record.savedDisplay;
        if (record.body.style.getPropertyValue('display') === 'none' && record.body.style.getPropertyPriority('display') === 'important') {
          if (value) record.body.style.setProperty('display', value, priority); else record.body.style.removeProperty('display');
        }
        record.body.hidden = hidden; record.savedDisplay = null;
      }
    }
    function cancel(record) {
      record.version++; record.busy = false;
      record.progress?.stop(); record.progress = null;
      clearInterval(record.heartbeat); clearInterval(record.watchdog);
      const port = record.port; record.port = null;
      if (port) { try { port.disconnect(); } catch (error) { A.runtimeError(error); } }
      const requestId = record.requestId; record.requestId = null;
      if (requestId && A.alive()) void A.send('CANCEL', { scope: 'x-post', taskId: record.taskId, requestId }).catch(() => {});
    }
    function restoreRow(record) {
      if (record.row) {
        for (const [name, value, priority] of record.row.saved) {
          // Only restore properties still carrying the value installed by us.
          if (record.row.node.style.getPropertyValue(name) === record.row.applied[name]) {
            if (value) record.row.node.style.setProperty(name, value, priority); else record.row.node.style.removeProperty(name);
          }
        }
        record.row = null;
      }
    }
    function remove(record) {
      cancel(record); restore(record); record.host.remove();
      record.owner.removeEventListener('click', record.onNative, true);
      restoreRow(record);
      scan.unlink(record); records.delete(record.body);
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
      record.retry.hidden = record.state !== 'incomplete';
      record.settings.hidden = !record.needsSettings;
      record.result?.setAttribute('aria-busy', String(record.busy));
      record.host.hidden = !status?.enabled;
      place(record);
    }
    function fail(record, error) {
      if (!alive(record)) return;
      record.progress?.flush(); cancel(record);
      if (!alive(record)) return;
      if (!record.result) restore(record);
      record.state = record.result ? 'incomplete' : 'error';
      const safe = E.normalizeError(error);
      record.error = error?.code === 'X_ORIGINAL' ? '未能取得帖子原文，请先点击 X 的“显示原文”后重试。' : safe.message;
      record.needsSettings = E.errorRecovery(safe.code, 'text').settings;
      render(record);
    }
    function appendTranslation(record, result, translation) {
      const mentions = new Map();
      for (const source of record.body.querySelectorAll('a[href]')) {
        const handle = source.textContent.trim();
        if (!/^@[A-Za-z0-9_]{1,15}$/.test(handle)) continue;
        try {
          const url = new URL(source.href);
          if (url.protocol === 'https:' && HOSTS.includes(url.hostname) && url.pathname.replace(/\/$/, '').toLowerCase() === '/' + handle.slice(1).toLowerCase()) mentions.set(handle.toLowerCase(), source);
        } catch { /* Only reuse actual X profile links found in this body. */ }
      }
      let offset = 0;
      for (const match of translation.matchAll(/@[A-Za-z0-9_]+/g)) {
        const source = mentions.get(match[0].toLowerCase());
        if (!source || /[A-Za-z0-9_@]/.test(translation[match.index - 1] || '')) continue;
        result.append(document.createTextNode(translation.slice(offset, match.index)));
        const link = document.createElement('a'); link.dataset.opentransaiXMention = ''; link.href = source.href;
        link.textContent = match[0]; link.dir = source.dir || 'auto';
        if (source.target === '_blank') { link.target = '_blank'; link.rel = 'noopener noreferrer'; }
        copyTypography(link, textReference(source)); link.style.textDecoration = 'none'; link.style.cursor = 'pointer';
        result.append(link); record.mentionLinks.push({ link, source }); offset = match.index + match[0].length;
      }
      result.append(document.createTextNode(translation.slice(offset)));
    }
    function show(record, translation, final = false) {
      if (!alive(record)) return;
      if (!record.result) {
        const result = document.createElement('div'); result.id = `opentransai-x-result-${record.taskId}`; result.dataset.opentransaiXResult = '';
        result.style.cssText = 'white-space:pre-wrap;overflow-wrap:anywhere;';
        result.dir = 'auto'; result.setAttribute('role', 'region'); result.setAttribute('aria-label', 'OpenTransAI · 译文'); result.setAttribute('aria-live', 'off');
        record.textNode = document.createTextNode(''); result.append(record.textNode); record.mentionLinks = [];
        result.addEventListener('click', event => event.stopPropagation());
        record.body.after(result); record.result = result;
        record.savedDisplay = { value: record.body.style.getPropertyValue('display'), priority: record.body.style.getPropertyPriority('display'), hidden: record.body.hidden };
        record.body.hidden = true; record.body.style.setProperty('display', 'none', 'important');
      }
      if (final) {
        record.result.replaceChildren(); record.mentionLinks = []; record.textNode = null;
        appendTranslation(record, record.result, translation);
      } else {
        const node = record.textNode;
        if (translation.startsWith(node.data)) node.appendData(translation.slice(node.length)); else node.replaceData(0, node.length, translation);
      }
      render(record);
    }
    function place(record) {
      // X may briefly clear a control's label while updating it. Keep the known
      // control as the anchor until it leaves this post instead of jumping above it.
      const detected = nativeFor(record.body);
      if (detected) nativeReference = detected;
      const native = detected || (record.native?.isConnected && ownerOf(record.native) === record.owner ? record.native : null);
      record.native = native;
      const attribution = native ? null : attributionFor(record.body);
      const parent = native?.parentElement || attribution;
      const compactRow = parent && !parent.contains(record.body) && parent.querySelectorAll('button,[role="button"]').length <= 3 && !parent.querySelector(`${TEXT},time`);
      if (record.row && (!compactRow || record.row.node !== parent)) restoreRow(record);
      if (native || attribution) {
        // Keep X's translation button and settings gear together, ahead of our entry.
        const anchor = compactRow ? [...parent.children].findLast(node => !owned(node)) : native;
        if (anchor.nextElementSibling !== record.host) anchor.after(record.host);
        if (compactRow && !record.row) {
          const applied = { display: 'flex', 'flex-direction': 'row', 'flex-wrap': 'wrap', 'align-items': 'center' };
          record.row = { node: parent, applied, saved: Object.keys(applied).map(name => [name, parent.style.getPropertyValue(name), parent.style.getPropertyPriority(name)]) };
          for (const [name, value] of Object.entries(applied)) parent.style.setProperty(name, value);
        }
        record.host.style.marginInlineStart = '8px';
      } else {
        if (record.host.nextElementSibling !== record.body) record.body.before(record.host);
        record.host.style.marginInlineStart = '0';
      }
      // The host is the row's flex item; match X's negative margin here so the
      // button and its text stay level with the native 22px translation control.
      record.host.style.marginTop = native ? '-3px' : '0';
      // X sets the actionable label color on nested spans, not on the gray button.
      const reference = native || attribution || nativeReference;
      copyTypography(record.host, reference ? textReference(reference) : record.body);
      if (attribution) record.host.style.color = nativeReference ? getComputedStyle(textReference(nativeReference)).color : '#1d9bf0';
      if (!reference) {
        record.host.style.fontSize = '13px'; record.host.style.lineHeight = '16px'; record.host.style.fontWeight = '400'; record.host.style.color = '#1d9bf0';
      }
      if (record.result) {
        copyTypography(record.result, record.body);
        for (const { link, source } of record.mentionLinks) copyTypography(link, textReference(source));
      }
    }
    async function original(record, version) {
      let native = nativeFor(record.body);
      if (!native || translateLabel.test(label(native))) return textOf(record.body);
      // A known translation control with an unknown state is not proof of original text.
      if (!originalLabel.test(label(native))) throw { code: 'X_ORIGINAL' };
      const before = textOf(record.body), beforeLang = record.body.lang;
      record.acquiring = true;
      try {
        native.click();
        const deadline = Date.now() + 5000;
        let previous = null;
        while (Date.now() < deadline) {
          await new Promise(resolve => setTimeout(resolve, 50));
          if (disposed || !A.alive() || record.version !== version || !record.owner.isConnected) throw { code: 'CANCELLED' };
          if (!record.body.isConnected) {
            const next = [...record.owner.querySelectorAll(TEXT)].find(node => ownerOf(node) === record.owner && identity(node) === record.identity);
            if (!next) continue;
            records.delete(record.body); record.body = next; records.set(next, record);
          }
          if (identity(record.body) !== record.identity) throw { code: 'CANCELLED' };
          native = nativeFor(record.body);
          const text = textOf(record.body);
          if (native && !originalLabel.test(label(native)) && text && (text !== before || record.body.lang !== beforeLang)) {
            if (previous === text) { record.snapshot = text; return text; }
            previous = text;
          } else previous = null;
        }
        throw { code: 'X_ORIGINAL' };
      } finally { record.acquiring = false; schedule(record.owner); }
    }
    async function toggle(record, retry = false) {
      if (!alive(record) || (retry && record.busy)) return;
      if (!retry && ['waiting', 'streaming', 'ready', 'incomplete'].includes(record.state)) { cancel(record); restore(record); record.error = ''; record.needsSettings = false; render(record); return; }
      const force = retry || record.state === 'error';
      cancel(record); restore(record); const version = record.version;
      const valid = () => alive(record) && version === record.version && (record.acquiring || textOf(record.body) === record.snapshot);
      record.state = 'waiting'; record.busy = true; record.error = ''; record.needsSettings = false; render(record);
      try {
        const current = await refreshStatus();
        if (!valid()) return;
        if (!current?.enabled) throw { code: 'DISABLED' };
        if (!current.configured) throw { code: 'CONFIG' };
        const text = await original(record, version);
        if (!valid()) return;
        if (!text) throw { code: 'FORMAT' };
        if (text.length > 12000) throw { code: 'LIMIT' };
        record.snapshot = text;
        const key = JSON.stringify([record.identity, text, current.defaultLanguage, current.configRevision]);
        if (!force && cache.has(key)) { const value = cache.get(key); remember(key, value); record.busy = false; record.state = 'ready'; show(record, value, true); return; }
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
            remember(key, translation); record.state = 'ready'; show(record, translation, true);
          } else if (message.type === 'ERROR') { finished = true; fail(record, E.fromResponse(message)); }
        });
        stream.onDisconnect.addListener(() => {
          try { if (chrome.runtime?.lastError) A.runtimeError(chrome.runtime.lastError); } catch (error) { A.runtimeError(error); }
          if (valid() && !finished) fail(record, { code: 'CONNECTION' });
        });
        stream.postMessage({ type: 'TRANSLATE', scope: 'x-post', taskId: record.taskId, requestId, text, configRevision: current.configRevision, sourceKind: 'text' });
        if (!valid()) return;
        record.heartbeat = setInterval(() => { if (valid()) { try { stream.postMessage({ type: 'PING' }); } catch (error) { fail(record, A.runtimeError(error)); } } }, 20000);
        record.watchdog = setInterval(() => { if (valid() && Date.now() - activity >= 60000) fail(record, { code: 'TIMEOUT' }); }, 1000);
      } catch (error) { if (valid()) fail(record, error); }
    }
    function create(body) {
      const owner = ownerOf(body);
      if (!owner || !textOf(body) || owned(body) || !scan.near(owner)) return;
      // Native show-original may replace the body before the awaiting task rebinds it.
      if ([...records.values()].some(record => record.acquiring && record.owner === owner && record.identity === identity(body))) return;
      const taskId = A.uid(), host = document.createElement('span'); host.id = `opentransai-x-entry-${taskId}`; host.dataset.opentransaiXEntry = '';
      host.style.cssText = 'display:inline-flex;vertical-align:baseline;max-width:100%;';
      const shadow = host.attachShadow({ mode: 'open' }), style = document.createElement('style');
      style.textContent = '*{box-sizing:border-box}span{display:inline-flex;align-items:center;gap:4px 8px;flex-wrap:wrap;max-width:100%;font:inherit;color:inherit;letter-spacing:inherit;text-transform:inherit}button{display:inline-flex;align-items:center;justify-content:center;min-height:22px;font:inherit;line-height:inherit;color:inherit;letter-spacing:inherit;text-transform:inherit;background:transparent;border:1px solid transparent;border-radius:9999px;padding:0 4px;margin:0;cursor:pointer;text-align:start;text-decoration:none;transition:background-color .2s,box-shadow .2s}button:hover{background-color:rgba(29,155,240,.1);text-decoration:none}button:focus-visible{outline:2px solid currentColor;outline-offset:2px}button:disabled{cursor:wait;opacity:.65;text-decoration:none}[hidden]{display:none!important}.notice{color:inherit;opacity:.8;font-size:12px}';
      const line = document.createElement('span'), button = document.createElement('button'), notice = document.createElement('span'), settings = document.createElement('button'), retry = document.createElement('button');
      button.type = settings.type = retry.type = 'button'; notice.className = 'notice'; notice.setAttribute('role', 'status'); notice.setAttribute('aria-atomic', 'true'); settings.textContent = '打开设置'; settings.hidden = true; retry.textContent = '重试翻译'; retry.hidden = true;
      line.append(button, notice, retry, settings); shadow.append(style, line);
      const record = { body, owner, identity: identity(body), taskId, host, button, notice, settings, retry, state: 'idle', snapshot: textOf(body), version: 0, busy: false };
      for (const type of ['click', 'pointerdown', 'mouseup', 'keydown']) host.addEventListener(type, event => event.stopPropagation());
      button.addEventListener('click', () => void toggle(record));
      retry.addEventListener('click', () => {
        const focused = shadow.activeElement === retry;
        void toggle(record, true);
        if (focused && alive(record)) button.focus({ preventScroll: true });
      });
      settings.addEventListener('click', () => { if (alive(record)) void A.send('OPEN_SETTINGS').catch(error => fail(record, error)); });
      record.onNative = event => {
        const target = event.target?.closest?.('button,[role="button"]');
        if (!record.acquiring && target && target === nativeFor(record.body)) { cancel(record); restore(record); record.error = ''; record.needsSettings = false; render(record); }
      };
      owner.addEventListener('click', record.onNative, true); records.set(body, record); scan.link(record); render(record);
    }
    function reconcile() {
      timer = null;
      if (disposed || !A.alive()) return;
      if (!nativeReference?.isConnected) nativeReference = null;
      if (location.href !== url) { url = location.href; for (const record of [...records.values()]) remove(record); scan.add(document); }
      const { pending, affected } = scan.take(records);
      primeTypography([...affected].flatMap(record => [record.body, nativeFor(record.body)].filter(Boolean).map(node => node === record.body ? node : textReference(node))));
      for (const record of affected) {
        if (record.acquiring && record.owner.isConnected) continue;
        if (!record.body.isConnected || !record.owner.isConnected || ownerOf(record.body) !== record.owner || identity(record.body) !== record.identity || !status?.enabled) { if (record.body.isConnected) scan.add(record.body); remove(record); continue; }
        const text = textOf(record.body);
        if (text !== record.snapshot) { cancel(record); restore(record); record.snapshot = text; record.error = ''; record.needsSettings = false; render(record); }
        if (!text) { remove(record); continue; }
        place(record);
      }
      typographyBatch = null;
      if (!status?.enabled) return;
      for (const root of pending) {
        if (root !== document && !root.isConnected) continue;
        const bodies = [...(root.querySelectorAll?.(TEXT) || [])]; if (root.matches?.(TEXT)) bodies.unshift(root);
        for (const body of bodies) if (!records.has(body)) create(body);
      }
    }
    function schedule(root = document) {
      if (disposed) return;
      scan.add(root);
      if (timer === null) timer = setTimeout(reconcile, 40);
    }
    function applyStatus(next) {
      const changed = status && (status.configRevision !== next.configRevision || status.defaultLanguage !== next.defaultLanguage || status.enabled !== next.enabled);
      status = next;
      if (changed) { cache.clear(); for (const record of [...records.values()]) remove(record); }
      schedule();
      return status;
    }
    async function refreshStatus() {
      const version = ++statusVersion;
      const next = await A.send('STATUS');
      if (disposed) return null;
      return version === statusVersion ? applyStatus(next) : status;
    }
    const observer = new MutationObserver(changes => {
      for (const change of changes) {
        if (owned(change.target)) continue;
        if (change.type === 'childList') {
          const nodes = [...change.addedNodes, ...change.removedNodes];
          // Ignore our result rendering, but repair entry moves/removals by X.
          if (nodes.every(node => owned(node)) && !nodes.some(node => node.nodeType === 1 && node.matches('[data-opentransai-x-entry]'))) continue;
        }
        const target = change.target.nodeType === 1 ? change.target : change.target.parentElement;
        if (change.type === 'childList') {
          const owner = target?.closest?.(OWNER); if (owner) schedule(owner);
          for (const node of [...change.addedNodes, ...change.removedNodes]) if (node.nodeType === 1 && !owned(node)) schedule(node);
        } else schedule(target);
      }
    });
    observer.observe(document, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['lang', 'href', 'data-testid', 'aria-label'] });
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
      linkStyle.remove();
      cache.clear(); scan.clear();
      try { chrome.runtime.onMessage.removeListener(receive); } catch { /* Runtime may already be gone. */ }
      window.removeEventListener('focus', focus); window.removeEventListener('popstate', navigate); window.removeEventListener('pagehide', pagehide);
      document.removeEventListener('visibilitychange', visibility); instance = null;
    }
    instance = { dispose }; A.onInvalidated(dispose);
    try { chrome.runtime.onMessage.addListener(receive); } catch (error) { A.runtimeError(error); dispose(); return instance; }
    window.addEventListener('focus', focus); window.addEventListener('popstate', navigate); window.addEventListener('pagehide', pagehide);
    document.addEventListener('visibilitychange', visibility);
    void refreshStatus().catch(() => {});
    return instance;
  };
  if (window === window.top && location.protocol === 'https:' && HOSTS.includes(location.hostname)) A.createXTranslation();
  };
  if (globalThis.OpenTransAIPage) initialize(); else globalThis.OpenTransAIBoot.wait(initialize);
})();
