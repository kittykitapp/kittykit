import { publicPost } from './links'

type Share = { type: 'file'; name: string; mime: string; file?: File }
  | { type: 'link'; text: string; format?: 'mp3' | 'mp4' }
export type NativeMessage = Share
  | { type: 'progress'; percent: number; label: string; format: 'mp4' | 'mp3' }
  | { type: 'success'; name: string; size: number; format: 'mp4' | 'mp3' }
  | { type: 'error'; message: string }
  | { type: 'cancelled' }

interface Bridge {
  postMessage: (body: string) => void
  onmessage: (event: MessageEvent<string>) => void
}

export const native = (window as Window & { RiffNative?: Bridge }).RiffNative
export const post = (action: string, data = {}) => native?.postMessage(JSON.stringify({ action, ...data }))

export function extractLink(text: string) {
  const links = (text.match(/https?:\/\/[^\s<>"'\u200b-\u200f\ufeff]+/ig) ?? [])
    .map(url => url.replace(/[,.!;)\]？！。…]+$/, ''))
  return links.find(link => publicPost(link)) ?? links[0] ?? ''
}

export const phoneMode = import.meta.env.MODE === 'laptop' && location.protocol === 'https:'

// Chrome and its installed WebAPK use the same origin's cookies. A share
// starts at /receive without the private URL and can reuse the pairing.
export async function pairLaptop() {
  const key = new URLSearchParams(location.hash.slice(1)).get('pair')
  if (key) history.replaceState(null, '', location.pathname + location.search)
  const response = await fetch('./api/pair', {
    method: 'POST', credentials: 'same-origin', cache: 'no-store', redirect: 'error',
    headers: key ? { Authorization: 'Bearer ' + key } : {},
  })
  if (!response.ok) throw Error('Open the full private link in Chrome to connect to your laptop.')
}

export async function incoming(): Promise<Share | undefined> {
  const id = new URL(location.href).searchParams.get('share')
  if (id) history.replaceState(null, '', './')
  if (!('caches' in window)) {
    if (id) throw Error('Unable to read this share. Paste the link instead.')
    return
  }
  const cache = await caches.open('riff-inbox')
  for (const req of await cache.keys()) {
    const item = await cache.match(req)
    if (!item || Date.now() - Number(item.headers.get('X-Riff-Time')) > 15 * 60_000) {
      await cache.delete(req)
    }
  }
  if (!id) return
  if (/^[\da-f-]{36}$/.test(id)) {
    const key = new URL('inbox/' + id, document.baseURI)
    const item = await cache.match(key)
    if (item) {
      await cache.delete(key)
      const fileName = item.headers.get('X-Riff-File')
      if (fileName) {
        const content = await item.blob()
        const name = decodeURIComponent(fileName)
        const file = new File([content], name, { type: content.type })
        return { type: 'file', file, name, mime: file.type }
      }
      return { type: 'link', text: (await item.json()).join(' ') }
    }
  }
  throw Error('This share expired or couldn’t be read. Try sharing it again.')
}
