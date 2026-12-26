import { socialPost } from './social'
import { driveFile, dropboxFile } from './drive'
import {videoEdition} from './build'

function recognizable(link:string){
  try{
    const url=new URL(link)
    return socialPost(url)?.url || (driveFile(url) || (videoEdition && dropboxFile(url)) ? link : undefined)
  }catch{return}
}

function usable(value:string){
  try{
    const url=new URL(value)
    return (url.protocol==='https:' || (!videoEdition && url.protocol==='http:')) && !url.username && !url.password
  }catch{return false}
}

export function extractLink(text: string) {
  // Copying a rich-text message may include both the visible URL and
  // its Markdown destination. Treat them as one link, not one long path.
  text = text.replace(/\[(https?:\/\/[^\s\]]+)\]\(\1\)/gi, '$1')
  const links = (text.match(/https?:\/\/[^\s<>"'\u200b-\u200f\ufeff]+/ig) ?? [])
    .map(value => {
      let link=value.replace(/[,.!;？！。…’”»）】]+$/,'')
      // Keep balanced punctuation in file paths, strip only enclosing brackets.
      for(const [open,close] of [['(',')'],['[',']']]){
        const excess=link.split(close).length-link.split(open).length
        if(excess>0 && link.endsWith(close))link=link.slice(0,-Math.min(excess,link.match(/[)\]]+$/)![0].length))
      }
      return link
    })
    .filter(usable)
  const direct=links.find(link=>/\.(mp4|mov|webm|mp3|wav|m4a|flac|png|jpe?g|gif|webp|avif|pdf|zip|csv|tsv|txt|json|md|markdown|docx|xlsx|pptx)$/i.test(new URL(link).pathname))
  return links.find(recognizable) ?? direct ?? links[0] ?? ''
}

// Prefer the explicit URL field. Android apps also put links in text or title.
// Decode only wrapped shares. Decoding an extracted URL can break signed links.
type Shared = {link:string, method:string}
function sharedLink(fields:string[],method?:string):Shared {
  for (const [index,field] of fields.entries()) {
    let text = field.trim()
    for (let pass = 0; pass < 3 && text && text.length <= 16384; pass++) {
      // An explicit URL can contain punctuation that belongs to a signed query.
      const exact=(index===0) && /^https?:\/\/[^\s<>"\u200b-\u200f]+$/i.test(text)
      const link=exact && usable(text) ? text : extractLink(text)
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
  // Some manually built Shortcuts concatenate a raw, already escaped address.
  if(params===hash && /^#url=https?:\/\//i.test(page.hash))return sharedLink([page.hash.slice(5)],'shortcut')
  return sharedLink(keys.map(key=>params.get(key)||''),params===hash?'shortcut':'query')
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
        const content = await item.blob()
        const name = decodeURIComponent(fileName)
        return new File([content], name, { type: content.type })
      }
      return sharedLink(await item.json())
    }
  }
  throw Error('This share expired or couldn’t be read. Try sharing it again.')
}
