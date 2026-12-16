export function memoryStorage(values = {}) {
  return {
    async setAccessLevel() {}, async get() { return structuredClone(values); },
    async set(next) { Object.assign(values, structuredClone(next)); }, async remove(key) { delete values[key]; },
  };
}

// Represent a consented install. Real sessions keep the active key separate
// from the persisted preferences, including across worker restarts.
export function installed(settings = {}, configurationRevision = 'initial') {
  const { apiKey, ...preferences } = settings;
  const local = { privacyConsentVersion: 1, configurationRevision, settings: preferences };
  const session = apiKey ? { serviceKey: { configRevision: configurationRevision, provider: settings.provider, baseUrl: settings.baseUrl, apiKey } } : {};
  return { local, session, storage: { local: memoryStorage(local), session: memoryStorage(session) } };
}
