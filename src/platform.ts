import { socialPost } from './social'
import { driveFile, dropboxFile } from './drive'
import {videoEdition} from './build'

function recognizable(link:string){
  try{
    const url=new URL(link)
    return socialPost(url)?.url || (driveFile(url) || (videoEdition && dropboxFile(url)) ? link : undefined)
  }catch{return}
}

export function extractLink(text: string) {
  // Copying a rich-text message may include both the visible URL and
  // its Markdown destination. Treat them as one link, not one long path.
  text = text.replace(/\[(https?:\/\/[^\s\]]+)\]\(\1\)/gi, '$1')
  const links = (text.match(/https?:\/\/[^\s<>"'\u200b-\u200f\ufeff]+/ig) ?? [])
    .map(url => url.replace(/[,.!;)\]？！。…’”»]+$/, ''))
  return links.find(recognizable) ?? links[0] ?? ''
}

// Prefer the explicit URL field. Android apps also put links in text or title.
// Decode only wrapped shares. Decoding an extracted URL can break signed links.
type Shared = {link:string, method:string}
function sharedLink(fields:string[],method?:string):Shared {
  for (const [index,field] of fields.entries()) {
    let text = field.trim()
    for (let pass = 0; pass < 3 && text && text.length <= 16384; pass++) {
      const link = extractLink(text)
      if (link) return {link:recognizable(link) ?? link,method:method || ['shared_url','shared_text','shared_title'][index]}
      if (!/%[\da-f]{2}/i.test(text)) break
      text = text.replace(/(?:%[\da-f]{2})+/gi, chunk => {
        try { return decodeURIComponent(chunk) } catch { return chunk }
      })
    }
  }
  throw Error('No link in that share. Copy the link from the app and paste it here.')
}

// Fragments keep the share out of HTTP requests. Older shortcuts use a query.
export function shortcutInput(): Shared | undefined {
  const page = new URL(location.href)
  const hash = new URLSearchParams(page.hash.slice(1))
  const keys = ['url','text','title']
  const params = [hash,page.searchParams].find(p => keys.some(key=>p.has(key)))
  if (!params) return
  history.replaceState(null, '', page.pathname)
  return sharedLink(keys.flatMap(key => params.getAll(key)),params===hash?'shortcut':'query')
}

export async function incoming(): Promise<Shared | File | undefined> {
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
    if (item && await cache.delete(key)) {
      const fileName = item.headers.get('X-KittyKat-File')
      if (fileName) {
        if(videoEdition)throw Error('Share a link to the file instead.')
        const content = await item.blob()
        const name = decodeURIComponent(fileName)
        return new File([content], name, { type: content.type })
      }
      return sharedLink(await item.json())
    }
  }
  throw Error('This share expired or couldn’t be read. Try sharing it again.')
}
