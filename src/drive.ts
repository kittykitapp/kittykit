import {fileType, filename} from './files'
import {asFile} from './scratch'
import {fileLimit, read, request, tooLarge, type Report} from './source'

const endpoint = 'https://drive.usercontent.google.com/download'

// Keep shared-file keys between the browser and the storage provider. A single
// file may have a legacy /s/ URL or a newer /scl/fi/ URL with a link key.
export function dropboxFile(url: URL): URL | undefined {
  if (url.protocol !== 'https:' || url.port || url.username || url.password ||
      !['dropbox.com','www.dropbox.com','dl.dropboxusercontent.com'].includes(url.hostname)) return
  const match = url.pathname.match(/^\/(s|scl\/fi)\/[\w-]{10,128}\/([^/]+)$/)
  if (!match) return
  let name: string
  try { name = decodeURIComponent(match[2]) } catch { return }
  if (/[\\/\p{C}]/u.test(name) || !/\.(mp4|m4v|webm|mov|mp3|wav|m4a|ogg|flac|aac|gif|bmp|avif|png|jpe?g|webp|pdf|zip|txt|md|csv|json|docx|pptx|xlsx)$/i.test(name)) return
  const keys = url.searchParams.getAll('rlkey')
  if (keys.length > 1 || (keys.length && !/^[\w-]{1,128}$/.test(keys[0]))) return
  if (match[1] === 'scl/fi' && !keys.length) return
  const file = new URL('https://dl.dropboxusercontent.com')
  file.pathname = url.pathname
  if (keys.length) file.searchParams.set('rlkey',keys[0])
  file.searchParams.set('dl','1')
  return file
}

// Forward only the public file identifier and its optional link-sharing key.
// Folders and native Workspace documents use different download/export flows.
export function driveFile(url: URL): URL | undefined {
  if (url.protocol !== 'https:' || url.port || url.username || url.password) return
  const {hostname, pathname, searchParams} = url
  let id: string | null | undefined
  if (hostname === 'drive.google.com' || hostname === 'docs.google.com') {
    id = pathname.match(/^\/(?:u\/\d+\/)?file\/(?:u\/\d+\/)?d\/([\w-]+)(?:\/(?:view|preview|edit))?\/?$/)?.[1]
    if (!id && hostname === 'drive.google.com' && /^\/(?:u\/\d+\/)?(?:uc|open)\/?$/.test(pathname)) {
      id = searchParams.get('id')
    }
  } else if (hostname === 'drive.usercontent.google.com' && pathname === '/download') {
    id = searchParams.get('id')
  }
  const key = searchParams.get('resourcekey') ?? searchParams.get('resourceKey')
  if (!id || !/^[\w-]{10,128}$/.test(id) || (key !== null && !/^[\w-]{1,256}$/.test(key))) return
  const result = new URL(endpoint)
  result.search = new URLSearchParams({id, export: 'download'}).toString()
  if (key) result.searchParams.set('resourcekey', key)
  return result
}

const aliases = new Map([
  ['image/jpg','image/jpeg'], ['image/apng','image/png'], ['audio/mp3','audio/mpeg'],
  ['audio/x-m4a','audio/mp4'], ['video/x-m4v','video/mp4'], ['audio/x-wav','audio/wav'],
  ['audio/x-flac','audio/flac'], ['application/ogg','audio/ogg'], ['application/x-zip-compressed','application/zip'],
])

// Drive often sends a generic MIME type and hides Content-Disposition from
// JavaScript. Use byte signatures, then let the preview pipeline decode the file.
function signature(head: Uint8Array, size: number, mime: string) {
  const h = String.fromCharCode(...head)
  if (h.startsWith('\x89PNG\r\n\x1a\n')) return 'png'
  if (h.startsWith('\xff\xd8\xff')) return 'jpg'
  if (/^GIF8[79]a/.test(h)) return 'gif'
  if (h.startsWith('BM')) return 'bmp'
  if (h.startsWith('RIFF')) {
    if (h.startsWith('WEBP', 8)) return 'webp'
    if (h.startsWith('WAVE', 8)) return 'wav'
  }
  if (h.startsWith('ftyp', 4)) {
    const length = new DataView(head.buffer, head.byteOffset, head.byteLength).getUint32(0)
    if (length < 16 || length > size) return
    const brand = h.slice(8, 12)
    if (/^avi[fs]$/.test(brand)) return 'avif'
    if (brand === 'qt  ') return 'mov'
    if (/^M4[AB] $/.test(brand)) return 'm4a'
    if (/^(?:iso[m2-9]|mp4[12]|M4V |avc1|dash|MSNV)$/.test(brand)) return mime === 'audio/mp4' ? 'm4a' : 'mp4'
  }
  if (h.startsWith('\x1aE\xdf\xa3') && h.includes('webm')) return 'webm'
  if (h.startsWith('OggS')) return 'ogg'
  if (h.startsWith('fLaC')) return 'flac'
  if (h.startsWith('ID3') || (head[0] === 255 && (head[1] & 0xe6) === 0xe2)) return 'mp3'
  if (head[0] === 255 && (head[1] & 0xf6) === 0xf0) return 'aac'
  if (/^%PDF-\d\.\d/.test(h)) return 'pdf'
  if (h.startsWith('PK\x03\x04') || h.startsWith('PK\x05\x06')) return 'zip'
}

export async function checkedFile(blob: Blob, type: string, base: string): Promise<File> {
  if (!blob.size) throw Error('That file is empty.')
  if (blob.size > fileLimit) throw Error(tooLarge)
  const declared = type.split(';')[0].trim().toLowerCase()
  const mime = aliases.get(declared) ?? declared
  const head = new Uint8Array(await blob.slice(0,512).arrayBuffer())
  const ext = signature(head, blob.size, mime)
  if (!ext) throw Error('The response doesn’t contain a supported file.')
  const name = (base || 'KittyKit') + '.' + ext
  const detected = ext === 'webm' && mime === 'audio/webm' ? mime : fileType(name, '')
  if (mime && mime !== 'application/octet-stream' && mime !== detected) {
    throw Error('The file contents don’t match the reported format.')
  }
  return asFile(blob,name,detected)
}

export async function readDrive(url: URL, signal: AbortSignal, report: Report): Promise<File> {
  if (driveFile(url)?.href !== url.href) throw Error('Use a public Google Drive file link.')
  const source = await request(url, signal, 'error')
  if (/^(?:text\/|application\/(?:xhtml\+xml|json))/.test(source.type)) {
    await source.body.cancel()
    throw Error('Drive returned a page. Check that anyone with the link can download the file.')
  }
  const data = await read(source, signal, fileLimit, tooLarge, report)
  if (source.size && source.size !== data.size) throw Error('Drive returned an incomplete file.')
  const base = source.disposition ? filename(url, source.type, source.disposition).replace(/\.[^.]+$/, '') : 'KittyKit'
  const file = await checkedFile(data, source.type, base)
  signal.throwIfAborted()
  return file
}
