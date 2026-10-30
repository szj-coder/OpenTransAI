(() => {
  if (globalThis.OpenTransAIBoot) return;
  let ready = false, waiting = [];
  globalThis.OpenTransAIBoot = {
    wait(fn) { if (ready) fn(); else waiting.push(fn); },
    start() { ready = true; const pending = waiting; waiting = []; for (const fn of pending) fn(); },
    stop() { waiting = []; ready = false; },
  };
})();
