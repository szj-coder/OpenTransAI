(() => {
  if (globalThis.OpenTransAIPage) return;
  const A = globalThis.OpenTransAIPage = {};
  const E = globalThis.OpenTransAIErrors;
  A.normalizeError = E.normalizeError; A.errorRecovery = E.errorRecovery; A.errorFromResponse = E.fromResponse;
  // Reloading/disabling the extension leaves already-injected page listeners alive.
  // Retire that lifetime once; never reconnect an old page script to a new worker.
  let retired = false;
  const cleanup = new Set();
  const contextError = () => E.toError({ code: 'EXTENSION_CONTEXT' });
  const retire = () => {
    if (retired) return;
    retired = true;
    globalThis.OpenTransAIBoot?.stop();
    for (const dispose of cleanup) { try { dispose(); } catch { /* A dead runtime must not prevent remaining local cleanup. */ } }
    cleanup.clear();
  };
  A.alive = () => {
    if (retired) return false;
    try { if (globalThis.chrome?.runtime?.id) return true; } catch { /* Runtime access itself can fail during teardown. */ }
    retire(); return false;
  };
  A.onInvalidated = dispose => { if (retired) dispose(); else cleanup.add(dispose); };
  A.runtimeError = error => {
    if (/extension context invalidated/i.test(error?.message || '')) retire();
    return A.alive() ? E.toError(error, 'CONNECTION') : contextError();
  };
  A.getURL = path => {
    if (!A.alive()) return '';
    try { return chrome.runtime.getURL(path); } catch (error) { A.runtimeError(error); return ''; }
  };
  A.connect = options => {
    if (!A.alive()) throw contextError();
    try { return chrome.runtime.connect(options); } catch (error) { throw A.runtimeError(error); }
  };
  A.listen = (target, type, listener, options) => {
    if (!target || !A.alive()) return;
    const guarded = event => { if (A.alive() && A.enabled !== false) return listener(event); };
    target.addEventListener(type, guarded, options);
    A.onInvalidated(() => target.removeEventListener(type, guarded, options));
  };
  A.isExtensionNode = node => {
    // Event paths include Window, whose named `id` property can be an element;
    // form controls can likewise shadow their form's id property.
    const id = node?.id;
    return typeof id === 'string' && id.startsWith('opentransai-');
  };
  A.uid = () => crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('');
  A.languages = { 'zh-CN': '简体中文', 'zh-TW': '繁體中文', en: 'English', ja: '日本語', ko: '한국어', fr: 'Français', de: 'Deutsch', es: 'Español', pt: 'Português', it: 'Italiano', ru: 'Русский', ar: 'العربية', hi: 'हिन्दी', th: 'ไทย', vi: 'Tiếng Việt', id: 'Bahasa Indonesia' };
  A.label = code => {
    if (!code) return '自动检测';
    if (code === 'mul') return '多语言';
    if (code === 'und') return '未知语言';
    if (A.languages[code]) return A.languages[code];
    try { return new Intl.DisplayNames(['zh-CN'], { type: 'language' }).of(code); } catch { return code; }
  };
  A.el = (tag, className = '', text) => {
    const node = document.createElement(tag); node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  A.lineIcon = pathData => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    for (const [name, value] of Object.entries({ viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false' })) svg.setAttribute(name, value);
    const path = document.createElementNS(svg.namespaceURI, 'path');
    path.setAttribute('d', pathData); svg.append(path);
    return svg;
  };
  A.captureIcon = 'M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m8 0h3a2 2 0 0 0 2-2v-3M8 8.5v-1h8v1m-4-1v9m-2.25 0h4.5';
  A.button = (text, action, handler) => {
    const button = A.el('button', action, text); button.type = 'button'; button.dataset.action = action;
    A.listen(button, 'click', handler); return button;
  };
  A.send = async (type, payload = {}) => {
    if (!A.alive()) throw contextError();
    let response;
    try { response = await chrome.runtime.sendMessage({ type, ...payload }); }
    catch (error) { throw A.runtimeError(error); }
    if (!A.alive()) throw contextError();
    if (!response?.ok) throw E.fromResponse(response);
    return response.data;
  };
  // Before opt-in, only ask the worker for a boolean status. Do not inspect
  // selections, posts or images. A newer broadcast beats an in-flight reply.
  const starts = new Map();
  let version = 0;
  const enable = value => {
    if (!A.alive() || A.enabled === value) return;
    A.enabled = value;
    for (const [start, stop] of starts) {
      if (value) starts.set(start, start());
      else stop?.();
    }
  };
  const refresh = () => {
    const id = ++version;
    void A.send('STATUS').then(status => {
      if (id === version) enable(status?.enabled === true);
    }).catch(() => { if (id === version) enable(false); });
  };
  A.whenEnabled = start => {
    if (!A.alive()) return;
    if (!starts.size) {
      const receive = message => {
        if (message?.type === 'STATUS_CHANGED') { version++; enable(message.data?.enabled === true); }
      };
      const suspend = event => { if (event.persisted) { version++; enable(false); } };
      const resume = event => { if (event.persisted) refresh(); };
      try { chrome.runtime.onMessage.addListener(receive); } catch (error) { A.runtimeError(error); return; }
      window.addEventListener('pagehide', suspend);
      window.addEventListener('pageshow', resume);
      A.onInvalidated(() => {
        starts.clear();
        window.removeEventListener('pagehide', suspend);
        window.removeEventListener('pageshow', resume);
        chrome.runtime?.onMessage.removeListener(receive);
      });
      A.enabled = false;
      refresh();
    }
    starts.set(start, A.enabled ? start() : undefined);
  };
  A.viewport = () => {
    const v = window.visualViewport;
    const captureWidth = (v?.width || innerWidth) + (v ? Math.max(0, innerWidth - document.documentElement.clientWidth) / (v.scale || 1) : 0);
    const captureHeight = (v?.height || innerHeight) + (v ? Math.max(0, innerHeight - document.documentElement.clientHeight) / (v.scale || 1) : 0);
    return { left: v?.offsetLeft || 0, top: v?.offsetTop || 0, width: Math.min(document.documentElement.clientWidth || innerWidth, v?.width || innerWidth), height: v?.height || innerHeight, scale: v?.scale || 1, captureWidth, captureHeight, scrollX, scrollY };
  };
  // Indexed WindowProxy references work across origins without reading a
  // foreign document. Only collect a path on an explicit translation request.
  A.framePath = () => {
    const path = [];
    try {
      for (let child = window; child !== window.top; child = child.parent) {
        const parent = child.parent;
        if (!parent || child === parent) return null;
        let index = 0;
        while (index < parent.length && parent[index] !== child) index++;
        if (index === parent.length) return null;
        path.unshift(index);
      }
      return path;
    } catch { return null; } // Frame detached or navigated.
  };
  // Only the direct parent can measure the frame's content origin. No page
  // messages, selected text or image data are involved in this lookup.
  A.frameGeometry = path => {
    let parent = window.top;
    for (let i = 0; i < path.length - 1; i++) parent = parent?.[path[i]];
    if (parent !== window) return;
    const child = window[path.at(-1)];
    if (!child) return;
    let frame = document.activeElement;
    while (frame?.shadowRoot?.activeElement) frame = frame.shadowRoot.activeElement;
    if (frame?.contentWindow !== child) frame = Array.from(document.querySelectorAll('iframe,frame')).find(node => node.contentWindow === child);
    if (!frame?.offsetWidth || !frame.offsetHeight) return;
    const rect = frame.getBoundingClientRect(), css = getComputedStyle(frame);
    const scaleX = rect.width / frame.offsetWidth, scaleY = rect.height / frame.offsetHeight;
    return {
      left: rect.left + (frame.clientLeft + parseFloat(css.paddingLeft)) * scaleX,
      top: rect.top + (frame.clientTop + parseFloat(css.paddingTop)) * scaleY,
      scaleX, scaleY,
    };
  };
  A.layer = (id, css) => {
    const host = A.el('div'); host.id = id; host.hidden = true; host.setAttribute('popover', 'manual');
    host.style.cssText = 'all:initial!important;position:fixed!important;inset:auto!important;margin:0!important;padding:0!important;border:0!important;background:transparent!important;overflow:visible!important;z-index:2147483647!important;color-scheme:light dark!important;display:none!important;';
    const shadow = host.attachShadow({ mode: 'closed' }), style = A.el('style');
    style.textContent = `:host{color-scheme:light dark}*{box-sizing:border-box}[hidden]{display:none!important}.surface{--text:light-dark(#202735,#e6eaf2);--muted:light-dark(#637087,#b0bbce);--line:light-dark(#e5e9f1,#3a4252);--bg:light-dark(#fff,#222834);font:14px/1.6 system-ui,-apple-system,"PingFang SC",sans-serif;font-weight:400;color:var(--text);text-align:left;direction:ltr;letter-spacing:normal;word-spacing:normal;text-transform:none}button,select{font:inherit;color:inherit;cursor:pointer;border-radius:6px}button{display:inline-flex;align-items:center;justify-content:center;gap:4px;min-height:28px;padding:4px 7px;border:0;background:transparent}button:hover{background:light-dark(#edf0f7,#343c4c)}button:disabled{opacity:.5;cursor:default}button:focus-visible,select:focus-visible,summary:focus-visible{outline:2px solid #6683e9;outline-offset:2px}@media(pointer:coarse){button{min-height:44px}}@media(prefers-reduced-motion:reduce){*,*::after{animation:none!important;transition:none!important}}` + css;
    const surface = A.el('div', 'surface'); shadow.append(style, surface);
    A.onInvalidated(() => { host.hidden = true; host.remove(); });
    return { host, shadow, surface,
      show() { if (!A.alive()) return; if (!host.isConnected) document.documentElement.append(host); host.hidden = false; host.style.setProperty('display', 'block', 'important'); if (host.showPopover && !host.matches(':popover-open')) host.showPopover(); },
      hide() { host.hidden = true; host.style.setProperty('display', 'none', 'important'); if (host.matches(':popover-open')) host.hidePopover(); },
      move(x, y) { host.style.setProperty('left', `${x}px`, 'important'); host.style.setProperty('top', `${y}px`, 'important'); },
    };
  };
  // Hash in the extension worker: crypto.subtle is unavailable on ordinary HTTP pages.
  A.digest = async image => (await A.send('IMAGE_DIGEST', { image })).digest;
  A.canvasImage = async canvas => {
    if (!canvas.width || !canvas.height || canvas.width > 8000 || canvas.height > 8000) throw Object.assign(new Error('图片过大，请缩小框选范围（单边最多 8000 像素）。'), { code: 'LIMIT' });
    const blob = type => new Promise((resolve, reject) => { try { canvas.toBlob(value => value ? resolve(value) : reject(Error('无法读取图片')), type, .92); } catch (e) { reject(e); } });
    let value = await blob('image/png');
    if (value.size > 4 * 1024 * 1024) value = await blob('image/jpeg');
    if (value.size > 4 * 1024 * 1024) throw Object.assign(new Error('图片超过 4MiB，请缩小框选范围。'), { code: 'LIMIT' });
    const dataUrl = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(value); });
    return { dataUrl, width: canvas.width, height: canvas.height };
  };
  globalThis.OpenTransAIBoot?.start();
})();
