import { LANGUAGES, DEFAULT_SETTINGS, validateSettings, permissionOrigin } from './lib/core.js';
import { send, notice, normalizeError } from './lib/client.js';
import { TranslationError } from './lib/errors.js';
import { showEntryDialog } from './lib/entry-dialog.js';

// Toolbar popups size themselves. Resize only an independent extension window,
// never the user's normal browser window, when settings or feedback change height.
if (globalThis.chrome?.windows?.getCurrent) void chrome.windows.getCurrent().then(async current => {
  if (current.type !== 'popup') return;
  const tab = await chrome.tabs.getCurrent();
  if (!tab || tab.windowId !== current.id) return;
  let lastHeight;
  const fit = () => {
    const height = Math.ceil(document.body.getBoundingClientRect().height + Math.max(0, window.outerHeight - window.innerHeight));
    if (height === lastHeight) return;
    lastHeight = height;
    void chrome.windows.update(current.id, { height }).catch(() => {});
  };
  const observer = new ResizeObserver(fit); observer.observe(document.body);
  window.addEventListener('pagehide', () => observer.disconnect(), { once: true });
}).catch(() => {});

const accessToken = new URLSearchParams(location.search).get('access');
if (accessToken) {
  const main = document.querySelector('main'); main.replaceChildren();
  const title = document.createElement('h1'); title.textContent = '授权图片翻译';
  const description = document.createElement('p'), result = document.createElement('p'); result.setAttribute('role', 'status');
  const allow = document.createElement('button'); allow.textContent = '授权'; allow.className = 'save'; allow.disabled = true;
  const deny = document.createElement('button'); deny.textContent = '取消'; deny.className = 'secondary';
  main.append(title, description, allow, deny, result);
  deny.addEventListener('click', async () => { await send('ACCESS_RESULT', { token: accessToken, granted: false }).catch(() => {}); window.close(); });
  try {
    const access = await send('ACCESS_GET', { token: accessToken });
    if (access.purpose === 'capture') {
      title.textContent = '授权截图翻译'; allow.textContent = '允许全站访问';
    } else allow.textContent = '允许访问此地址';
    description.textContent = access.purpose === 'capture' ? '允许全站访问后，可以从网页浮窗直接框选截图。只有你确认的区域会发送至配置的 AI 服务。也可取消后点击扩展图标，选择“截图翻译”临时授权。' : `允许读取所选图片所在地址：${access.origins.join('、')}。只处理你明确选择的图片。`;
    allow.disabled = false;
    allow.addEventListener('click', async () => {
      if (allow.disabled) return;
      allow.disabled = true;
      try { const granted = await chrome.permissions.request({ origins: access.origins }); await send('ACCESS_RESULT', { token: accessToken, granted }); window.close(); }
      catch (error) { result.textContent = normalizeError(error).message; allow.disabled = false; }
    });
  } catch (error) { result.textContent = normalizeError(error).message; }
} else if (new URLSearchParams(location.search).has('entryError')) {
  const tabId = Number(new URLSearchParams(location.search).get('entryError'));
  let error;
  try { ({ error } = await send('ENTRY_ERROR_GET', { tabId })); } catch { /* Keep this in the toolbar popup even if the worker is unavailable. */ }
  showEntryDialog(error || { message: '这条翻译入口异常已失效。', hint: '请返回原网页重新选择图片。', details: '没有可用的当前异常记录。' }, '', true);
  const settings = document.createElement('button'); settings.textContent = '返回翻译设置'; settings.type = 'button';
  settings.addEventListener('click', async () => { await send('ENTRY_ERROR_CLEAR', { tabId }).catch(() => {}); location.replace(chrome.runtime.getURL('popup.html')); });
  document.getElementById('opentransai-entry-error').shadowRoot.querySelector('.actions').append(settings);
} else {

const $ = id => document.getElementById(id);
const form = $('settings-form');
const provider = $('provider');
const language = $('default-language');
const fields = $('fields');
const message = $('notice');
document.querySelector('.diagnostics-link').addEventListener('click', event => {
  event.preventDefault();
  void chrome.tabs.create({ url: chrome.runtime.getURL('diagnostics.html') })
    .catch(() => notice(message, '无法打开诊断日志，请重新加载扩展后重试。', 'error'));
});
let serviceProvider = 'openai';
let enabled = true;
let busy = true, configured = false, captureTab, captureReason = '当前页面不支持截图';
const captureButton = $('capture'), serviceToggle = $('service-toggle');
function renderCapture() {
  const reason = !enabled ? '请先开启翻译' : captureReason;
  captureButton.disabled = busy || Boolean(reason);
  captureButton.title = reason || '框选当前网页';
  captureButton.setAttribute('aria-description', captureButton.title);
}
async function checkCapture() {
  // Only an action popup has an originating active tab. A settings window is itself a tab.
  if (await chrome.tabs.getCurrent()) return;
  captureButton.hidden = false;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !/^https?:/.test(tab.url || '')) return;
  const reply = await chrome.tabs.sendMessage(tab.id, { type: 'CAPTURE_SUPPORTED' }, { frameId: 0 });
  if (!reply?.ok) return;
  captureTab = tab.id; captureReason = ''; renderCapture();
}
void checkCapture().catch(() => { captureReason = '当前页面不可用，请在普通网页刷新后重试'; renderCapture(); });
captureButton.addEventListener('click', async () => {
  if (busy || !captureTab || !enabled) return;
  if (!configured) {
    expand(true); notice(message, '请先保存 AI 服务配置。'); form.querySelector('input:invalid')?.focus(); return;
  }
  setBusy(true);
  try {
    await send('START_CAPTURE', { tabId: captureTab });
    window.close();
  } catch (error) { notice(message, normalizeError(error).message, 'error'); }
  finally { setBusy(false); }
});
function reveal(show) {
  $('api-key').type = show ? 'text' : 'password';
  const button = $('reveal');
  button.title = show ? '隐藏 API Key' : '显示 API Key';
  button.setAttribute('aria-label', button.title);
  button.setAttribute('aria-pressed', String(show));
}
function expand(open) {
  form.hidden = !open;
  serviceToggle.setAttribute('aria-expanded', String(open));
  $('service-name').textContent = open ? '' : configured ? savedForm.model : '未配置';
  if (!open) reveal(false);
}
serviceToggle.addEventListener('click', () => expand(form.hidden));
let savedForm, configRevision, draftVersion = 0;

