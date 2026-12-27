import {discover, lookupFor, fromLookup, type Candidate} from './discovery'
import {choose} from '../ui/choices'
import {assemble} from '../files/stream'
import {extension, filename, fileType} from '../files/files'
import {publicPost} from './links'
import {limit, request, read, tooLarge, type Report, type Source} from './source'

const pageLimit = 2 * 1024 * 1024
const bigPage = 'This page is too big to inspect here. Try the file link.'
const missing = 'I found the page, but it doesn’t list a downloadable file.'

function attachment(source: Source) {
  return /^attachment(?:;|$)/i.test(source.disposition)
}

async function fileFrom(source: Source, signal: AbortSignal, report: Report): Promise<File> {
  const {type, url, disposition} = source
  if (/mpegurl$/.test(type) || /\.m3u8$/i.test(url.pathname)) return assemble(source, signal, report)
  const name = filename(url, type, disposition)
  const suffix = extension(url.pathname)
  const isDocument = /^(text\/html|application\/(xhtml\+xml|dash\+xml|problem\+json))$/.test(type)
  const genericResponse = !type || type.startsWith('text/') || /(?:json|xml)$/.test(type)
  if (!attachment(source) && (isDocument || (genericResponse && !suffix))) {
    await source.body.cancel()
    throw Error('This looks like a page or server response. Try a direct file link.')
  }
  const data = await read(source, signal, limit, tooLarge, report)
  if (genericResponse || type === 'application/octet-stream') {
    const start = (await data.slice(0,1024).text()).trimStart()
    if (/^(?:<!doctype\s+html|<html[\s>]|<head[\s>]|<body[\s>])/i.test(start) && !attachment(source)) {
      throw Error('That link returned a web page instead of a file.')
    }
  }
  return new File([data], name, {type:fileType(name,type)})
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
  if (lookup || (!attachment(source) && ['text/html','application/xhtml+xml','application/ld+json'].includes(source.type))) {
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
