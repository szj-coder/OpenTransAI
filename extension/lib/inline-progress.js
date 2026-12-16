(() => {
  const initialize = () => {
  const A = globalThis.OpenTransAIPage;
  if (!A || A.createInlineProgress) return;
  const { translationErrorCode } = globalThis.OpenTransAITextLimits;
  const shortErrors = {
    CONFIG: '请配置 AI 服务', AUTH: '请检查 API Key 或模型权限', PERMISSION: '请授权访问 API 地址',
    LIMIT: '内容过长，请划词翻译', SERVICE: '服务暂时不可用', TIMEOUT: '翻译超时', CONNECTION: '扩展连接已断开',
    FORMAT: '译文格式异常', RATE_LIMIT: '请求过于频繁或额度不足',
  };
  A.renderInlineState = record => {
    const { state, error, button, retry, settings, notice, busy } = record;
    const recovery = error && globalThis.OpenTransAIErrors.errorRecovery(error.code === 'X_ORIGINAL' ? 'SERVICE' : error.code, 'text');
    const translated = ['streaming', 'ready', 'incomplete'].includes(state);
    const focused = button.matches(':focus');
    button.hidden = state === 'error' && !recovery?.retry;
    button.textContent = state === 'waiting' ? '取消翻译' : translated ? '显示原文' : state === 'error' ? '重试翻译' : 'AI 翻译';
    button.title = `OpenTransAI · ${button.textContent}`;
    button.setAttribute('aria-label', button.title);
    button.setAttribute('aria-busy', String(busy));
    button.setAttribute('aria-pressed', String(translated));
    const summary = shortErrors[error?.code] || error?.message || '';
    const text = busy ? '翻译中…' : state === 'incomplete' ? `译文未完成 · ${summary}` : summary;
    if (notice.textContent !== text) notice.textContent = text;
    notice.title = error?.message || '';
    retry.hidden = state !== 'incomplete' || !recovery?.retry;
    settings.hidden = !recovery?.settings;
    if (focused && button.hidden && !settings.hidden) settings.focus({ preventScroll: true });
    record.result?.setAttribute('aria-busy', String(busy));
  };
  // PROGRESS contains cumulative snapshots, not deltas. Keep only the latest one.
  A.createInlineProgress = ({ isCurrent, render }) => {
    let pending = null, rendered = null, lastPaint = -Infinity, timer = null, stopped = false;
    const clear = () => { if (timer !== null) clearTimeout(timer); timer = null; };
    const stop = () => { stopped = true; clear(); pending = null; };
    const current = () => { if (stopped) return false; if (isCurrent()) return true; stop(); return false; };
    const paint = () => {
      timer = null;
      if (!current()) return;
      const text = pending; pending = null;
      if (text !== null && text !== rendered) { rendered = text; lastPaint = Date.now(); render(text); }
    };
    return {
      push(text) {
        if (!current() || translationErrorCode(text)) return false;
        if (text === pending || (pending === null && text === rendered)) return true;
        pending = text;
        const remaining = 100 - (Date.now() - lastPaint);
        if (rendered === null || remaining <= 0) { clear(); paint(); }
        else if (timer === null) timer = setTimeout(paint, remaining);
        return true;
      },
      flush(text) {
        if (!current() || (text !== undefined && translationErrorCode(text))) return;
        if (text !== undefined) pending = text;
        clear(); paint();
      },
      stop,
    };
  };
  };
  if (globalThis.OpenTransAIPage) initialize(); else globalThis.OpenTransAIBoot.wait(initialize);
})();
