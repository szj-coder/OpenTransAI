// Shared by the extension worker and the classic scripts in the translation panel.
(() => {
  const separate = text => text
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    // HTTPServer → HTTP Server, but keep the plural suffix in IDs and URLs.
    .replace(/([A-Z])([A-Z](?!s(?:\b|_))[a-z])/g, '$1 $2');

  function identifierWords(text) {
    if (!/^[a-zA-Z][a-zA-Z0-9]*$/.test(text) || !/[a-z]/.test(text)) return;
    const words = separate(text);
    if (words !== text) return words;
  }

  function toCamelCase(text) {
    const words = separate(text.replace(/['’]/g, '')).toLowerCase().match(/[\p{L}\p{N}]+/gu);
    if (!words || !/[a-z]/i.test(text)) return;
    const capitalize = word => word[0].toUpperCase() + word.slice(1);
    const first = words[0], rest = words.slice(1).map(capitalize).join('');
    const prefix = /^\p{N}/u.test(first) ? '_' : '';
    return prefix + first + rest;
  }

  globalThis.OpenTransAIIdentifiers = Object.freeze({ identifierWords, toCamelCase });
})();
