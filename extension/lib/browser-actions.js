import { imageOrigin, readRemoteImage, cropCapture } from './images.js';
import { entryReason, sendEntryMessage } from './entry-errors.js';
import { createBrowserState } from './browser-state.js';

const fail = (message, code) => { throw Object.assign(new Error(message), { code }); };
const uid = () => crypto.randomUUID();
export function createBrowserActions(api, { readStatus, requireTrusted, runOperation, fetchImpl }) {
  const sources = new Map(), pending = new Map(), temporary = new Map(), capturing = new Set();
  const session = createBrowserState(api.storage.session);
  let recovery;
  const recover = () => recovery ||= session.read(state => state.capturing).then(async previous => {
    if (!previous.length) return;
    await session.update(state => { state.capturing = []; });
    await Promise.all(previous.map(({ tabId, documentId }) => api.tabs.sendMessage(tabId, { type: 'CAPTURE_RESET' }, documentId ? { documentId } : { frameId: 0 }).catch(() => {})));
    await Promise.all(previous.map(({ tabId }) => api.tabs.sendMessage(tabId, { type: 'CAPTURE_VISIBILITY', active: false }).catch(() => {})));
  }).catch(error => { recovery = null; throw error; });
  let captureRevision = 0;
  const captureChanged = () => { captureRevision++; };
  const topMessage = (tabId, message) => api.tabs.sendMessage(tabId, message, { frameId: 0 });
  const entryMessage = (tabId, message, frameId = 0) => sendEntryMessage(api, tabId, message, frameId);
  const sourceFor = async (id, sender, bind = false) => {
    let source = sources.get(id) || await session.read(state => state.sources.find(item => item.id === id));
    if (!source || source.tabId !== sender.tab?.id || sender.frameId !== 0 || (source.ownerDocumentId && source.ownerDocumentId !== sender.documentId)) fail('图片来源已失效，请重新选择图片。', 'IMAGE_READ');
    if (bind || (!source.ownerDocumentId && sources.has(id))) {
      source = { ...source, ownerDocumentId: sender.documentId };
      await session.update(state => { state.sources = state.sources.map(item => item.id === id ? { ...item, ownerDocumentId: sender.documentId } : item); });
      sources.set(id, source);
    }
    if (!bind && !source.url) {
      if (!source.ownerDocumentId) fail('图片来源已失效，请重新选择图片。', 'IMAGE_READ');
      let value;
      try { value = await api.tabs.sendMessage(source.tabId, { type: 'SOURCE_RESOLVE', sourceId: id }, { documentId: source.ownerDocumentId }); } catch { /* A navigated document cannot restore a handle. */ }
      if (typeof value?.url !== 'string' || !value.url || value.url.length > 6_000_000 || value.token !== source.token) fail('图片来源已失效，请重新选择图片。', 'IMAGE_READ');
      source = { ...source, url: value.url }; sources.set(id, source);
    }
    return source;
  };
  const enabled = async () => { if (!(await readStatus()).enabled) fail('翻译功能已关闭，请在扩展菜单中开启。', 'DISABLED'); };
  async function topAnchor({ anchor, framePath }, sender) {
    if (!anchor || ![anchor.left, anchor.right, anchor.top, anchor.bottom].every(Number.isFinite)) return null;
    if (!sender.frameId) return anchor;
    if (!Array.isArray(framePath) || !framePath.length || framePath.length > 16 ||
        !framePath.every(i => Number.isSafeInteger(i) && i >= 0)) return null;
    // Query each ancestor in parallel. The first parent is the top document;
    // deeper lookups are answered only by the matching content script.
    const frames = await Promise.all(framePath.map((_, index) => {
      const query = { type: 'FRAME_GEOMETRY', path: framePath.slice(0, index + 1) };
      return (index ? api.tabs.sendMessage(sender.tab.id, query) : topMessage(sender.tab.id, query)).catch(() => null);
    }));
    let { left, right, top, bottom } = anchor;
    for (const frame of frames.reverse()) {
      if (!frame || ![frame.left, frame.top, frame.scaleX, frame.scaleY].every(Number.isFinite) ||
          frame.scaleX <= 0 || frame.scaleY <= 0) return null;
      left = frame.left + left * frame.scaleX; right = frame.left + right * frame.scaleX;
      top = frame.top + top * frame.scaleY; bottom = frame.top + bottom * frame.scaleY;
    }
    return { left, right, top, bottom };
  }
  async function open(message, sender, nativeEntry = false) {
    await enabled();
    if (!sender.tab?.id || !['text', 'image'].includes(message.sourceKind)) fail('无效的翻译来源。', 'FORMAT');
    if (message.sourceKind === 'text' && (typeof message.text !== 'string' || !message.text.trim() || message.text.length > 100000)) fail('请重新选择要翻译的文字。', 'LIMIT');
    if (message.sourceKind === 'image' && (typeof message.url !== 'string' || message.url.length > 6_000_000 || typeof message.token !== 'string' || message.token.length > 100)) fail('无效的图片来源。', 'IMAGE_READ');
    let source = [...sources.values()].find(s => s.tabId === sender.tab.id && s.documentId === sender.documentId && s.token === message.token && s.url === message.url && s.kind === 'image');
    if (!source) {
      source = { id: uid(), tabId: sender.tab.id, frameId: sender.frameId || 0, documentId: sender.documentId, token: message.token, url: message.url, text: message.text, kind: message.sourceKind };
      if (source.kind === 'text' && typeof message.languageHint === 'string' && message.languageHint.length <= 64) source.languageHint = message.languageHint;
      // Keep only a few current source handles; image/text bytes live in the page, not a history store.
      const previous = [...sources.values()].filter(s => s.tabId === sender.tab.id);
      for (const old of previous.slice(0, Math.max(0, previous.length - 3))) sources.delete(old.id);
      sources.set(source.id, source);
    }
    if (source.kind === 'image') await session.update(state => {
      state.sources = state.sources.filter(item => item.id !== source.id && (item.tabId !== source.tabId || sources.has(item.id)));
      state.sources.push(source);
    });
    const notification = { type: 'OPEN_SOURCE', source, anchor: await topAnchor(message, sender) };
    if (sender.frameId && Number.isFinite(message.startedAt)) notification.startedAt = message.startedAt;
    if (nativeEntry) {
      const response = await entryMessage(sender.tab.id, notification);
      if (!response?.ok) fail('The message port closed before a response was received.', 'PAGE_CONNECTION');
    } else await topMessage(sender.tab.id, notification);
    if (source.kind === 'text') sources.delete(source.id);
    return { sourceId: source.id };
  }
  async function activeTab(sender) {
    const tab = await api.tabs.get(sender.tab.id);
    const [active] = await api.tabs.query({ active: true, windowId: tab.windowId });
    if (!tab.active || active?.id !== tab.id) fail('页面已切换，请返回原标签页重新框选。', 'CAPTURE_CHANGED');
    // tabs.get omits URL without tabs/host/activeTab permission; sender.url is browser-derived.
    const url = tab.url || sender.url;
    if (!/^https?:/.test(url || '')) fail('当前页面不支持框选截图翻译。', 'CAPTURE_UNAVAILABLE');
    return { ...tab, url };
  }
  async function handle(message, sender) {
    if (['START_CAPTURE', 'TASK_OPEN', 'SOURCE_BIND', 'REQUEST_ACCESS', 'ACCESS_GET', 'ACCESS_RESULT', 'CAPTURE_MODE', 'PREPARE_CAPTURE', 'CAPTURE_REGION'].includes(message.type)) await recover();
    if (message.type === 'TASK_OPEN') return open(message, sender);
    if (message.type === 'SOURCE_BIND') { await sourceFor(message.sourceId, sender, true); return {}; }
    if (['DISMISS_PANEL', 'CLOSE_PANEL'].includes(message.type)) {
      if (!sender.tab || !Number.isFinite(message.at) || message.at < 0) fail('无效关闭请求。', 'FORMAT');
      if (!capturing.has(sender.tab.id)) await topMessage(sender.tab.id, { type: message.type, at: message.at }).catch(() => {});
      return {};
    }
    if (message.type === 'CAPTURE_MODE') {
      if (!sender.tab || sender.frameId !== 0 || typeof message.active !== 'boolean') fail('无效截图状态。', 'FORMAT');
      if (message.active) capturing.add(sender.tab.id); else capturing.delete(sender.tab.id);
      await session.update(state => { state.capturing = state.capturing.filter(item => item.tabId !== sender.tab.id); if (message.active) state.capturing.push({ tabId: sender.tab.id, documentId: sender.documentId }); });
      await api.tabs.sendMessage(sender.tab.id, { type: 'CAPTURE_VISIBILITY', active: message.active });
      return {};
    }
    if (message.type === 'ENTRY_CLAIM') {
      if (typeof message.token !== 'string' || !sender.tab) fail('无效入口。', 'FORMAT');
      const suppressed = capturing.has(sender.tab.id);
      await api.tabs.sendMessage(sender.tab.id, { type: 'HIDE_ENTRY', owner: suppressed ? null : message.token }).catch(() => {});
      return { suppressed };
    }
    if (message.type === 'READ_SOURCE') {
      return runOperation(message, sender, async signal => {
        await recover();
        if (signal.aborted) fail('图片读取已取消。', 'CANCELLED');
        const source = await sourceFor(message.sourceId, sender);
        if (signal.aborted) fail('图片读取已取消。', 'CANCELLED');
        let result;
        try {
          result = await api.tabs.sendMessage(source.tabId, { type: 'READ_IMAGE', token: source.token, url: source.url }, source.documentId ? { documentId: source.documentId } : { frameId: source.frameId });
        } catch { /* A removed frame may still have a usable explicitly selected image URL. */ }
        if (signal.aborted) fail('图片读取已取消。', 'CANCELLED');
        if (result?.image) return result;
        if (result?.code === 'LIMIT') fail(result.error, 'LIMIT');
        const origin = imageOrigin(source.url);
        if (!await api.permissions.contains({ origins: [origin] })) fail('无法读取跨域图片，可授权读取或使用框选截图。', 'IMAGE_PERMISSION');
        return { image: await readRemoteImage(source.url, { fetchImpl, signal }) };
      });
    }
    if (message.type === 'OPEN_SETTINGS') {
      await api.windows.create({ url: api.runtime.getURL('popup.html'), type: 'popup', width: 430, height: 680 });
      return {};
    }
    if (message.type === 'START_CAPTURE') {
      requireTrusted(sender); await enabled();
      const tab = await activeTab({ tab: { id: message.tabId } });
      temporary.set(tab.id, tab.url);
      try {
        const response = await entryMessage(tab.id, { type: 'BEGIN_CAPTURE' });
        if (!response?.ok) fail('请刷新网页后重新框选。', 'PAGE_CONNECTION');
      } catch (error) {
        temporary.delete(tab.id);
        throw error;
      }
      return {};
    }
    if (message.type === 'PREPARE_CAPTURE') {
      await enabled();
      const tab = await activeTab(sender);
      return { allowed: await api.permissions.contains({ origins: ['<all_urls>'] }) || temporary.get(tab.id) === tab.url };
    }
    if (message.type === 'REQUEST_ACCESS') {
      if (!sender.tab || sender.frameId !== 0 || !['capture', 'image'].includes(message.purpose)) fail('无效权限请求。', 'FORMAT');
      const origins = message.purpose === 'capture' ? ['<all_urls>'] : [imageOrigin((await sourceFor(message.sourceId, sender)).url)];
      const token = uid();
      for (const [key, value] of pending) if (value.created < Date.now() - 300000 || value.tabId === sender.tab.id) pending.delete(key);
      pending.set(token, { tabId: sender.tab.id, documentId: sender.documentId, purpose: message.purpose, intent: message.intent, sourceId: message.sourceId, origins, created: Date.now() });
      await session.update(state => { state.pending = state.pending.filter(item => item.tabId !== sender.tab.id); state.pending.push({ token, ...pending.get(token) }); });
      await api.windows.create({ url: api.runtime.getURL(`popup.html?access=${token}`), type: 'popup', width: 430, height: 430 });
      return {};
    }
    if (['ACCESS_GET', 'ACCESS_RESULT'].includes(message.type)) {
      requireTrusted(sender);
      const access = await session.read(state => state.pending.find(item => item.token === message.token));
      if (!access || Date.now() - access.created > 300000) fail('授权请求已失效，请返回网页重试。', 'PERMISSION');
      if (message.type === 'ACCESS_GET') return { purpose: access.purpose, origins: access.origins };
      pending.delete(message.token);
      const claimed = await session.update(state => { const exists = state.pending.some(item => item.token === message.token); state.pending = state.pending.filter(item => item.token !== message.token); return exists; });
      if (!claimed) fail('授权请求已失效，请返回网页重试。', 'PERMISSION');
      const granted = message.granted === true && await api.permissions.contains({ origins: access.origins });
      await api.tabs.sendMessage(access.tabId, { type: 'ACCESS_FINISHED', purpose: access.purpose, intent: access.intent, sourceId: access.sourceId, granted }, access.documentId ? { documentId: access.documentId } : { frameId: 0 }).catch(() => {});
      return {};
    }
    if (message.type === 'CAPTURE_REGION') {
      const revision = captureRevision;
      await enabled();
      if (sender.frameId !== 0) fail('截图须由顶层页面发起。', 'PERMISSION');
      const tab = await activeTab(sender);
      const before = await api.tabs.sendMessage(tab.id, { type: 'CAPTURE_VERIFY', nonce: message.nonce }, { documentId: sender.documentId });
      if (!before?.valid || JSON.stringify(before.viewport) !== JSON.stringify(message.viewport)) fail('页面已变化，请重新框选。', 'CAPTURE_CHANGED');
      // Device emulation can leave the tab larger than the page even when
      // both viewport checks agree. Do not crop a different capture surface.
      if (tab.width && tab.height) {
        const v = before.viewport, zoom = await api.tabs.getZoom(tab.id);
        const scale = zoom * (v.scale || 1), tolerance = Math.max(2, zoom);
        if (Math.abs(tab.width - (v.captureWidth ?? v.width) * scale) > tolerance ||
            Math.abs(tab.height - (v.captureHeight ?? v.height) * scale) > tolerance) {
          fail('页面与截图尺寸不一致，请重新框选。', 'CAPTURE_CHANGED');
        }
      }
      if (captureRevision !== revision) fail('页面已切换或缩放，请重新框选。', 'CAPTURE_CHANGED');
      let data;
      try { data = await api.tabs.captureVisibleTab(tab.windowId, { format: 'png' }); }
      catch { fail('无法截图，请授权全站访问或从右键菜单重新启动。', 'CAPTURE_PERMISSION'); }
      await activeTab(sender);
      if (captureRevision !== revision) fail('页面已切换或缩放，请重新框选。', 'CAPTURE_CHANGED');
      const after = await api.tabs.sendMessage(tab.id, { type: 'CAPTURE_VERIFY', nonce: message.nonce }, { documentId: sender.documentId });
      if (!after?.valid || JSON.stringify(after.viewport) !== JSON.stringify(message.viewport)) fail('页面已变化，请重新框选。', 'CAPTURE_CHANGED');
      return { image: await cropCapture(data, message.rect, message.viewport) };
    }
    return undefined;
  }
  function reset() {
    captureChanged();
    sources.clear(); pending.clear(); temporary.clear(); capturing.clear();
    return session.update(state => { state.sources = []; state.pending = []; state.capturing = []; });
  }
  function forgetTab(tabId) {
    captureChanged(); capturing.delete(tabId);
    for (const [id, source] of sources) if (source.tabId === tabId) sources.delete(id);
    for (const [id, request] of pending) if (request.tabId === tabId) pending.delete(id);
    temporary.delete(tabId);
    return session.update(state => { for (const key of ['sources', 'pending', 'capturing']) state[key] = state[key].filter(item => item.tabId !== tabId); }).catch(() => {});
  }
  async function contextClicked(info, tab) {
    if (!tab?.id) return;
    temporary.set(tab.id, tab.url);
    if (!['image-translation', 'capture-translation'].includes(info.menuItemId)) return;
    try { await enabled(); } catch (error) { throw Object.assign(error, { entryStep: 'entry_validation' }); }
    if (info.menuItemId === 'capture-translation') {
      try {
        const response = await entryMessage(tab.id, { type: 'BEGIN_CAPTURE' });
        if (!response?.ok) fail('The message port closed before a response was received.', 'PAGE_CONNECTION');
      } catch (error) { throw Object.assign(error, { entryStep: 'begin_capture' }); }
      return;
    }
    if (!info.srcUrl) return;
    let previousReason;
    try {
      const response = await entryMessage(tab.id, { type: 'CONTEXT_IMAGE', url: info.srcUrl }, info.frameId || 0);
      if (response?.ok) return;
      if (response?.error) throw Object.assign(new Error(response.error), { code: response.code, entryStep: 'context_image' });
      previousReason = 'message_closed';
    } catch (error) {
      if (error.entryStep) throw error;
      // An unanswered message may already have opened a task. Do not replay it.
      if (error.code === 'ENTRY_TIMEOUT') throw Object.assign(error, { entryStep: 'context_image' });
      previousReason = entryReason(error);
    }
    try { await open({ sourceKind: 'image', token: `native-${uid()}`, url: info.srcUrl }, { id: api.runtime.id, tab, frameId: info.frameId || 0 }, true); }
    catch (error) { throw Object.assign(error, { entryStep: 'open_panel', entryPreviousReason: previousReason }); }
  }
  return { handle, forgetTab, contextClicked, captureChanged, reset };
}
