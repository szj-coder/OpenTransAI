(() => {
  const A = globalThis.OpenTransAIPage;
  const clamp = (value, min, max) => Math.max(min, Math.min(value, max));

  // All crop coordinates stay relative to the visual viewport until paint.
  function selection(gesture, point, viewport) {
    const { mode, origin, before } = gesture;
    const dx = point.x - origin.x, dy = point.y - origin.y;
    if (mode === 'move') return {
      ...before,
      x: clamp(before.x + dx, 0, viewport.width - before.width),
      y: clamp(before.y + dy, 0, viewport.height - before.height),
    };
    let x1 = origin.x, x2 = point.x, y1 = origin.y, y2 = point.y;
    if (mode !== 'draw') {
      x1 = before.x; x2 = before.x + before.width;
      y1 = before.y; y2 = before.y + before.height;
      if (mode.includes('w')) x1 = clamp(x1 + dx, 0, viewport.width);
      if (mode.includes('e')) x2 = clamp(x2 + dx, 0, viewport.width);
      if (mode.includes('n')) y1 = clamp(y1 + dy, 0, viewport.height);
      if (mode.includes('s')) y2 = clamp(y2 + dy, 0, viewport.height);
    }
    return { x: Math.min(x1, x2), y: Math.min(y1, y2), width: Math.abs(x2 - x1), height: Math.abs(y2 - y1) };
  }

  A.createCapture = ({ onStart, onCancel, onImage, onAccess }) => {
    const layer = A.layer('opentransai-capture', `
      .surface{--accent:#4663d4;--mask:rgba(16,27,49,.42);outline:none;user-select:none}
      .shade{position:fixed;inset:0;cursor:crosshair;touch-action:none}
      .shade:has(.box[hidden]){background:var(--mask)}
      .box{position:fixed;cursor:move;outline:2px solid #577bff;box-shadow:0 0 0 1px #fff,0 0 0 200vmax var(--mask)}
      .handle{position:absolute;width:18px;height:18px;transform:translate(-50%,-50%);display:grid;place-items:center;touch-action:none}
      .edge:is([data-handle=n],[data-handle=s]){width:calc(100% - 18px)}
      .edge:is([data-handle=e],[data-handle=w]){height:calc(100% - 18px)}
      .handle::after{content:'';width:7px;height:7px;border:1.5px solid #395fef;background:white;border-radius:50%;box-shadow:0 1px 3px #14205640}
      .handle:hover::after{background:#4166ea;border-color:white}
      .box[data-small=true] .handle{width:10px;height:10px}
      .box[data-small=true] .handle::after{width:5px;height:5px}
      .box[data-small=true] .edge,.shade[data-dragging=true] .handle{display:none}
      .shade[data-dragging=true] .box{pointer-events:none}
      .measure,.controls{position:fixed;width:max-content;font-variant-numeric:tabular-nums}
      .measure{pointer-events:none;line-height:22px;font-size:12px;background:#182239eb;color:white;border-radius:5px;padding:0 8px;box-shadow:0 1px 6px #16203c2e}
      .controls{display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:3px;padding:5px;background:var(--bg);box-shadow:0 0 0 1px #0b193013,0 5px 22px #07132c38;border-radius:11px;font-size:13px;line-height:1.4}
      .controls svg{display:block;width:18px;height:18px;pointer-events:none}
      .controls button{padding:0 7px;min-height:32px;min-width:32px;border-radius:7px;color:var(--muted)}
      .controls button:hover{color:var(--text)}
      .instruction{display:flex;align-items:center;gap:8px;font-weight:500;padding:0 12px 0 7px}
      .instruction svg{color:#a9bdff}
      .controls[data-idle=true]{background:#1a2439f5;color:#fff;pointer-events:none}
      .controls[data-idle=true] .capture-cancel{color:#fff;pointer-events:auto;gap:5px;padding-left:8px}
      .controls[data-idle=true] .capture-cancel:hover{background:#ffffff20}
      .key{color:#cbd5eb;font:12px system-ui}
      .size{padding:0 8px;font-size:12px;color:var(--muted);white-space:nowrap}
      .rule{height:16px;width:1px;margin-right:2px;background:var(--line)}
      .controls[data-idle=true] .rule{background:#ffffff38}
      .controls .capture-confirm,.controls .capture-permission{background:var(--accent);color:white;font-weight:500;gap:6px;padding:0 11px;margin-left:2px}
      .controls .capture-confirm:hover,.controls .capture-permission:hover{background:#3855c2;color:white}
      .capture-confirm svg{width:14px;height:14px;opacity:.85}
      .capture-error{order:2;flex-basis:100%;font-size:12px;max-width:280px;overflow-wrap:anywhere;text-align:center;padding:2px 5px 3px;color:var(--muted)}
      .capture-error:empty{display:none}
      .controls:has(.capture-error:not(:empty)){width:268px}
      .controls[data-idle=true]:has(.capture-error:not(:empty)){width:max-content}
      .controls[data-idle=true] .capture-error{order:-1;flex-basis:auto;color:#fff;padding:0 8px}
      @media(max-width:285px){.size,.rule{display:none}}
      @media(pointer:coarse){.controls button{min-width:44px;min-height:44px}.handle{width:28px;height:28px}.key,.capture-confirm svg{display:none}}`);
    const { surface } = layer;
    surface.tabIndex = -1;
    surface.setAttribute('role', 'dialog');
    surface.setAttribute('aria-modal', 'true');
    surface.setAttribute('aria-label', '截图翻译');
    surface.setAttribute('aria-description', '拖动框选，拖动边角调整，方向键移动，Enter 翻译，Esc 取消');
    const shade = A.el('div', 'shade'), box = A.el('div', 'box'), measure = A.el('span', 'measure');
    const controls = A.el('div', 'controls'), instruction = A.el('span', 'instruction'), size = A.el('span', 'size');
    const error = A.el('span', 'capture-error');
    error.setAttribute('role', 'status');
    size.setAttribute('aria-live', 'polite');
    instruction.append(A.lineIcon(A.captureIcon), A.el('span', '', '拖动框选'));
    for (const edge of ['n', 'e', 's', 'w', 'nw', 'ne', 'se', 'sw']) {
      const handle = A.el('span', edge.length === 1 ? 'handle edge' : 'handle');
      handle.dataset.handle = edge;
      handle.style.left = edge.includes('e') ? '100%' : edge.includes('w') ? '0' : '50%';
      handle.style.top = edge.includes('s') ? '100%' : edge.includes('n') ? '0' : '50%';
      handle.style.cursor = edge + '-resize';
      box.append(handle);
    }
    const reselect = A.button('', 'capture-reselect', () => reset());
    reselect.append(A.lineIcon('M4 9V5a1 1 0 0 1 1-1h4m6 0h4a1 1 0 0 1 1 1v4m0 6v4a1 1 0 0 1-1 1h-4m-6 0H5a1 1 0 0 1-1-1v-4m5-3h6m-3-3v6'));
    reselect.setAttribute('aria-label', reselect.title = '重新框选');
    const cancel = A.button('', 'capture-cancel', () => stop());
    const key = A.el('span', 'key', 'Esc');
    cancel.append(key, A.lineIcon('M6 6l12 12M18 6 6 18'));
    cancel.title = '取消截图 · Esc'; cancel.setAttribute('aria-label', '取消截图');
    const translate = A.button('翻译', 'capture-confirm', confirm);
    translate.append(A.lineIcon('M20 5v9H5m5-5-5 5 5 5'));
    translate.title = '翻译选区 · Enter'; translate.setAttribute('aria-label', '翻译选区');
    const permission = A.button('授权截图', 'capture-permission', () => { stop(); onAccess(); });
    controls.append(instruction, size, A.el('span', 'rule'), reselect, cancel, translate, permission, error);
    shade.append(box); surface.append(shade, measure, controls);

    let active = false, nonce = '', initial, drag = null, rect = null, busy = false, viewportRevision = 0, initialRevision = 0, returnFocus;
    let alignLeft = false, preferAbove = false;
    const unchanged = () => initialRevision === viewportRevision && JSON.stringify(A.viewport()) === JSON.stringify(initial);
    const dimensions = () => Math.round(rect.width) + ' × ' + Math.round(rect.height);
    const stale = '页面已变化，请重新选择。';
    const focus = () => surface.focus({ preventScroll: true });
    A.onInvalidated(() => { active = false; nonce = ''; busy = false; drag = rect = returnFocus = null; layer.hide(); });

    function paint() {
      box.hidden = !rect?.width || !rect.height;
      measure.hidden = box.hidden || !drag;
      if (box.hidden) return;
      const { x, y, width, height } = rect;
      box.style.cssText = `left:${x + initial.left}px;top:${y + initial.top}px;width:${width}px;height:${height}px;`;
      box.dataset.small = String(width < 38 || height < 38);
      if (drag) {
        measure.textContent = dimensions();
        const top = y >= 36 ? y - 32 : y + height + 32 <= initial.height ? y + height + 10 : 8;
        measure.style.top = initial.top + top + 'px';
        measure.style.left = initial.left + clamp(x, 8, initial.width - 110) + 'px';
      }
    }

    function positionControls() {
      const v = initial, inset = 12, gap = 14;
      controls.style.maxWidth = Math.max(0, v.width - inset * 2) + 'px';
      const w = controls.offsetWidth, h = controls.offsetHeight;
      const maxX = v.width - inset - w, maxY = v.height - inset - h;
      let x = (v.width - w) / 2, y = inset;
      if (rect) {
        const right = rect.x + rect.width, bottom = rect.y + rect.height;
        x = alignLeft ? rect.x : right - w;
        if (preferAbove && rect.y - h - gap >= inset) y = rect.y - h - gap;
        else if (bottom + gap <= maxY) y = bottom + gap;
        else if (rect.y - h - gap >= inset) y = rect.y - h - gap;
        else if (right + gap <= maxX) { x = right + gap; y = bottom - h; }
        else if (rect.x - gap - w >= inset) { x = rect.x - gap - w; y = bottom - h; }
        else y = rect.y > v.height - bottom ? inset : maxY;
      }
      controls.style.left = v.left + clamp(x, inset, maxX) + 'px';
      controls.style.top = v.top + clamp(y, inset, maxY) + 'px';
    }

    function showControls(message = '', needsAccess = false) {
      paint();
      controls.hidden = false;
      controls.dataset.idle = String(!rect);
      instruction.hidden = Boolean(rect || message);
      key.hidden = Boolean(rect);
      size.hidden = reselect.hidden = !rect;
      size.textContent = rect ? dimensions() : '';
      translate.hidden = translate.disabled = !rect || needsAccess;
      permission.hidden = !needsAccess;
      error.textContent = message || (rect && (rect.width < 16 || rect.height < 16) ? '选区较小，可拖动边角扩大' : '');
      positionControls();
    }

    function finishDrag() {
      const pointer = drag?.id;
      drag = null; shade.dataset.dragging = 'false'; shade.style.cursor = '';
      if (pointer !== undefined && shade.hasPointerCapture?.(pointer)) shade.releasePointerCapture(pointer);
    }

    function reset(message = '') {
      finishDrag();
      initialRevision = viewportRevision; initial = A.viewport(); rect = null; busy = false;
      showControls(message); focus();
    }

    function changed(event) {
      if (event.composedPath?.().some(A.isExtensionNode)) return;
      viewportRevision++;
      if (!active || busy || !initial) return;
      reset(rect || drag || error.textContent === stale ? stale : '');
    }
    A.listen(document, 'scroll', changed, { capture: true, passive: true });
    A.listen(window, 'resize', changed, { passive: true });
    A.listen(window.visualViewport, 'resize', changed, { passive: true });
    A.listen(window.visualViewport, 'scroll', changed, { passive: true });

    function stop(reason) {
      if (!active) return;
      active = false; initial = null; nonce = ''; busy = false;
      finishDrag(); rect = null; layer.hide();
      const previous = returnFocus; returnFocus = null;
      onCancel(reason);
      if (previous?.isConnected && !A.isExtensionNode(previous)) previous.focus?.({ preventScroll: true });
    }

    async function confirm() {
      if (!active || busy || drag || !rect || translate.disabled) return;
      if (!unchanged()) { reset(stale); return; }
      busy = true;
      const current = nonce, selected = { ...rect };
      layer.hide();
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      if (!active || nonce !== current || !A.alive()) return;
      if (!unchanged()) { layer.show(); reset(stale); return; }
      try {
        const data = await A.send('CAPTURE_REGION', { nonce: current, viewport: initial, rect: selected });
        if (!active || nonce !== current) return;
        if (!unchanged()) { layer.show(); reset(stale); return; }
        active = busy = false;
        const left = selected.x + initial.left, top = selected.y + initial.top;
        const previous = returnFocus;
        initial = rect = returnFocus = null;
        onImage(data.image, { left, top, right: left + selected.width, bottom: top + selected.height }, previous);
      } catch (e) {
        if (!active || nonce !== current) return;
        busy = false; layer.show();
        if (!unchanged() || e.code === 'CAPTURE_CHANGED') { reset(stale); return; }
        showControls(A.normalizeError(e).message, e.code === 'CAPTURE_PERMISSION'); focus();
      }
    }

    const point = event => ({
      x: clamp(event.clientX - initial.left, 0, initial.width),
      y: clamp(event.clientY - initial.top, 0, initial.height),
    });
    shade.addEventListener('pointerdown', event => {
      if (!active || busy || drag || event.button !== 0) return;
      event.preventDefault(); event.stopPropagation();
      if (!unchanged()) reset();
      const mode = rect && event.target !== shade ? event.target.dataset.handle || 'move' : 'draw';
      drag = { id: event.pointerId, origin: point(event), mode, before: rect };
      if (mode === 'draw') rect = null;
      shade.dataset.dragging = 'true';
      shade.style.cursor = mode === 'draw' ? 'crosshair' : mode === 'move' ? 'move' : mode + '-resize';
      shade.setPointerCapture?.(event.pointerId);
      controls.hidden = true; translate.disabled = true;
      paint(); focus();
    });
    shade.addEventListener('pointermove', event => {
      if (!drag || event.pointerId !== drag.id) return;
      rect = selection(drag, point(event), initial); paint();
    });
    shade.addEventListener('pointerup', event => {
      if (!drag || event.pointerId !== drag.id) return;
      if (!unchanged()) { reset(stale); return; }
      const end = point(event);
      rect = selection(drag, end, initial);
      if (!rect.width || !rect.height) rect = drag.mode === 'draw' ? null : drag.before;
      if (rect && drag.mode !== 'move') {
        alignLeft = end.x < rect.x + rect.width / 2;
        preferAbove = end.y < rect.y + rect.height / 2;
      }
      finishDrag(); showControls(); focus();
    });
    const abandonDrag = event => {
      if (!drag || event.pointerId !== drag.id) return;
      rect = drag.before; finishDrag(); showControls(); focus();
    };
    shade.addEventListener('pointercancel', abandonDrag);
    shade.addEventListener('lostpointercapture', abandonDrag);

    const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    A.listen(document, 'keydown', event => {
      if (!active || event.isComposing) return;
      if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); stop(); return; }
      if (!initial || busy || drag) {
        if (event.key === 'Enter' || event.key === 'Tab') { event.preventDefault(); event.stopImmediatePropagation(); }
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const focused = layer.shadow.activeElement;
      if (event.key === 'Tab') {
        event.preventDefault(); event.stopImmediatePropagation();
        const buttons = [reselect, cancel, translate, permission].filter(button => !button.hidden);
        const i = buttons.indexOf(focused);
        const next = i < 0 ? (event.shiftKey ? buttons.length - 1 : 0) : (i + (event.shiftKey ? -1 : 1) + buttons.length) % buttons.length;
        buttons[next].focus({ preventScroll: true });
      } else if (event.key === 'Enter' && focused?.tagName !== 'BUTTON') {
        event.preventDefault(); event.stopImmediatePropagation();
        if (!event.repeat) void confirm();
      } else if (rect && Object.hasOwn(arrows, event.key)) {
        event.preventDefault(); event.stopImmediatePropagation();
        if (!unchanged()) { reset(stale); return; }
        const [dx, dy] = arrows[event.key], step = event.shiftKey ? 10 : 1;
        rect.x = clamp(rect.x + dx * step, 0, initial.width - rect.width);
        rect.y = clamp(rect.y + dy * step, 0, initial.height - rect.height);
        paint(); positionControls(); focus();
      }
    }, true);

    return { get active() { return active; }, async begin() {
      if (!A.alive() || active) return;
      active = true; nonce = A.uid(); const current = nonce;
      returnFocus = document.activeElement;
      try { await onStart(); }
      catch (error) {
        if (!active || nonce !== current || !A.alive()) return;
        stop({ reason: 'start-error' }); throw error;
      }
      if (!active || nonce !== current || !A.alive()) return;
      layer.show(); reset();
    }, cancel: stop,
      verify(value) { return { valid: active && busy && nonce === value && unchanged(), viewport: A.viewport() }; },
    };
  };
})();
