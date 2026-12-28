const privateNames = /(?:^|\.)(?:localhost|local|internal|home|lan|invalid|onion|test)$/
const sensitiveKey = /(?:^|[-_])(auth(?:orization|key)?|resourcekey|private|(?:access|refresh)?token|sig(?:nature)?|key|secret|password|credential|api[-_]?key|jwt|session)(?:$|[-_])/i

// A convenience check, not a guarantee of public access. We never resolve a host
// or fetch the URL. Signed links and private shares don't belong in an agent.
export function publicHost(raw: string) {
  if (!/^https:\/\/[^/]/i.test(raw) || /[\s\\\u0000-\u001f\u007f]/.test(raw)) return
  let url: URL
  try { url = new URL(raw) } catch { return }
  if (url.username || url.password || url.port) return

  const host = url.hostname.replace(/\.$/, '')
  if (!host.includes('.') || privateNames.test(host) || /^[\d.]+$/.test(host)) return
  if (host === 'kittykit.app' || host.endsWith('.kittykit.app')) return
  if ([...url.searchParams.keys()].some(key => sensitiveKey.test(key))) return
  if (/(?:^#|[?&])(?:access_token|id_token|token|key|secret|password)=/i.test(url.hash)) return

  return host
}

export const formats = ['original', 'mp3', 'mp4', 'png', 'jpeg', 'webp', 'compress'] as const
export type RequestedFormat = typeof formats[number]

export function prepareLink(raw: string, format: RequestedFormat = 'original') {
  const host = publicHost(raw)
  if (!host) return
  // Match the iPhone Shortcut and preserve the exact bytes, including +, % and &.
  const bytes = new TextEncoder().encode(raw)
  const payload = encodeURIComponent(btoa(String.fromCharCode(...bytes)))
  // The app uses the format field to distinguish MCP from the iPhone Shortcut.
  return { host, link: 'https://kittykit.app/send#share64=' + payload + '&format=' + format }
}
