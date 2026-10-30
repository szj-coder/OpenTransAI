// Consume each UTF-16 code unit once; the final response still uses the strict full parser.
export function createPreviewParser() {
  const values = Object.create(null);
  let phase = 'prefix', prefix = '', key = null, value = '', mode = null, escape = false, hex = null, invalid = false, consumed = 0;
  const space = char => /\s/.test(char);
  const begin = next => { mode = next; value = ''; escape = false; hex = null; };
  function string(char) {
    if (hex !== null) {
      if (!/[0-9a-f]/i.test(char)) { invalid = true; return; }
      hex += char;
      if (hex.length === 4) { value += String.fromCharCode(parseInt(hex, 16)); hex = null; }
    } else if (escape) {
      escape = false;
      if (char === 'u') { hex = ''; return; }
      const escaped = { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' };
      if (!Object.hasOwn(escaped, char)) invalid = true; else value += escaped[char];
    } else if (char === '\\') escape = true;
    else if (char === '"') {
      if (mode === 'key') {
        if (!['sourceLanguage', 'targetLanguage', 'translation'].includes(value) || Object.hasOwn(values, value)) invalid = true;
        key = value; phase = 'colon';
      } else { values[key] = value; phase = 'separator'; }
      mode = null;
    } else if (char.charCodeAt(0) < 32) invalid = true;
    else value += char;
  }
  return {
    get consumedChars() { return consumed; },
    push(delta) {
      for (const char of delta.split('')) {
        consumed++;
        if (invalid || phase === 'done') continue;
        if (mode) { string(char); continue; }
        if (phase === 'prefix') {
          if (char !== '{') { prefix += char; continue; }
          if (!/^\s*(?:```(?:json)?\s*)?$/i.test(prefix)) invalid = true;
          phase = 'key'; continue;
        }
        if (space(char)) continue;
        if (phase === 'key') { if (char === '}') phase = 'done'; else if (char === '"') begin('key'); else invalid = true; }
        else if (phase === 'colon') { if (char === ':') phase = 'value'; else invalid = true; }
        else if (phase === 'value') { if (char === '"') begin('value'); else invalid = true; }
        else if (phase === 'separator') { if (char === ',') phase = 'key'; else if (char === '}') phase = 'done'; else invalid = true; }
      }
      if (invalid) return null;
      return { ...values, ...(mode === 'value' && key === 'translation' ? { translation: value.replace(/[\uD800-\uDBFF]$/, '') } : {}) };
    },
  };
}
