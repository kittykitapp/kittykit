import {discover, lookupFor, fromLookup, type Candidate} from './discovery'
import {choose} from './choices'
import {assemble} from './stream'
import {publicPost} from './links'
import {limit, request, read, tooLarge, type Report, type Source} from './source'

const pageLimit = 2 * 1024 * 1024
const bigPage = 'This page is too big to inspect here. Try the file link.'
const missing = 'I found the page, but it doesn’t list a downloadable file.'

const exts: Record<string,string> = {
  'audio/mpeg':'mp3', 'audio/mp4':'m4a', 'image/jpeg':'jpg', 'video/quicktime':'mov',
  'video/x-matroska':'mkv', 'application/octet-stream':'bin',
}
async function fileFrom(source: Source, signal: AbortSignal, report: Report): Promise<File> {
  const {type, url} = source
  if (/mpegurl$/.test(type) || /\.m3u8$/i.test(url.pathname)) return assemble(source, signal, report)
  const media = /^(audio|video|image)\//.test(type) || ['application/octet-stream','application/ogg'].includes(type)
  if (!media || type.includes('svg')) {
    await source.body.cancel()
    throw Error('That link leads to a player or page. I couldn’t find a file I can open.')
  }
  let name = url.pathname.split('/').pop() || 'KittyKit'
  try { name = decodeURIComponent(name) } catch { /* Keep the path segment. */ }
  const safe = name.replace(/[\p{C}<>:"/\\|?*]/gu,'_').slice(0,140)
  const ext = exts[type] || type.split('/')[1]?.replace(/[^a-z0-9]/gi,'') || 'bin'
  name = /\.(mp[34]|m4[av]|web[mp]|png|jpe?g|apng|avif|gif|wav|ogg|opus|flac|mov|aac|mkv|heic|avi)$/i.test(safe)
    ? safe : 'KittyKit.' + ext
  const data = await read(source, signal, limit, tooLarge, report)
  return new File([data], name, {type: type === 'application/ogg' ? 'audio/ogg' : type})
}

export async function download(link: string, signal: AbortSignal, report: Report) {
  const page = new URL(publicPost(link)?.url ?? link)
  if (!/^https?:$/.test(page.protocol) || page.username || page.password) {
    throw Error('Use a public HTTP or HTTPS link without login details.')
  }
  page.hash = ''
  const lookup = lookupFor(page)
  const source = await request(lookup?.url ?? page, signal)
  let files: Candidate[]
  if (lookup || ['text/html','application/xhtml+xml','application/ld+json'].includes(source.type)) {
    report('I’m sniffing out the file…')
    const text = await (await read(source, signal, pageLimit, bigPage)).text()
    signal.throwIfAborted()
    files = lookup ? fromLookup(lookup, text) : discover(text, source.url, source.type === 'application/ld+json')
    if (!files.length) throw Error(missing)
    // Commons publishes the original exclusively on upload.wikimedia.org.
    const url = lookup?.kind === 'commons' ? files[0].url : await choose(files, source.url, signal)
    // One hop only. Never recurse through arbitrary pages, players or embeds.
    return fileFrom(await request(url, signal), signal, report)
  }
  return fileFrom(source, signal, report)
}
