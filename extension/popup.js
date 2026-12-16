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
// A settings or permission window can outlive the window where a user
// clears their credentials. Drop the old form and any pending approval.
chrome.storage?.onChanged?.addListener((changes, area) => {
  if (area !== 'local' || !changes.configurationRevision || changes.settings?.newValue?.baseUrl) return;
  if (document.getElementById('proceed')?.disabled || document.getElementById('agree')?.disabled) return;
  if (!changes.settings && !changes.privacyConsentVersion && document.getElementById('fields')?.disabled) return;
  const key = document.getElementById('api-key');
  if (key) key.value = '';
  location.reload();
});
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
    description.textContent = access.purpose === 'capture' ? '允许全站访问后，可以从网页浮窗直接框选截图。只有你确认的区域会发送至配置的 AI 服务。也可取消后点击扩展图标，选择“截图翻译”临时授权。' : `允许读取所选图片所在地址：${access.origins.join('、')}。图片来源会收到原图片地址。授权后将继续读取，并把图片发给你配置的 AI 服务识别和翻译。`;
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
let savedForm, configRevision, lastLanguage, consentVersion, draftVersion = 0;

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
  keyAddress = settings.baseUrl;
  $('model').value = settings.model;
  $('api-key').value = settings.apiKey;
  reveal(false);
}
provider.addEventListener('change', () => {
  serviceProvider = provider.value;
});
let keyAddress = '';
function markDirty(event) {
  if (!savedForm || busy) return;
  const address = $('base-url').value;
  if (address !== keyAddress && $('api-key').value) {
    $('api-key').value = '';
    reveal(false);
    notice(message, '地址已更改，请核对接收方并重新输入 Key。');
  } else if (event.target === provider) {
    notice(message, '切换协议会保留地址和 Key，请核对接收方。');
  } else if (event.target !== $('base-url')) notice(message, '');
  keyAddress = address;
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
    if (keyAddress !== $('base-url').value) { markDirty({ target: $('base-url') }); return; }
    const settings = validateSettings(readForm());
    const permission = chrome.permissions.request({ origins: [permissionOrigin(settings.baseUrl)] });
    setBusy(true);
    notice(feedback, testOnly ? '正在测试…' : '正在保存…');
    if (!await permission) throw new TranslationError(testOnly ? '未获得 API 地址访问权限，连接未测试。' : '未获得 API 地址访问权限，配置未保存。', 'PERMISSION');
    const data = await send(testOnly ? 'TEST' : 'SETTINGS_SAVE', { settings, keepLanguage: true, configRevision });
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

const controls = $('controls'), consent = $('consent'), confirmAction = $('confirm-action');
const diagnosticLink = document.querySelector('.diagnostics-link');
const toggle = $('enabled');
async function loadSettings() {
  setBusy(true);
  ++draftVersion;
  savedForm = null;
  draftNotice('');
  showService({ ...DEFAULT_SETTINGS, baseUrl: '', model: '' });
  const edit = await send('SETTINGS_EDIT');
  consent.hidden = !edit.consentRequired;
  controls.hidden = toggle.hidden = Boolean(edit.consentRequired);
  diagnosticLink.hidden = false;
  if (edit.consentRequired) {
    consentVersion = edit.version;
    $('legacy').hidden = $('clear-legacy').hidden = !edit.hasLegacyKey;
    return;
  }
  const { settings, draft } = edit;
  configRevision = edit.configRevision;
  showService(settings);
  enabled = toggle.checked = settings.enabled;
  lastLanguage = language.value = settings.defaultLanguage;
  savedForm = readDraft();
  configured = Boolean(settings.apiKey && settings.model && settings.baseUrl);
  if (draft) {
    showService(draft);
    if (isDirty()) draftNotice('未保存 · 已恢复草稿');
  }
  expand(!configured || isDirty());
  await checkCapture().catch(() => { captureReason = '当前页面不可用，请在普通网页刷新后重试'; });
  setBusy(false);
}
$('decline').addEventListener('click', () => window.close());
$('agree').addEventListener('click', async () => {
  $('agree').disabled = true;
  try {
    await send('PRIVACY_ACCEPT', { version: consentVersion });
    notice(message, '');
    await loadSettings();
  } catch (error) { notice(message, normalizeError(error).message, 'error'); }
  finally { $('agree').disabled = false; }
});

let pendingAction;
for (const id of ['clear-service', 'clear-legacy', 'revoke']) {
  $(id).addEventListener('click', () => {
    pendingAction = id;
    const revoke = id === 'revoke';
    $('confirm-text').textContent = (revoke ? '撤回同意会停止网页翻译，并清除' : '确认清除') +
      '服务地址、模型、Key 和草稿？诊断日志与 Chrome 网站权限需单独清理，已发送的内容无法撤回。';
    $('proceed').textContent = revoke ? '确认撤回并清除' : '确认清除';
    controls.hidden = consent.hidden = toggle.hidden = diagnosticLink.hidden = true;
    confirmAction.hidden = false;
    $('cancel-action').focus();
  });
}
$('cancel-action').addEventListener('click', () => {
  confirmAction.hidden = true;
  controls.hidden = toggle.hidden = pendingAction === 'clear-legacy';
  diagnosticLink.hidden = false;
  consent.hidden = !controls.hidden;
  $(pendingAction).focus();
});
$('proceed').addEventListener('click', async () => {
  $('proceed').disabled = $('cancel-action').disabled = true;
  try {
    await send(pendingAction === 'revoke' ? 'PRIVACY_REVOKE' : 'SETTINGS_CLEAR');
    confirmAction.hidden = true;
    await loadSettings();
    notice(message, pendingAction === 'revoke' ? '已撤回同意并清除服务配置。' : '已清除服务配置和草稿。', 'success');
  } catch (error) { notice(message, normalizeError(error).message, 'error'); }
  finally { $('proceed').disabled = $('cancel-action').disabled = false; }
});
try { await loadSettings(); }
catch (error) { notice(message, normalizeError(error).message, 'error'); }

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
