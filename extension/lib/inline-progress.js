(() => {
  const initialize = () => {
  const A = globalThis.OpenTransAIPage;
  if (!A || A.createInlineProgress) return;
  // PROGRESS contains cumulative snapshots, not deltas. Keep only the latest one.
  A.createInlineProgress = ({ isCurrent, render }) => {
    let pending = null, rendered = null, lastPaint = -Infinity, timer = null, stopped = false;
    const validText = text => typeof text === 'string' && text.length <= 100000 && Boolean(text.trim());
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
        if (!validText(text) || !current()) return false;
        if (text === pending || (pending === null && text === rendered)) return true;
        pending = text;
        const remaining = 100 - (Date.now() - lastPaint);
        if (rendered === null || remaining <= 0) { clear(); paint(); }
        else if (timer === null) timer = setTimeout(paint, remaining);
        return true;
      },
      flush(text) {
        if (!current() || (text !== undefined && !validText(text))) return;
        if (text !== undefined) pending = text;
        clear(); paint();
      },
      stop,
    };
  };
  };
  if (globalThis.OpenTransAIPage) initialize(); else globalThis.OpenTransAIBoot.wait(initialize);
})();