for (const [value, label] of Object.entries(LANGUAGES)) language.add(new Option(label, value));
const protocolFor = value => ['openai', 'deepseek', 'custom'].includes(value) ? 'openai' : value;

function readForm() {
  return { provider: serviceProvider, baseUrl: $('base-url').value, model: $('model').value, apiKey: $('api-key').value, defaultLanguage: language.value, enabled };
}
function readDraft() {
  const { enabled: _enabled, defaultLanguage: _language, ...draft } = readForm();
  return draft;
}
function setBusy(value) {
  busy = value;
  fields.disabled = serviceToggle.disabled = language.disabled = $('enabled').disabled = $('discard-draft').disabled = value;
  renderCapture();
}
const isDirty = () => JSON.stringify(readDraft()) !== JSON.stringify(savedForm);
function draftNotice(text) {
  $('draft-state').hidden = !text;
  $('draft-notice').textContent = text;
}
function showService(settings) {
  serviceProvider = settings.provider;
  provider.value = protocolFor(settings.provider);
  $('base-url').value = settings.baseUrl;
  $('model').value = settings.model;
  $('api-key').value = settings.apiKey;
  reveal(false);
}
provider.addEventListener('change', () => {
  serviceProvider = provider.value;
});
function markDirty() {
  notice(message, '');
  if (!savedForm || busy) return;
  const version = ++draftVersion, dirty = isDirty();
  draftNotice(dirty ? '正在暂存…' : '');
  // Send immediately: toolbar popups can be destroyed without an unload callback.
  void send('SETTINGS_DRAFT_SAVE', { configRevision, draft: dirty ? { ...readDraft(), defaultLanguage: language.value } : null }).then(() => {
    if (version === draftVersion) draftNotice(dirty ? '未保存 · 已暂存' : '');
  }).catch(() => {
    if (version === draftVersion) draftNotice('草稿暂存失败，请保存配置后再关闭');
  });
}
form.addEventListener('input', markDirty);
form.addEventListener('change', markDirty);
$('discard-draft').addEventListener('click', async () => {
  if (busy) return;
  setBusy(true); ++draftVersion;
  try {
    await send('SETTINGS_DRAFT_SAVE', { configRevision, draft: null });
    showService(savedForm);
    draftNotice(''); notice(message, '');
  } catch (error) { notice(message, normalizeError(error).message, 'error'); }
  finally { setBusy(false); }
});
$('reveal').addEventListener('click', () => reveal($('api-key').type === 'password'));
async function act(testOnly) {
  if (busy) return;
  if (!form.checkValidity()) {
    form.reportValidity();
    return;
  }
  const feedback = message;
  try {
    const settings = validateSettings(readForm());
    const permission = chrome.permissions.request({ origins: [permissionOrigin(settings.baseUrl)] });
    setBusy(true);
    notice(feedback, testOnly ? '正在测试…' : '正在保存…');
    if (!await permission) throw new TranslationError(testOnly ? '未获得 API 地址访问权限，连接未测试。' : '未获得 API 地址访问权限，配置未保存。', 'PERMISSION');
    const data = await send(testOnly ? 'TEST' : 'SETTINGS_SAVE', { settings, keepLanguage: true });
    if (testOnly) notice(feedback, `连接成功 · ${(data.elapsedMs / 1000).toFixed(1)} 秒`, 'success');
    else {
      notice(message, '配置已保存。', 'success');
      window.close();
    }
  } catch (error) { notice(feedback, normalizeError(error).message, 'error'); }
  finally {
    setBusy(false);
  }
}
form.addEventListener('submit', event => { event.preventDefault(); void act(false); });
$('test').addEventListener('click', () => void act(true));

