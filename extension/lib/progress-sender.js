export function createProgressSender({ progress, activity, now = Date.now, schedule = setTimeout, cancel = clearTimeout }) {
  let latest = null, lastProgress = -Infinity, lastActivity = -Infinity, timer = null, stopped = false;
  const clear = () => { if (timer !== null) cancel(timer); timer = null; };
  const flush = () => {
    clear();
    if (!stopped && latest) { const value = latest; latest = null; lastProgress = now(); progress(value); }
  };
  return {
    push(value) {
      if (stopped) return;
      latest = value;
      const remaining = 100 - (now() - lastProgress);
      if (remaining <= 0) flush(); else if (timer === null) timer = schedule(flush, remaining);
    },
    activity() { if (!stopped && !latest && now() - Math.max(lastProgress, lastActivity) >= 1000) { lastActivity = now(); activity(); } },
    flush,
    stop() { stopped = true; clear(); latest = null; },
  };
}
