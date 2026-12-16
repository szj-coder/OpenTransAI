import { toError, fromResponse, normalizeError } from './errors.js';
export { normalizeError };

export async function send(type, payload = {}) {
  if (!globalThis.chrome?.runtime?.id) throw toError({ code: 'EXTENSION_CONTEXT' });
  let response;
  try { response = await chrome.runtime.sendMessage({ type, ...payload }); }
  catch (error) { throw toError(error, 'CONNECTION'); }
  if (!response?.ok) throw fromResponse(response);
  return response.data;
}

export function notice(element, text, tone = '') {
  if (element.textContent === text && element.dataset.tone === tone) return;
  element.textContent = text;
  element.dataset.tone = tone;
}
