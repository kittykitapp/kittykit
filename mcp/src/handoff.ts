const privateNames = /(?:^|\.)(?:localhost|local|internal|home|lan|invalid|onion|test)$/
const sensitiveKey = /(?:^|[-_])(auth(?:orization)?|(?:access|refresh)?token|sig(?:nature)?|key|secret|password|credential|api[-_]?key|jwt|session)(?:$|[-_])/i

// A convenience check, not a guarantee of public access. We never resolve a host
// or fetch the URL. Signed links and private shares don't belong in an agent.
export function prepareLink(raw: string) {
  if (!/^https:\/\/[^/]/i.test(raw) || /[\s\\\u0000-\u001f\u007f]/.test(raw)) return
  const url = URL.parse(raw)
  if (!url || url.username || url.password || url.port) return

  const host = url.hostname.replace(/\.$/, '')
  if (!host.includes('.') || privateNames.test(host) || /^[\d.]+$/.test(host)) return
  if (host === 'kittykit.app' && url.pathname.replace(/\/$/, '') === '/send') return
  if ([...url.searchParams.keys()].some(key => sensitiveKey.test(key))) return
  if (/(?:^#|[?&])(?:access_token|id_token|token|key|secret|password)=/i.test(url.hash)) return

  // Match the iPhone Shortcut and preserve the exact bytes, including +, % and &.
  const bytes = new TextEncoder().encode(raw)
  const payload = encodeURIComponent(btoa(String.fromCharCode(...bytes)))
  return { host, link: 'https://kittykit.app/send#share64=' + payload }
}
