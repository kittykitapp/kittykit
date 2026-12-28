import { lookup } from 'node:dns/promises'
import { createWriteStream } from 'node:fs'
import { get } from 'node:https'
import type { IncomingMessage } from 'node:http'
import { pipeline } from 'node:stream/promises'
import { Transform } from 'node:stream'
import ipaddr from 'ipaddr.js'
import { publicHost } from '../handoff.js'

const suffixes = new Map(Object.entries({
  'image/jpeg':'jpg', 'image/png':'png', 'image/webp':'webp', 'image/gif':'gif', 'image/avif':'avif',
  'video/mp4':'mp4', 'video/quicktime':'mov', 'video/webm':'webm', 'video/x-matroska':'mkv',
  'audio/mpeg':'mp3', 'audio/mp4':'m4a', 'audio/flac':'flac', 'audio/wav':'wav', 'audio/x-wav':'wav',
  'audio/ogg':'ogg', 'audio/aac':'aac', 'text/plain':'txt', 'text/vtt':'vtt', 'text/csv':'csv',
  'application/pdf':'pdf', 'application/json':'json', 'application/zip':'zip',
  'application/octet-stream':'bin',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document':'docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'xlsx',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation':'pptx',
}))

export function isPublicIP(address: string) {
  const ip = ipaddr.process(address)
  if (ip.range() !== 'unicast') return false
  return ip.kind() === 'ipv4' || ((ip.toByteArray()[0]! & 0xe0) === 0x20)
}

// Validate every hop and pin the chosen address for this connection. Use the
// original hostname for HTTPS certificate validation. No agent cookies or auth.
async function open(url: URL, signal: AbortSignal) {
  const addresses = await lookup(url.hostname, { all: true })
  signal.throwIfAborted()
  if (!addresses.length || addresses.some(a => !isPublicIP(a.address))) throw Error()
  const selected = addresses.find(a => a.family === 4) ?? addresses[0]!
  return new Promise<IncomingMessage>((resolve, reject) => {
    get(url, {
      signal, agent: false, family: selected.family,
      lookup: (_name, _options, done) => done(null, selected.address, selected.family),
      headers: { 'Accept-Encoding': 'identity' },
    }, resolve).on('error', reject)
  })
}

export async function download(raw: string, destination: string, signal: AbortSignal, limit: number) {
  let url = new URL(raw)
  for (let hops = 0; hops <= 4; hops++) {
    if (!publicHost(url.href)) throw Error()
    const response = await open(url, signal)
    const status = response.statusCode ?? 0
    const { location } = response.headers
    if ([301,302,303,307,308].includes(status) && location) {
      response.destroy()
      url = new URL(location, url)
      continue
    }
    const type = response.headers['content-type']?.split(';')[0]?.trim().toLowerCase()
    const ext = type && suffixes.get(type)
    const length = Number(response.headers['content-length'])
    if (status !== 200 || !ext || length > limit || (response.headers['content-encoding'] ?? 'identity') !== 'identity') {
      response.destroy()
      throw Error()
    }
    let bytes = 0
    const count = new Transform({
      transform(chunk, _encoding, next) {
        bytes += chunk.length
        if (bytes > limit) return next(Error())
        next(null, chunk)
      },
    })
    await pipeline(response, count, createWriteStream(destination, { flags: 'wx', mode: 0o600 }), { signal })
    if (!bytes || (Number.isFinite(length) && length !== bytes)) throw Error()
    return ext
  }
  throw Error()
}
