// Only canonical public post addresses leave the browser. Strip fragments,
// tracking parameters and any extra text supplied by the share sheet.
export type Platform = 'Instagram' | 'YouTube' | 'TikTok'
export type Post = { platform: Platform; url: string; id: string; short?: boolean }

export function social(host: string) {
  return /(^|\.)(youtube\.com|youtube-nocookie\.com|youtu\.be|instagram\.com|instagr\.am|tiktok\.com)$/i.test(host)
}

export function publicPost(input: string): Post | undefined {
  let source: URL
  try { source = new URL(input) } catch { return }
  if (source.protocol !== 'https:' || source.username || source.password || source.port) return
  const { hostname, pathname, searchParams } = source
  const host = hostname.replace(/^(www|m)\./, '')

  if (['youtube.com', 'music.youtube.com', 'youtube-nocookie.com', 'youtu.be'].includes(host)) {
    const id = host === 'youtu.be' ? pathname.match(/^\/([\w-]+)\/?$/)?.[1]
      : pathname === '/watch' ? searchParams.get('v')
      : pathname.match(/^\/(?:shorts|embed|live)\/([\w-]+)\/?$/)?.[1]
    if (id && /^[\w-]{11}$/.test(id)) {
      return { platform: 'YouTube', url: 'https://www.youtube.com/watch?v=' + id, id }
    }
  }
  if (host === 'instagram.com' || host === 'instagr.am') {
    const post = pathname.match(/^\/(?:[\w.]+\/)?(reels?|p|tv)\/([\w-]{5,32})\/?$/)
    const share = pathname.match(/^\/share\/(?:reel\/)?([\w-]{4,64})\/?$/)
    if (share) return { platform: 'Instagram', url: 'https://www.instagram.com' + pathname, id: share[1], short: true }
    if (post) {
      const kind = post[1] === 'reels' ? 'reel' : post[1]
      return { platform: 'Instagram', url: 'https://www.instagram.com/' + kind + '/' + post[2] + '/', id: post[2] }
    }
  }
  if (host === 'tiktok.com') {
    const post = pathname.match(/^\/@([\w.]{1,32})\/video\/(\d{10,24})\/?$/)
    if (post) return { platform: 'TikTok', url: 'https://www.tiktok.com/@' + post[1] + '/video/' + post[2], id: post[2] }
    const short = pathname.match(/^\/t\/([\w-]{4,32})\/?$/)
    if (short) return { platform: 'TikTok', url: 'https://www.tiktok.com' + pathname, id: short[1], short: true }
  }
  if (hostname === 'vm.tiktok.com' || hostname === 'vt.tiktok.com') {
    const short = pathname.match(/^\/([\w-]{4,32})\/?$/)
    if (short) return { platform: 'TikTok', url: source.origin + pathname, id: short[1], short: true }
  }
}

// Never direct the browser to an arbitrary URL found in a page or caption.
export function mediaUrl(platform: Platform, raw: unknown): string | undefined {
  if (typeof raw !== 'string' || raw.length > 16384) return
  let url: URL
  try { url = new URL(raw) } catch { return }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return
  const domains = {
    Instagram: ['cdninstagram.com', 'fbcdn.net'],
    TikTok: ['tiktok.com', 'tiktokcdn.com', 'tiktokcdn-us.com', 'tiktokv.com'],
    YouTube: ['googlevideo.com'],
  }
  if (domains[platform].some(domain => url.hostname.endsWith('.' + domain))) return url.href
}
