(() => {
  const initialize = () => {
    const A = globalThis.OpenTransAIPage;
    if (!A || A.createInlineScan) return;
    A.createInlineScan = (selector, schedule) => {
      const roots = new Set(), index = new WeakMap(), visible = new WeakSet(), observed = new Set();
      const intersection = typeof IntersectionObserver === 'function' ? new IntersectionObserver(entries => {
        for (const entry of entries) if (entry.isIntersecting) { visible.add(entry.target); intersection.unobserve(entry.target); observed.delete(entry.target); schedule(entry.target); }
      }, { rootMargin: '600px' }) : null;
      const owners = root => {
        const found = new Set();
        if (root?.matches?.(selector)) found.add(root);
        const parent = root?.closest?.(selector); if (parent) found.add(parent);
        for (const owner of root?.querySelectorAll?.(selector) || []) found.add(owner);
        return found;
      };
      return {
        add(root) { if (root) roots.add(root); },
        link(record) { let entries = index.get(record.owner); if (!entries) index.set(record.owner, entries = new Set()); entries.add(record); },
        unlink(record) { index.get(record.owner)?.delete(record); },
        near(owner) { if (!intersection || visible.has(owner)) return true; if (!observed.has(owner)) { observed.add(owner); intersection.observe(owner); } return false; },
        take(records) {
          const pending = [...roots]; roots.clear(); const affected = new Set();
          for (const root of pending) {
            if (root === document) for (const record of records.values()) affected.add(record);
            else for (const owner of owners(root)) for (const record of index.get(owner) || []) affected.add(record);
            if (root !== document && !root?.isConnected) for (const owner of owners(root)) { intersection?.unobserve(owner); observed.delete(owner); }
          }
          return { pending, affected };
        },
        clear() { roots.clear(); intersection?.disconnect(); observed.clear(); },
      };
    };
  };
  if (globalThis.OpenTransAIPage) initialize(); else globalThis.OpenTransAIBoot.wait(initialize);
})();
