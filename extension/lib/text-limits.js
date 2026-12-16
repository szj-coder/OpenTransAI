// Shared by the module worker and classic content scripts. String offsets are
// UTF-16 code units, while a supplementary character counts as one code point.
(() => {
  const MAX_TEXT_LENGTH = 12_000;
  const MAX_TRANSLATION_LENGTH = 100_000;

  function countCharacters(text, start = 0) {
    let count = 0;
    for (let i = start; i < text.length;) {
      i += text.codePointAt(i) > 0xffff ? 2 : 1;
      count++;
    }
    return count;
  }

  function exceedsCharacterLimit(text, limit) {
    // Only the range between these bounds needs a scan.
    return text.length > limit && (text.length > 2 * limit || countCharacters(text) > limit);
  }

  const exceedsSourceLimit = text => exceedsCharacterLimit(text, MAX_TEXT_LENGTH);

  function translationErrorCode(text) {
    if (typeof text !== 'string' || !text.trim()) return 'FORMAT';
    if (exceedsCharacterLimit(text, MAX_TRANSLATION_LENGTH)) return 'LIMIT';
  }

  globalThis.OpenTransAITextLimits = Object.freeze({
    MAX_TEXT_LENGTH, MAX_TRANSLATION_LENGTH, countCharacters, exceedsCharacterLimit, exceedsSourceLimit, translationErrorCode,
  });
})();
