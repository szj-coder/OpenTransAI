import OpenCC from '../vendor/opencc-js/full.js';

const protectedText = new RegExp(`(${[
  /^[ \t]*```[^`\r\n]*\r?\n[\s\S]*?(?:^[ \t]*```[ \t]*(?=\r?$)|(?![\s\S]))/,
  /`[^`\r\n]+`/,
  /\[无法辨认\]/,
  /(?:https?:\/\/|mailto:|www\.)(?:[^\s<>"'`|()\[\]，。！？、；（）【】]|\([^\s()]*\))+/,
  /(?<![\p{L}\p{N}._%+-])[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/,
  /(?<![\p{L}\p{N}_])[@#][\p{L}\p{N}_]+/,
].map(pattern => pattern.source).join('|')})`, 'gimu');
const han = /\p{Script=Han}/u;
const hanOnly = /^[\p{Script=Han}\p{Script=Common}\p{Script=Inherited}]+$/u;
const kanaOrHangul = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;

export const isChineseTarget = target => target === 'zh-CN' || target === 'zh-TW';

function localeFor(code) {
  if (typeof code !== 'string' || code.length > 64) return undefined;
  try { return new Intl.Locale(code); } catch { return undefined; }
}

const isChinese = locale => locale?.language === 'zh' && (!locale.script || ['Hans', 'Hant'].includes(locale.script));
export const isChineseLanguage = code => isChinese(localeFor(code));

let simplified, traditional;
function converter(targetLanguage) {
  if (targetLanguage === 'zh-CN') return simplified ||= OpenCC.Converter({ from: 'tw', to: 'cn' });
  return traditional ||= OpenCC.Converter({ from: 'cn', to: 'tw' });
}

export function convertChineseText(text, targetLanguage) {
  const convert = converter(targetLanguage);
  return text.split(protectedText).map((part, index) => index % 2 ? part : convert(part)).join('');
}

function dominantChinese(result) {
  const chinese = result?.languages?.filter(item => isChineseLanguage(item.language)) ?? [];
  if (chinese.reduce((sum, item) => sum + item.percentage, 0) > 50) return chinese.length === 1 ? chinese[0].language : 'zh';
}

export async function detectChineseSelection(i18n, text, sourceLanguage, languageHint) {
  const known = localeFor(sourceLanguage);
  if (known && known.language !== 'und') return isChinese(known) ? known.toString() : undefined;
  const prose = text.replace(protectedText, ' ').trim();
  if (!han.test(prose) || kanaOrHangul.test(prose)) return undefined;
  const detect = async input => {
    try { return await i18n?.detectLanguage?.(input); } catch { return undefined; }
  };
  const detected = await detect(prose);
  const chinese = dominantChinese(detected);
  if (detected?.isReliable) return chinese;

  // Short Han-only selections can be shared by Chinese and Japanese. Use the
  // selection's declared language when the browser result is weak.
  const hint = localeFor(languageHint);
  const onlyHan = hanOnly.test(prose);
  if (onlyHan && ['ja', 'ko'].includes(hint?.language)) return undefined;
  if (chinese || !onlyHan) return chinese;
  if (isChinese(hint)) return 'zh';
  if (!detected) return undefined;

  // Some short Simplified words are missed by CLD in their original form.
  const normalized = converter('zh-TW')(prose);
  if (normalized !== prose && dominantChinese(await detect(normalized))) return 'zh';
}
