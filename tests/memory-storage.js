export function memoryStorage(values = {}) {
  return {
    async setAccessLevel() {}, async get() { return structuredClone(values); },
    async set(next) { Object.assign(values, structuredClone(next)); }, async remove(key) { delete values[key]; },
  };
}
