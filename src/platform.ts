import { publicPost } from './links'

export function extractLink(text: string) {
  const links = (text.match(/https?:\/\/[^\s<>"'\u200b-\u200f\ufeff]+/ig) ?? [])
    .map(url => url.replace(/[,.!;)\]？！。…]+$/, ''))
  return links.find(link => publicPost(link)) ?? links[0] ?? ''
}

export const phoneMode = location.protocol === 'https:'

// The signed Shortcut uses a fragment, which stays out of HTTP requests.
// Also accept ?url= and ?text= for people who built their own Shortcuts.
export function shortcutInput(): string | undefined {
  const page = new URL(location.href)
  const hash = new URLSearchParams(page.hash.slice(1))
  const params = [hash, page.searchParams].find(p => p.has('url') || p.has('text'))
  if (!params) return
  let input = [...params.getAll('url'), ...params.getAll('text')].join(' ').trim()
  history.replaceState(null, '', page.pathname)
  if (!input || input === '\uFFFC') {
    throw Error('This share arrived without a link. Choose Copy link in the video app, then paste it here.')
  }
  // URLSearchParams removes one encoding layer. A URL action can escape
  // existing percent signs again. Only ever return a validated public post.
  for (let pass = 0; pass < 3 && input.length <= 16384; pass++) {
    const link = publicPost(extractLink(input))
    if (link) return link.url
    if (!/%[\da-f]{2}/i.test(input)) break
    input = input.replace(/(?:%[\da-f]{2})+/gi, chunk => {
      try { return decodeURIComponent(chunk) } catch { return chunk }
    })
  }
  throw Error('This share has no recognizable video link. Copy the link from Instagram, YouTube or TikTok and paste it here.')
}

export async function incoming(): Promise<string | File | undefined> {
  const id = new URL(location.href).searchParams.get('share')
  if (id) history.replaceState(null, '', './')
  if (!('caches' in window)) {
    if (id) throw Error('Unable to read this share. Paste the link instead.')
    return
  }
  const cache = await caches.open('kittykat-inbox')
  for (const req of await cache.keys()) {
    const item = await cache.match(req)
    if (!item || Date.now() - Number(item.headers.get('X-KittyKat-Time')) > 15 * 60_000) {
      await cache.delete(req)
    }
  }
  if (!id) return
  if (/^[\da-f-]{36}$/.test(id)) {
    const key = new URL('inbox/' + id, document.baseURI)
    const item = await cache.match(key)
    if (item) {
      await cache.delete(key)
      const fileName = item.headers.get('X-KittyKat-File')
      if (fileName) {
        const content = await item.blob()
        const name = decodeURIComponent(fileName)
        return new File([content], name, { type: content.type })
      }
      return (await item.json()).join(' ')
    }
  }
  throw Error('This share expired or couldn’t be read. Try sharing it again.')
}