showService({ ...DEFAULT_SETTINGS, baseUrl: '' });
language.value = DEFAULT_SETTINGS.defaultLanguage;
try {
  const edit = await send('SETTINGS_EDIT');
  const { settings, draft } = edit; configRevision = edit.configRevision;
  showService({ ...settings, baseUrl: settings.apiKey ? settings.baseUrl : '' });
  enabled = settings.enabled;
  language.value = settings.defaultLanguage;
  savedForm = readDraft();
  configured = Boolean(settings.apiKey && settings.model && settings.baseUrl);
  if (draft) {
    showService(draft);
    if (isDirty()) draftNotice('未保存 · 已恢复草稿');
  }
  expand(!configured || isDirty());
  if (edit.draftUnavailable) notice(message, '暂时无法恢复或保留草稿，请保存配置后再关闭。', 'error');
  $('enabled').checked = enabled;
  setBusy(false);
} catch (error) { notice(message, normalizeError(error).message, 'error'); }

let lastLanguage = language.value;
language.addEventListener('change', async () => {
  if (busy) return;
  setBusy(true);
  try {
    const saved = await send('SET_DEFAULT_LANGUAGE', { defaultLanguage: language.value });
    lastLanguage = saved.defaultLanguage;
    notice(message, '');
  } catch (error) {
    language.value = lastLanguage;
    notice(message, normalizeError(error).message, 'error');
  } finally { setBusy(false); }
});

$('enabled').addEventListener('change', async () => {
  const toggle = $('enabled');
  if (busy) return;
  setBusy(true);
  try {
    const saved = await send('SET_ENABLED', { enabled: toggle.checked });
    enabled = saved.enabled;
    notice(message, '');
  } catch (error) { toggle.checked = enabled; notice(message, normalizeError(error).message, 'error'); }
  finally { setBusy(false); }
});

}
