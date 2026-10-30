export async function loadContentScripts({ url = location.href, top = window === window.top } = {}) {
  const manifest = await (await fetch('/extension/manifest.json')).json();
  const page = new URL(url);
  const matches = pattern => {
    const match = /^(\*|https?):\/\/([^/]+)\/(.*)$/.exec(pattern);
    if (!match) return false;
    const [, scheme, host] = match;
    return (scheme === '*' || page.protocol === scheme + ':') && (host === '*' || page.hostname === host || (host.startsWith('*.') && (page.hostname === host.slice(2) || page.hostname.endsWith(host.slice(1)))));
  };
  for (const group of manifest.content_scripts) if ((top || group.all_frames) && group.matches.some(matches)) {
    for (const file of group.js) await import('/extension/' + file);
  }
}
