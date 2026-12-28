import { socialPost } from '../sources/social'
import { driveFile, dropboxFile } from '../sources/drive'
import {adFreeEdition,videoEdition} from '../build'
import {adobeViewer,linkedAsset,shareDestination,stockPage} from '../sources/shared-sites'

import {publicHost, formats, type RequestedFormat} from '../../mcp/src/handoff'
type Shared = {link:string, method:string, format?:RequestedFormat}
const keys = ['url','text','title']
const filePath = /\.(mp4|mov|webm|mp3|wav|m4a|ogg|aac|flac|png|jpe?g|gif|webp|avif|bmp|pdf|zip|csv|tsv|txt|json|md|markdown|docx|xlsx|pptx)$/i

function priority(link:string){
  try{
    const url=new URL(link)
    if(url.protocol!=='https:' && (videoEdition || url.protocol!=='http:'))return 0
    if(url.username || url.password || !url.hostname.includes('.') && !url.hostname.includes(':') && url.hostname!=='localhost')return 0
    if(socialPost(url) || driveFile(url) || (videoEdition && (dropboxFile(url) || linkedAsset(url))))return 3
    if(videoEdition && (adobeViewer(url)||stockPage(url)))return 2
    return filePath.test(url.pathname)?2:1
  }catch{return 0}
}

// Remove message delimiters, keeping balanced parentheses in filenames and
// punctuation in signatures. Only decode an outer wrapper, never a URL's query.
function unwrap(value:string){
  // Count pairs just once, even if a message contains many closing brackets.
  const excess=new Map(['()', '[]', '{}'].map(([open,close])=>[close,value.split(close).length-value.split(open).length]))
  let link=value.replace(/[.,;:!?！？。，…’”»）】》」\p{Extended_Pictographic}\uFE0F\u200D]+$/gu,'')
  while(link){
    const close=link.slice(-1)
    const count=excess.get(close) || 0
    if(count<=0)break
    excess.set(close,count-1)
    link=link.slice(0,-1).replace(/[’”»）】》」]+$/u,'')
  }
  return link
}

function decodeLayer(value:string){
  return value.replace(/(?:%[\da-f]{2})+/gi,chunk=>{
    try{return decodeURIComponent(chunk)}catch{return chunk}
  })
}

// Recover a half-escaped post only when the original has no usable ID.
// Never reinterpret a valid query, a signed file path or an embedded URL.
function recoverPost(link:string){
  if(!/^https:\/\/(?:[\w-]+\.)?(?:youtube\.com|youtu\.be|instagram\.com|tiktok\.com|reddit\.com|redd\.it|facebook\.com|fb\.watch)\//i.test(link) ||
     !/%(?:25|3f|3d|2f|26)/i.test(link) || priority(link)===3)return link
  let candidate=link
  for(let i=0;i<2;i++){
    candidate=decodeLayer(candidate)
    if(/[\s<>\\]/.test(candidate))break
    if(priority(candidate)===3)return candidate
  }
  return link
}

