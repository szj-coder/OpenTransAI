(() => {
  const A = globalThis.OpenTransAIPage;
  const { countCharacters, exceedsCharacterLimit } = globalThis.OpenTransAITextLimits;
  const { lineIcon } = A;
  A.createPanel = actions => {
    const layer = A.layer('opentransai-root', `
      .panel{display:flex;flex-direction:column;width:min(440px,calc(var(--vw,100vw) - 24px));max-height:var(--mh,70vh);border:1px solid var(--line);border-radius:10px;background:var(--bg);box-shadow:0 6px 20px #233a5720;overflow:hidden;overscroll-behavior:contain}
      .head,.bottom{display:flex;align-items:center;gap:6px;flex:none;padding:7px 9px;flex-wrap:wrap}.head{border-bottom:1px solid var(--line)}.brand{display:flex;align-items:center;gap:5px;white-space:nowrap;font-weight:500}.brand img{width:18px;height:18px}.lang{position:relative;display:flex;align-items:center;gap:5px;font-size:12px;color:var(--muted);min-width:0}.lang select{width:108px;max-width:138px;min-height:28px;border:1px solid var(--line);background:var(--bg);appearance:none;padding:2px 24px 2px 9px}.lang::after{content:'';position:absolute;right:10px;top:50%;width:6px;height:6px;border:solid currentColor;border-width:0 1px 1px 0;transform:translateY(-70%) rotate(45deg);pointer-events:none}.pin{margin-left:auto}.icon-action.close{width:28px}
      .content{overflow:auto;overscroll-behavior:contain;min-height:0;padding:10px 12px;flex:1 1 auto;overflow-wrap:anywhere;scrollbar-width:thin;outline-offset:-3px}.original{margin-bottom:10px;padding-bottom:8px;border-bottom:1px solid var(--line)}summary{color:var(--muted);cursor:pointer;font-size:12px}
      .original summary{list-style:none;display:flex;align-items:center;gap:9px}
      .original summary::before{content:'';width:5px;height:5px;margin-left:2px;border:solid currentColor;border-width:0 1px 1px 0;transform:rotate(-45deg)}
      .original[open] summary::before{transform:rotate(45deg)}.original-text{font-size:13px;color:var(--muted);margin:6px 0 0;white-space:pre-wrap;user-select:text}.translation{font-size:14px;line-height:1.6;white-space:pre-wrap;margin:0;user-select:text}.translation:empty{display:none}.activity,.warning,.copy-note{font-size:12px;color:var(--muted);margin:8px 0}.error{font-size:13px;color:light-dark(#b43434,#ffaaaa);margin:8px 0}.error-actions{display:flex;gap:6px;flex-wrap:wrap}.error-actions button{border:1px solid var(--line)}.bottom{border-top:1px solid var(--line);font-size:12px;color:var(--muted)}.status{margin-right:auto}.copy{background:light-dark(#f0f3ff,#323c59);color:light-dark(#485fbc,#b1c1ff)}.latest{font-size:12px;color:light-dark(#485fbc,#b1c1ff)}@media(max-width:400px){.head{gap:4px}.brand{font-size:12px}}
      .copy-note{text-wrap:balance}
      .icon-action.copied,.icon-action.copied:hover{color:light-dark(#197658,#85e2ba);background:light-dark(#eaf7f1,#23483d)}
      .icon-action.copied svg:first-child,.icon-action:not(.copied) .check{display:none}
      .announcement{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
      .content:has(>.translation:empty):not(:has(> :not([hidden],.translation))){padding:0}
      .error-actions{margin-top:4px}.error-actions button{color:light-dark(#405db7,#bac8ff);font-size:13px}
      .cancel{color:light-dark(#4d63bc,#bac8ff)}
      .status{min-width:0;overflow-wrap:anywhere}
      .copy-value{display:block;width:100%;margin-top:4px;padding:5px 7px;border:1px solid var(--line);border-radius:4px;background:var(--bg);color:var(--text);font:13px/1.5 ui-monospace,monospace}
      .icon-action{width:30px;padding:0;flex:none}.icon-action svg{display:block;width:18px;height:18px;pointer-events:none}.copy:hover:enabled{background:light-dark(#e3e9ff,#3d4b71)}
      .pin{width:28px;min-width:28px;padding:0;flex:none;color:var(--muted)}.pin svg{display:block;width:18px;height:18px;transform:rotate(-35deg);pointer-events:none}.pin[aria-pressed="true"]{background:light-dark(#e7edff,#354565);color:light-dark(#3854ad,#c2d0ff)}.pin[aria-pressed="true"] svg{transform:none}
      .image-formatted{white-space:normal}.image-formatted p{margin:0 0 10px;white-space:pre-wrap}.image-formatted h2,.image-formatted h3,.image-formatted h4{line-height:1.5;margin:14px 0 7px;font-weight:600}.image-formatted h2{font-size:17px}.image-formatted h3{font-size:15px}.image-formatted h4{font-size:14px}.image-formatted>:first-child{margin-top:0}.image-formatted>:last-child{margin-bottom:0}.image-formatted ul,.image-formatted ol{padding-inline-start:24px;margin:8px 0 12px}.image-formatted li{padding-inline-start:2px;margin:4px 0;white-space:pre-wrap}.image-formatted code{font:12px/1.6 ui-monospace,monospace;white-space:pre-wrap}.image-formatted pre{background:light-dark(#f5f7fb,#1c2230);padding:10px;border-radius:6px;white-space:pre-wrap;overflow-wrap:anywhere;margin:10px 0}.image-table{max-width:100%;overflow-x:auto;margin:10px 0;outline-offset:-2px}.image-table table{width:100%;border-collapse:collapse;font-size:12px;line-height:1.6}.image-table th,.image-table td{border:1px solid var(--line);padding:6px 8px;text-align:start;vertical-align:top;white-space:pre-wrap;overflow-wrap:anywhere}.image-table th{font-weight:600;background:light-dark(#f4f6fb,#2d3545)}.image-table:focus-visible{outline:2px solid #6683e9}`);
    const panel = A.el('section', 'panel'); panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'AI 翻译');
    const head = A.el('div', 'head'), brand = A.el('span', 'brand'), icon = A.el('img'), iconUrl = A.getURL('icons/ai-translate-light.svg'); if (iconUrl) icon.src = iconUrl; icon.alt = ''; brand.append(icon, A.el('span', '', 'AI 翻译'));
    const lang = A.el('div', 'lang'), source = A.el('span'), target = A.el('select'); target.setAttribute('aria-label', '目标语言');
    const chooseTarget = new Option('选择目标语言', ''); chooseTarget.disabled = true; target.add(chooseTarget);
    for (const [value, text] of Object.entries(A.languages)) target.add(new Option(text, value));
    target.addEventListener('change', () => actions.language(target.value));
    // Let native select dismiss itself first; a subsequent Esc closes the panel.
    target.addEventListener('keydown', event => { if (event.key === 'Escape') { event.stopPropagation(); target.blur(); } });
    lang.append(source, A.el('span', '', '→'), target);
    let pinned = false;
    const pin = A.button('', 'pin', () => {
      pinned = !pinned; updatePin();
    });
    pin.append(lineIcon('M9 3h6v6l3 3v3H6v-3l3-3V3ZM12 15v6'));
    pin.setAttribute('aria-label', '固定翻译框');
    const updatePin = () => {
      pin.setAttribute('aria-pressed', String(pinned));
      pin.title = pinned ? '取消固定' : '固定翻译框';
    };
    updatePin();
    const close = iconButton('close', 'M5.5 5.5l13 13m0-13-13 13', actions.close); close.setAttribute('aria-label', '关闭翻译框'); close.title = '关闭 · Esc'; head.append(brand, lang, pin, close);
    const body = A.el('div', 'content'); body.tabIndex = 0; body.setAttribute('aria-label', '原文与译文');
    const original = A.el('details', 'original'), summary = A.el('summary'), originalText = A.el('div', 'original-text'); originalText.dir = 'auto'; original.append(summary, originalText);
    const warning = A.el('p', 'warning'), activity = A.el('p', 'activity'), result = A.el('div', 'translation'); result.dataset.result = ''; result.dir = 'auto';
    const renderOriginal = A.createImageRenderer(originalText), renderResult = A.createImageRenderer(result);
    let copyText = '';
    const error = A.el('p', 'error'); error.setAttribute('role', 'alert');
    const entryHint = A.el('p', 'warning'), entryDetails = A.el('details', 'entry-details'), entrySummary = A.el('summary', '', '诊断详情'), entryText = A.el('pre', 'original-text');
    const sheets = 'M6 16H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1M10 9h9a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Z';
    const entryCopy = iconButton('copy-diagnostic', sheets, async () => {
      try { await navigator.clipboard.writeText(task.entryError.details); copyNote.textContent = '诊断信息已复制。'; }
      catch { entryDetails.open = true; const range = document.createRange(); range.selectNodeContents(entryText); const selection = layer.shadow.getSelection?.() || getSelection(); selection.removeAllRanges(); selection.addRange(range); copyNote.textContent = '请按 Ctrl/Cmd+C 复制已选中的诊断信息。'; }
      copyNote.hidden = false;
    });
    labelAction(entryCopy, '复制诊断信息');
    entryDetails.append(entrySummary, entryText, entryCopy);
    const errorActions = A.el('div', 'error-actions'), copyNote = A.el('p', 'copy-note');
    const settings = iconButton('settings', 'M10 3h4l.6 2.5 2 .9 2.3-1.2 2 3.5-2 1.8v3l2 1.8-2 3.5-2.3-1.2-2 .9L14 21h-4l-.6-2.5-2-.9-2.3 1.2-2-3.5 2-1.8v-3l-2-1.8 2-3.5 2.3 1.2 2-.9ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0', actions.settings);
    const capture = iconButton('capture', A.captureIcon, actions.capture);
    const recapture = iconButton('recapture', A.captureIcon, actions.capture);
    labelAction(recapture, '重新截图');
    const access = iconButton('access', 'M7 10V7a5 5 0 0 1 10 0M5 10h14v11H5zM12 14v3', actions.access);
    labelAction(settings, '打开设置'); labelAction(capture, '截图翻译'); labelAction(access, '授权读取图片');
    const simplified = A.button('简', 'simplified', () => actions.language('zh-CN'));
    const traditional = A.button('繁', 'traditional', () => actions.language('zh-TW'));
    labelAction(simplified, '本地转简体'); labelAction(traditional, '本地转繁体');
    errorActions.append(simplified, traditional, settings, access, capture);
    body.append(original, warning, activity, result, error, entryHint, entryDetails, errorActions, copyNote);
    const bottom = A.el('div', 'bottom'), status = A.el('span', 'status'); status.setAttribute('role', 'status');
    const latest = iconButton('latest', 'M12 4v14m-6-6 6 6 6-6M5 21h14', () => {
      following = true; body.scrollTop = body.scrollHeight; latest.hidden = true;
    });
    const first = iconButton('first', 'M12 20V6m-6 6 6-6 6 6M5 3h14', () => { body.scrollTop = 0; body.focus({ preventScroll: true }); });
    labelAction(latest, '回到最新'); labelAction(first, '回到开头');
    first.hidden = latest.hidden = true;
    function iconButton(action, path, handler) {
      const button = A.button('', action, handler);
      button.classList.add('icon-action'); button.append(lineIcon(path));
      return button;
    }
    function labelAction(button, label, preview) {
      button.setAttribute('aria-label', label);
      button.title = preview ? `${label} · ${preview}` : label;
    }
    const retry = iconButton('retry', 'M21 12a9 9 0 1 1-2.64-6.36L21 8.3M21 3v5.3h-5.3', actions.retry);
    const cancel = iconButton('cancel', 'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0ZM9 9v6h6V9Z', actions.cancel);
    let camelText;
    const camelIcon = 'M10 10v9m0-4.5a4 4.5 0 1 0-8 0 4 4.5 0 1 0 8 0M14 19V5h4a3.5 3.5 0 0 1 0 7h-4M14 12h4.5a3.5 3.5 0 0 1 0 7H14';
    const copy = iconButton('copy', sheets, () => copyResult(copyText, copy, '已复制'));
    const camel = iconButton('copy-camel', camelIcon, () => copyResult(camelText, camel, '已复制小驼峰'));
    const announcement = A.el('span', 'announcement'); announcement.setAttribute('role', 'status');
    for (const button of [camel, copy]) {
      const check = lineIcon('M4 12l5.5 5.5L20 6'); check.classList.add('check'); button.append(check);
    }
    let copyTimer, renderedRequest;
    function clearCopy() {
      clearTimeout(copyTimer);
      for (const button of [camel, copy]) button.classList.remove('copied');
      announcement.textContent = ''; copyNote.hidden = true; copyNote.textContent = '';
    }
    async function copyResult(text, button, success) {
      if (!text) return;
      const current = task, requestId = task?.requestId;
      const active = () => task && task === current && task.requestId === requestId;
      try {
        let copied = false;
        if (navigator.clipboard?.writeText) { try { await navigator.clipboard.writeText(text); copied = true; } catch { /* HTTP fallback below. */ } }
        if (!active()) return;
        if (!copied) {
          const input = A.el('textarea'); input.value = text; input.style.cssText = 'position:fixed;opacity:0;width:1px;height:1px;'; layer.surface.append(input); input.focus(); input.select();
          try { copied = document.execCommand('copy'); }
          finally { input.remove(); button.focus({ preventScroll: true }); }
        }
        if (!copied) throw Error('copy');
        clearCopy();
        button.classList.add('copied'); announcement.textContent = success;
        copyTimer = setTimeout(clearCopy, 1500);
      } catch {
        if (!active()) return;
        clearCopy();
        copyNote.textContent = A.normalizeError({ code: 'COPY' }).message; copyNote.hidden = false;
        if (button !== copy) {
          const input = A.el('input', 'copy-value'); input.readOnly = true; input.value = text;
          input.setAttribute('aria-label', button.getAttribute('aria-label')); copyNote.append(input); input.focus(); input.select();
        } else {
          const range = document.createRange(); range.selectNodeContents(result); const selection = layer.shadow.getSelection?.() || getSelection(); selection.removeAllRanges(); selection.addRange(range);
        }
      }
    }
    bottom.append(status, first, latest, cancel, recapture, retry, camel, copy, announcement); panel.append(head, body, bottom); layer.surface.append(panel);
    let task = null, renderedTranslation = '', position = null, following = true, programmatic = false, pausedFocus;
    function scrollButtons() {
      latest.hidden = following || !task?.busy;
      first.hidden = task?.busy || body.scrollTop < 36;
    }
    body.addEventListener('scroll', () => {
      if (!programmatic) following = body.scrollHeight - body.scrollTop - body.clientHeight < 36;
      scrollButtons();
    });
    function place() {
      if (!task || layer.host.hidden) return;
      const v = A.viewport(); layer.host.style.setProperty('--vw', `${v.width}px`); layer.host.style.setProperty('--mh', `${Math.min(v.height * .7, v.height - 24)}px`);
      const { width, height } = layer.host.getBoundingClientRect();
      if (!width || !height) return;
      const a = task.anchor;
      if (task.kind === 'text' && a) {
        // Fit vertically at the selection, independently of the horizontal clamp below.
        const below = v.top + v.height - 12 - a.bottom - 10, above = a.top - 10 - v.top - 12;
        position = { x: a.left, y: below >= height || below >= above ? a.bottom + 10 : a.top - height - 10 };
      } else if (task.kind === 'screenshot' && a) {
        // A wide crop can leave room only above or below. Keep the panel on
        // the roomier side as OCR and translation change its height.
        const gap = 12;
        if (a.right + gap + width <= v.left + v.width - gap) position = { x: a.right + gap, y: a.top };
        else if (a.left - gap - width >= v.left + gap) position = { x: a.left - gap - width, y: a.top };
        else if (v.top + v.height - a.bottom >= a.top - v.top) position = { x: a.left, y: a.bottom + gap };
        else position = { x: a.left, y: a.top - height - gap };
      } else if (!position) {
        const safe = p => p.x >= v.left + 12 && p.y >= v.top + 12 && p.x + width <= v.left + v.width - 12 && p.y + height <= v.top + v.height - 12;
        const candidates = a ? [{ x: a.right + 10, y: a.top }, { x: a.left - width - 10, y: a.top }, { x: a.left, y: a.bottom + 10 }, { x: a.left, y: a.top - height - 10 }] : [];
        position = candidates.find(safe) || candidates[0] || { x: v.left + v.width - width - 12, y: v.top + 12 };
      }
      position.x = Math.max(v.left + 12, Math.min(position.x, v.left + v.width - width - 12)); position.y = Math.max(v.top + 12, Math.min(position.y, v.top + v.height - height - 12)); layer.move(position.x, position.y);
    }
    const labels = { reading: '正在读取图片…', recognizing: '正在识别图片文字…', translating: '正在翻译…', waiting: '正在翻译…', configured: '配置已更新，可重新翻译', ready: 'AI 译文', cancelled: '已取消 · 内容可能未完成', empty: '未识别到可翻译的文字', 'same-language': '图片文字已是目标语言', error: '' };
    const languageNames = new Intl.DisplayNames(['zh-CN'], { type: 'language' });
    const statusLanguage = code => code.startsWith('zh-') ? A.label(code) : languageNames.of(code);
    function taskStatus(next) {
      if (next.switching) return '正在切换到' + statusLanguage(next.explicitTarget) + '…';
      if (next.switchCancelled) return next.state === 'cancelled' ? '已取消切换 · 译文未完成' : '已取消切换';
      if (next.localOptions) return '可本地简繁转换';
      if (next.failedTarget && next.error) return '未切换到' + statusLanguage(next.failedTarget);
      if (next.state === 'ready' && next.localConversion) return '本地简繁转换';
      if (next.state === 'error' && next.translation) return '译文未完成';
      return labels[next.state] ?? labels.translating;
    }
    function render(next) {
      const previousText = renderedTranslation, focused = layer.shadow.activeElement;
      if (next !== task || next.requestId !== renderedRequest) clearCopy();
      renderedRequest = next.requestId; task = next;
      source.textContent = A.label(next.recognized?.sourceLanguage || next.sourceLanguage);
      const unresolvedTextError = next.kind === 'text' && next.state === 'error';
      target.value = (next.fallback && next.targetLanguage) || next.explicitTarget || next.targetLanguage ||
        (unresolvedTextError ? '' : next.defaultLanguage || 'zh-CN');
      target.title = target.selectedOptions[0]?.textContent || '目标语言';
      target.style.width = target.title.length > 10 ? '138px' : '108px';
      const text = next.recognized?.text ?? (next.kind === 'text' ? next.source.text : undefined);
      const formatted = next.kind === 'image' || next.kind === 'screenshot';
      originalText.classList.toggle('image-formatted', formatted); result.classList.toggle('image-formatted', formatted);
      const originalVisible = formatted ? renderOriginal(text || '') : (originalText.textContent = text || '');
      original.hidden = text === undefined; summary.textContent = text === undefined ? '原文' : `原文 · ${countCharacters(originalVisible)} 字`;
      const warnings = next.recognized?.warnings || [];
      warning.textContent = warnings.map(w => w === 'ambiguous_text' ? '部分文字可能识别不准确。' : '表格已按行展示，列对应可能无法完整还原。').join(' '); warning.hidden = !warnings.length;
      activity.hidden = !next.busy || !next.slow;
      activity.textContent = activity.hidden ? '' : '处理时间较长，可以继续等待或取消。';
      renderedTranslation = next.translation || '';
      if (formatted) copyText = renderResult(renderedTranslation);
      else {
        copyText = renderedTranslation;
        if (renderedTranslation.startsWith(previousText)) { const delta = renderedTranslation.slice(previousText.length); if (delta) result.append(document.createTextNode(delta)); }
        else result.textContent = renderedTranslation;
      }
      result.lang = next.targetLanguage || '';
      error.textContent = next.localOptions ? '跨语言翻译请先配置服务。' : next.error || ''; error.hidden = !error.textContent;
      entryHint.textContent = next.entryError?.hint || ''; entryHint.hidden = !next.entryError;
      entryText.textContent = next.entryError?.details || ''; entryDetails.hidden = !next.entryError;
      lang.hidden = Boolean(next.entryError);
      status.textContent = taskStatus(next);
      panel.setAttribute('aria-busy', String(next.busy));
      const recovery = A.errorRecovery(next.code, next.kind);
      const hasSource = next.kind === 'text' ? Boolean(next.source.text?.trim()) : Boolean(next.source.id || next.source.image);
      cancel.hidden = !next.busy;
      labelAction(cancel, next.switching ? '取消切换' : '取消翻译');
      retry.hidden = next.busy || !hasSource || (next.error ? !recovery.retry : ['empty', 'same-language'].includes(next.state));
      labelAction(retry, next.failedTarget ? '重试翻译为' + statusLanguage(next.failedTarget) :
        ['error', 'cancelled'].includes(next.state) ? '重试' : '重译');
      if (next.entryError) retry.hidden = true;
      copy.hidden = Boolean(next.entryError);
      copy.disabled = !next.translation || next.switching;
      labelAction(copy, next.state === 'same-language' ? '复制原文' : next.state === 'ready' ? '复制' : '复制已有内容');
      const shortName = !exceedsCharacterLimit(copyText, 64) && !/[.!?。！？\n\r]/.test(copyText) && copyText.trim().split(/\s+/).length <= 6;
      camelText = next.state === 'ready' && next.targetLanguage === 'en' && shortName ? globalThis.OpenTransAIIdentifiers.toCamelCase(copyText) : undefined;
      camel.hidden = !camelText;
      labelAction(camel, '复制小驼峰', camelText);
      if (!camelText && copyNote.firstElementChild) { copyNote.textContent = ''; copyNote.hidden = true; }
      simplified.hidden = traditional.hidden = !next.localOptions;
      settings.hidden = !recovery.settings;
      capture.hidden = !(next.state === 'empty' || recovery.capture);
      recapture.hidden = next.kind !== 'screenshot' || next.busy || !['ready', 'same-language', 'cancelled'].includes(next.state);
      access.hidden = !recovery.access;
      if (next.entryError) { capture.hidden = true; access.hidden = true; }
      errorActions.hidden = !next.localOptions && settings.hidden && capture.hidden && access.hidden;
      if (focused?.hidden && (focused === cancel || focused === retry || focused === settings)) {
        const replacement = [cancel, retry, settings, close].find(button => !button.hidden);
        replacement.focus({ preventScroll: true });
      }
      place();
      if (next.translation !== previousText && following) { programmatic = true; body.scrollTop = body.scrollHeight; queueMicrotask(() => { programmatic = false; }); }
      scrollButtons();
    }
    const observer = new ResizeObserver(place); observer.observe(layer.host);
    A.onInvalidated(() => { observer.disconnect(); clearCopy(); });
    A.listen(window, 'resize', place); A.listen(window.visualViewport, 'resize', place);
    return { layer,
      get pinned() { return pinned; },
      open(next) {
        task = null; pinned = false; updatePin(); renderedTranslation = ''; copyText = '';
        renderOriginal(''); renderResult(''); originalText.textContent = ''; result.textContent = '';
        position = null; following = true; original.open = false; copyNote.hidden = true;
        // showPopover fires beforetoggle synchronously. Page layout handlers may
        // already call place() there, so install the new task and content first.
        render(next); layer.show(); place();
        body.scrollTop = 0; close.focus({ preventScroll: true });
      },
      render, notice(message) { clearCopy(); if (copyNote.textContent !== message) copyNote.textContent = message; copyNote.hidden = false; }, focus() { close.focus({ preventScroll: true }); }, close() { clearCopy(); layer.hide(); task = null; },
      pause(value) {
        if (value) { pausedFocus = layer.shadow.activeElement; layer.hide(); }
        else if (task && layer.host.hidden) {
          layer.show(); place();
          (pausedFocus && !pausedFocus.hidden && !pausedFocus.disabled ? pausedFocus : close).focus({ preventScroll: true });
          pausedFocus = null;
        }
      },
      resetScroll() { following = true; body.scrollTop = 0; }, contains(event) { return event.composedPath().includes(layer.host); },
    };
  };
})();
