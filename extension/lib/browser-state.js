// Only opaque handles and permission metadata belong here. Page content stays in the page.
export const BROWSER_STATE_KEY = 'browserActionsStateV1';
export function createBrowserState(storage) {
  let state, loading, queue = Promise.resolve();
  const empty = () => ({ version: 1, sources: [], pending: [], capturing: [] });
  const storageError = () => Object.assign(new Error('暂时无法保存任务状态，请重试。'), { code: 'STORAGE' });
  const fields = (value, names) => Object.fromEntries(names.filter(name => value[name] !== undefined).map(name => [name, value[name]]));
  const sanitize = raw => {
    const next = empty();
    if (raw?.version !== 1) return next;
    next.sources = (raw.sources || []).filter(x => Number.isSafeInteger(x.tabId) && typeof x.id === 'string').map(x => fields(x, ['id', 'tabId', 'frameId', 'documentId', 'ownerDocumentId', 'token', 'kind']));
    next.pending = (raw.pending || []).filter(x => Number.isSafeInteger(x.tabId) && typeof x.token === 'string' && x.created >= Date.now() - 300000)
      .map(x => fields(x, ['token', 'tabId', 'documentId', 'purpose', 'intent', 'sourceId', 'origins', 'created']));
    next.capturing = (raw.capturing || []).filter(x => Number.isSafeInteger(x.tabId)).map(x => fields(x, ['tabId', 'documentId']));
    return next;
  };
  const load = async () => {
    if (state) return;
    loading ||= (async () => {
      if (!storage) throw storageError();
      await storage.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
      state = sanitize((await storage.get(BROWSER_STATE_KEY))[BROWSER_STATE_KEY]);
    })().catch(() => { loading = null; throw storageError(); });
    await loading;
  };
  const run = (operation, write) => {
    const task = queue.then(async () => {
      await load();
      const next = sanitize(structuredClone(state));
      const result = operation(next);
      if (write) {
        try { await storage.set({ [BROWSER_STATE_KEY]: sanitize(next) }); }
        catch { throw storageError(); }
        state = sanitize(next);
      }
      return result;
    });
    queue = task.catch(() => {});
    return task;
  };
  return { read: operation => run(operation, false), update: operation => run(operation, true) };
}