function bestLink(fields:string[],method?:string):Shared|undefined {
  let best:Shared|undefined,score=0
  for(const [index,field] of fields.entries()){
    let text=field.trim()
    if(text.length>65536)continue
    for(let pass=0;pass<3 && text;pass++){
      // Unwrap the outer share before looking for bare www hosts inside it.
      if(!/https?:\/\//i.test(text) && /https?(?:%25|%3a|:%2f)/i.test(text)){
        text=decodeLayer(text)
        continue
      }
      // Rich text can put the same address in both halves of a Markdown link.
      text=text.replace(/\[(https?:\/\/[^\s\]]+)\]\(\1\)/gi,'$1')
        .replace(/[\u200b-\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/g,' ').trim()
      const matches=text.matchAll(/(?:https?:\/\/|www\.|(?:youtu\.be|youtube\.com|instagram\.com|tiktok\.com|reddit\.com|(?:[iv]\.)?redd\.it|acrobat\.adobe\.com|imgur\.com|giphy\.com|github\.com)\/)[^\s<>"'`\\]+/gi)
      let found=false
      for(const match of matches){
        const raw=match[0]
        const bare=!/^https?:/i.test(raw)
        if(bare && match.index && /[\w@.\/:]/.test(text[match.index-1]))continue
        const value=bare?'https://'+raw:raw
        const cleaned=unwrap(value)
        // A complete address can end in a literal ! or other signed character.
        // For a post permalink, remove punctuation if needed to identify its ID.
        const exact=raw===text
        const original=recoverPost(exact && (priority(value)===3 || priority(cleaned)!==3) ? value : cleaned)
        const link=videoEdition?shareDestination(original):original
        const rank=priority(link)
        if(!rank)continue
        found=true
        if(rank>score){
          best={link,method:method || 'shared_'+keys[index]}
          score=rank
        }
        // The classic file tool accepts extensionless download URLs in the
        // dedicated share field. Its caption can contain an unrelated post.
        const explicitFile=!adFreeEdition && !method
        if(rank===3 || (exact && index===0 && (rank===2 || explicitFile)))return best
      }
      if(found || !/%[\da-f]{2}/i.test(text))break
      text=decodeLayer(text)
    }
  }
  return best
}

export function extractLink(text:string){
  return bestLink([text])?.link || ''
}

function sharedLink(fields:string[],method?:string):Shared {
  const selected=bestLink(fields,method)
  if(selected)return selected
  throw Error('No link in that share. Copy the link from the app and paste it here.')
}

// Fragments keep the share out of HTTP requests. Older shortcuts use a query.
export function shortcutInput(): Shared | undefined {
  const page = new URL(location.href)
  if(page.hash.startsWith('#fetch=')){
    history.replaceState(null,'','./')
    const raw=decodeURIComponent(page.hash.slice(7))
    // Browser address bars and CDNs can collapse the second slash in a path.
    const link=raw.startsWith('www.')?'https://'+raw:raw.replace(/^https:\/{1,2}(?=[^/])/i,'https://')
    if(link.length>4096 || !publicHost(link))throw Error('Use a public HTTPS link without sign-in details. For private files, tap + instead.')
    return {link:shareDestination(link),method:'prefix'}
  }
  if(page.hash.startsWith('#share64=')){
    // No form parsing here. A literal +, &, # or % belongs to the original
    // message. Strip it from browser history before opening any provider.
    history.replaceState(null,'','./')
    let text:string
    try{
      const encoded=decodeURIComponent(page.hash.slice(9).split('&')[0])
      if(encoded.length>180000)throw Error()
      const bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))
      text=new TextDecoder('utf-8',{fatal:true}).decode(bytes)
    }catch{throw Error('This share got cut off. Copy the original link and paste it here.')}
    const split=text.lastIndexOf('\n\n')
    const shared=sharedLink(split<0?[text]:[text.slice(0,split),text.slice(split+2)],'shortcut')
    const format=formats.find(f=>page.hash.endsWith('&format='+f))
    return format ? {...shared,format,method:'mcp'} : shared
  }
  const hash = new URLSearchParams(page.hash.slice(1).replace(/\+/g,'%2B'))
  const params = [hash,page.searchParams].find(p => keys.some(key=>p.has(key)))
  if (!params) return
  history.replaceState(null, '', page.pathname)
  // Some manually built Shortcuts concatenate a raw, already escaped address.
  if(params===hash && /^#url=/i.test(page.hash)){
    const raw=page.hash.slice(5)
    if(/^https?:\/\//i.test(raw))return sharedLink([raw.replace(/%(?:0a|0d)/gi,'\n')],'shortcut')
    if(/^https?(?:%3a|%25|:%2f)/i.test(raw) && !/&(text|title)=/i.test(raw)){
      return sharedLink([raw],'shortcut')
    }
  }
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
