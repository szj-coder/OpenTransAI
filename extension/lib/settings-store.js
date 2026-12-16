import { DEFAULT_SETTINGS } from './core.js';

// Bump this when the disclosed data practices change. Old decisions must not
// silently authorize new uses.
export const PRIVACY_VERSION = 1;
const emptyService = { provider: 'openai', baseUrl: '', model: '', apiKey: '' };
const denied = () => Object.assign(new Error('请先打开扩展设置，阅读并同意隐私说明。'), { code: 'DISABLED' });
const changed = () => Object.assign(new Error('已保存配置已变化，请重新打开设置后再修改。'), { code: 'CONFIG_CHANGED' });

export function createSettingsStore(storage) {
  const { local, session } = storage;
  const ready = local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
  let sessionReady, queue = Promise.resolve();
  async function trustedSession() {
    if (!session) throw Object.assign(new Error('无法访问会话存储。'), { code: 'STORAGE' });
    sessionReady ||= session.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' }).catch(error => { sessionReady = null; throw error; });
    await sessionReady;
    return session;
  }
  function serial(fn) {
    const task = queue.then(() => ready).then(fn);
    queue = task.catch(() => {});
    return task;
  }
  async function accepted() {
    await ready;
    return (await local.get('privacyConsentVersion')).privacyConsentVersion === PRIVACY_VERSION;
  }
  async function load() {
    const data = await local.get(['privacyConsentVersion', 'settings', 'configurationRevision']);
    if (data.privacyConsentVersion !== PRIVACY_VERSION) throw denied();
    const configRevision = data.configurationRevision || 'legacy';
    const { apiKey: _oldKey, thinking: _thinking, ...preferences } = data.settings || {};
    const settings = { ...DEFAULT_SETTINGS, ...emptyService, ...preferences };
    const { serviceKey } = await (await trustedSession()).get('serviceKey');
    // A stale session after an interrupted write must never send a key to a
    // different service, even if that service was previously authorized.
    if (serviceKey?.configRevision === configRevision && serviceKey.baseUrl === settings.baseUrl &&
        serviceKey.provider === settings.provider) settings.apiKey = serviceKey.apiKey;
    return { settings, configRevision };
  }
  async function persist(settings, configRevision, extra = {}) {
    const { apiKey, ...preferences } = settings;
    const area = await trustedSession();
    const previous = (await area.get('serviceKey')).serviceKey;
    if (apiKey) await area.set({ serviceKey: { configRevision, provider: settings.provider, baseUrl: settings.baseUrl, apiKey } });
    else await area.remove('serviceKey');
    try {
      await local.set({ ...extra, settings: preferences, configurationRevision: configRevision });
    } catch (error) {
      if (previous) await area.set({ serviceKey: previous });
      else await area.remove('serviceKey');
      throw error;
    }
  }
  return {
    ready, accepted,
    read: () => serial(load),
    edit: () => serial(async () => {
      if (!await accepted()) {
        const { settings } = await local.get('settings');
        return { consentRequired: true, version: PRIVACY_VERSION, hasLegacyKey: Boolean(settings?.apiKey) };
      }
      const current = await load();
      const { settingsDraft } = await (await trustedSession()).get('settingsDraft');
      const { thinking: _thinking, ...draft } = settingsDraft?.draft || {};
      return { ...current, draft: settingsDraft?.configRevision === current.configRevision ? draft : null };
    }),
    accept: version => serial(async () => {
      if (version !== PRIVACY_VERSION) throw denied();
      if (await accepted()) return load();
      const { settings: legacy } = await local.get('settings');
      const { thinking: _thinking, ...settings } = { ...DEFAULT_SETTINGS, ...emptyService, ...legacy };
      await persist(settings, crypto.randomUUID(), { privacyConsentVersion: PRIVACY_VERSION });
      return load();
    }),
    draft: (draft, configRevision) => serial(async () => {
      if ((await load()).configRevision !== configRevision) throw changed();
      const area = await trustedSession();
      if (draft) await area.set({ settingsDraft: { configRevision, draft } });
      else await area.remove('settingsDraft');
      return {};
    }),
    update: (update, revise, expected) => serial(async () => {
      const current = await load();
      if (expected !== undefined && expected !== current.configRevision) throw changed();
      const settings = update(current.settings);
      const configRevision = revise ? crypto.randomUUID() : current.configRevision;
      if (revise) {
        await persist(settings, configRevision);
        // A failed cleanup cannot restore a draft from a previous revision.
        await session.remove('settingsDraft').catch(() => {});
      } else {
        const { apiKey: _key, ...preferences } = settings;
        await local.set({ settings: preferences, configurationRevision: configRevision });
      }
      return { settings, configRevision };
    }),
    clear: revoke => serial(async () => {
      const { settings = {} } = await local.get('settings');
      const preferences = { ...emptyService, defaultLanguage: settings.defaultLanguage || DEFAULT_SETTINGS.defaultLanguage, enabled: settings.enabled !== false };
      const configRevision = crypto.randomUUID();
      const area = await trustedSession();
      await area.remove('settingsDraft');
      await persist(preferences, configRevision, revoke ? { privacyConsentVersion: 0 } : {});
      return { settings: preferences, configRevision };
    }),
  };
}
