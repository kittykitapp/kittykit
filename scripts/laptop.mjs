// Local-only host for the built PWA. Only yt-dlp retrieves media here.
// The browser inspects, merges and converts the raw tracks.
import { createServer } from 'node:http'
import { createReadStream, openAsBlob } from 'node:fs'
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { extname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { spawn, execFileSync } from 'node:child_process'
import { pipeline } from 'node:stream/promises'
import { publicPost } from '../src/links.ts'
import { ensureDownloader } from './ytdlp.mjs'
import { phoneAddress } from './phone-address.mjs'

const port = 8790
const host = '127.0.0.1:' + port
const origin = 'http://' + host
const root = resolve('dist')
const executable = resolve('output/yt-dlp')
const limit = 256 * 1024 * 1024
const validQuality = quality => Number.isInteger(quality) && quality >= 144 && quality <= 4320
const previews = new Map()
const busy = new Set()
const tooLarge = 'The source exceeds 256 MiB. Try a shorter video.'
const mime = {
  '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.txt': 'text/plain',
  '.webmanifest': 'application/manifest+json', '.bin': 'application/octet-stream',
}
const assets = new Set((await readdir(root, { recursive: true }))
  .filter(name => Object.hasOwn(mime, extname(name))))

class RequestError extends Error {
  constructor(status, message, reason) {
    super(message)
    this.status = status
    this.reason = reason
  }
}

function fail(response, status, message, reason) {
  if (response.destroyed) return
  if (response.headersSent) return response.destroy()
  response.writeHead(status, { 'Content-Type': 'application/json' })
  response.end(JSON.stringify({ message, reason }))
}

async function readPost(request) {
  if (request.headers.origin !== origin) throw new RequestError(403, 'Open KittyKit on this laptop.')
  if (request.headers['content-type']?.split(';')[0] !== 'application/json') {
    throw new RequestError(415, 'Send a JSON link.')
  }
  const length = Number(request.headers['content-length'])
  if (!Number.isInteger(length) || length < 1 || length > 4096) throw new RequestError(413, 'Invalid request size.')
  let body = ''
  request.setEncoding('utf8')
  for await (const part of request) body += part
  let data
  try { data = JSON.parse(body) } catch { /* handled below */ }
  const post = typeof data?.url === 'string' && publicPost(data.url)
  if (!post || !['mp3', 'mp4'].includes(data.format)) {
    throw new RequestError(400, 'Choose MP4 or MP3 and use a public Instagram, YouTube or TikTok post.')
  }
  const quality = data.quality ?? 720
  if (!validQuality(quality)) throw new RequestError(400, 'Unknown video quality.')
  const preview = data.preview === true
  const exact = data.exact === true
  const videoOnly = data.videoOnly === true
  if ((preview && exact) || ((preview || exact) && data.format !== 'mp4') ||
      (videoOnly && (!exact || post.platform !== 'YouTube'))) {
    throw new RequestError(400, 'Invalid video selection.')
  }
  return { post, format: data.format, quality, preview, exact, videoOnly }
}

// Only follow a short share URL to another allowlisted post on that platform.
async function expand(post, signal) {
  for (let step = 0; post.short && step < 3; step++) {
    const response = await fetch(post.url, { redirect: 'manual', signal })
    await response.body?.cancel()
    const location = response.headers.get('location')
    const next = location && publicPost(new URL(location, post.url).href)
    if (!next || next.platform !== post.platform) break
    post = next
  }
  if (post.short) throw new RequestError(422, 'Paste the full URL from the public video page.')
  return post
}

const combined = 'b[ext=mp4][protocol=https][vcodec!^=hev][vcodec!^=h265][height<=?1280]/b[ext=mp4][protocol=https]/b[protocol=https]'
const video = 'bv[ext=mp4][vcodec^=avc][protocol=https]'
const audio = 'ba[ext=m4a][protocol=https]'
const compatible = 'b[ext=mp4][protocol=https][vcodec~="^(avc|h264)"]'
function exactVideo(selector, quality) {
  // Match the shorter edge exactly, including vertical Shorts.
  return `(${selector}[height=${quality}][width>=${quality}]/${selector}[width=${quality}][height>=${quality}])`
}

function selection({ post, format, quality, preview, exact, videoOnly }) {
  if (post.platform === 'YouTube') {
    // A comma downloads two untouched files. A plus would merge on the host.
    if (format === 'mp3') return audio + '/ba[protocol=https]/' + combined
    const picture = exact ? exactVideo(video, quality) : preview ? video + `[filesize<=?${limit}]` : video
    return videoOnly ? picture : picture + ',' + audio
  }
  // TikTok's standalone sound may differ from the post's actual soundtrack.
  return exact ? exactVideo(compatible, quality) : combined
}

// Keep only the downloader's own short-lived track metadata in memory. Signed
// URLs stay on the laptop. Never load a metadata file supplied by a client.
async function previewQualities(folder, post, audioSize) {
  const info = JSON.parse(await readFile(join(folder, '00001.info.json'), 'utf8'))
  if (info.id !== post.id || !Array.isArray(info.formats)) return []
  const formats = info.formats.filter(f => f.protocol === 'https' && !f.has_drm &&
    ((f.ext === 'mp4' && /^(avc|h264)/.test(f.vcodec)) || f.ext === 'm4a'))
  // Only advertise separate video tracks when the browser can reuse audio.
  const qualities = new Set()
  for (const f of formats) {
    const q = Math.min(f.width, f.height)
    if (f.ext === 'mp4' && (f.acodec === 'none') === Boolean(audioSize) && validQuality(q)
      && (!f.filesize || f.filesize + audioSize <= limit)) qualities.add(q)
  }
  if (!qualities.size) return []
  const metadata = JSON.stringify({
    id: post.id, webpage_url: post.url, title: info.title, duration: info.duration,
    extractor: info.extractor, extractor_key: info.extractor_key, formats,
  })
  const previous = previews.get(post.url)
  if (previous) {
    clearTimeout(previous.timer)
    previews.delete(post.url)
  } else if (previews.size >= 4) {
    const oldest = previews.keys().next().value
    clearTimeout(previews.get(oldest).timer)
    previews.delete(oldest)
  }
  const timer = setTimeout(() => previews.delete(post.url), 180_000).unref()
  previews.set(post.url, { metadata, timer })
  return Array.from(qualities).sort((a, b) => a - b)
}

// yt-dlp can report an empty response when Instagram shows a minimum-age
// notice. Only report an age when the signed-out media error page confirms it.
async function instagramMinimumAge(post, signal) {
  const page = await fetch(post.url, {
    redirect: 'error', credentials: 'omit', headers: { Accept: 'text/html' },
    signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
  })
  if (!page.ok || !page.headers.get('content-type')?.includes('text/html')) {
    await page.body?.cancel()
    return
  }
  let html = ''
  const decoder = new TextDecoder()
  for await (const chunk of page.body) {
    html += decoder.decode(chunk, { stream: true })
    if (html.length > 2 * 1024 * 1024) return
  }
  const error = html.match(/"failure_reason"\s*:\s*"MA"[^{}]{0,512}/)?.[0]
  if (!error || !/"page_type"\s*:\s*"MEDIA"/.test(error)) return
  const age = Number(error.match(/"restricted_age"\s*:\s*(\d{1,2})\b/)?.[1])
  if (age > 0) return age
}

async function download(post, choice, folder, signal, { quality, exact, preview }) {
  const cached = exact && previews.get(post.url)
  if (cached) await writeFile(join(folder, 'variants.json'), cached.metadata, { signal })
  signal.throwIfAborted()
  const args = [
    executable, '--ignore-config', '--no-plugin-dirs', '--no-cache-dir',
    '--no-remote-components', '--js-runtimes', 'node:' + process.execPath,
    '--no-playlist', '--playlist-items', '1', '--match-filters', '!is_live',
    '--use-extractors', 'Youtube,Instagram,TikTok',
    '--socket-timeout', '15', '--retries', '1', '--extractor-retries', '1',
    '--max-filesize', String(limit), '--check-formats', '--no-progress',
    '--no-mtime', '--fixup', 'never', '--no-simulate',
    // yt-dlp's "res" uses the shorter edge for portrait as well as landscape.
    ...(post.platform === 'YouTube' ? ['-S', 'res:' + quality + ',fps:30'] : []),
    ...(preview ? ['--write-info-json'] : []),
    '--print', 'after_move:%(width)s %(height)s %(vcodec)s %(acodec)s',
    '-o', '%(autonumber)05d.%(ext)s', '-f', choice,
    ...(cached ? ['--load-info-json', 'variants.json'] : ['--', post.url]),
  ]
  const job = spawn('python3', args, { cwd: folder, detached: true, stdio: ['ignore','pipe','pipe'] })
  let stderr = '', stdout = ''
  job.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-4096) })
  job.stdout.on('data', chunk => { stdout = (stdout + chunk).slice(-1024) })
  const terminate = () => {
    // Also stop any runtime child process when the tab closes or Cancel is pressed.
    try { process.kill(-job.pid, 'SIGKILL') } catch { /* Already stopped. */ }
  }
  signal.addEventListener('abort', terminate, { once: true })
  try {
    const code = await new Promise((done, reject) => {
      job.once('error', reject)
      job.once('close', done)
    })
    signal.throwIfAborted()
    if (/max-filesize|larger than max/i.test(stderr)) throw new RequestError(413, tooLarge)
    const names = (await readdir(folder)).filter(file => /^\d+\.(mp4|m4a|webm|mov)$/.test(file)).sort()
    const tracks = stdout.trim().split(/\r?\n/)
    if (code || !names.length || tracks.length !== names.length || names.length > 2) {
      if (post.platform === 'Instagram' && /empty media response|restricted video/i.test(stderr)) {
        const age = await instagramMinimumAge(post, signal).catch(() => undefined)
        signal.throwIfAborted()
        if (age) {
          throw new RequestError(422, 'Instagram limits this video to viewers ' + age +
            ' and older. KittyKit can’t verify your age when opening a link.', 'age_restricted')
        }
        throw new RequestError(422, 'Instagram didn’t provide this video to signed-out viewers. Try another public link.')
      }
      const reason = /403|forbidden/i.test(stderr) ? ' refused this download.'
        : /login|log in|sign in|private|restricted/i.test(stderr) ? ' requires access that this public downloader does not have.'
        : ' did not return a downloadable recording.'
      throw new RequestError(422, post.platform + reason + ' Try another public link.')
    }
    if (choice.includes(',') && (names.length !== 2 || !tracks[0].endsWith(' none') || tracks[1].split(' ')[2] !== 'none')) {
      throw new RequestError(422, 'Both video and audio tracks are required.')
    }
    const [width, height] = tracks[0].split(' ').map(Number)
    const resolution = Math.min(width, height)
    if (exact && resolution !== quality) {
      throw new RequestError(422, 'This resolution is unavailable. Choose another quality.')
    }
    if (post.platform === 'YouTube' && !preview && resolution > quality) {
      throw new RequestError(422, 'No matching resolution was available. Try a higher quality setting.')
    }
    const files = await Promise.all(names.map(file => openAsBlob(join(folder, file))))
    if (files.some(blob => !blob.size)) throw new RequestError(422, 'The source returned an empty track.')
    if (files.reduce((size, blob) => size + blob.size, 0) > limit) throw new RequestError(413, tooLarge)
    const qualities = preview
      ? await previewQualities(folder, post, files[1]?.size ?? 0).catch(() => []) : []
    return { files, resolution, qualities }
  } finally {
    signal.removeEventListener('abort', terminate)
  }
}

async function source(request, response) {
  const data = await readPost(request)
  if (busy.size >= 2) throw new RequestError(429, 'Two downloads are already running. Try again shortly.')
  const controller = new AbortController()
  busy.add(controller)
  response.once('close', () => { if (!response.writableFinished) controller.abort() })
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(180000)])
  let temp
  try {
    const post = await expand(data.post, signal)
    temp = await mkdtemp(join(tmpdir(), 'kittykat-'))
    const choice = selection(data)
    let result
    try {
      result = await download(post, choice, temp, signal, data)
    } catch (error) {
      if (!choice.includes(',') || error.status !== 422) throw error
      // Some YouTube posts only have one usable combined MP4.
      await rm(temp, { recursive: true })
      temp = await mkdtemp(join(tmpdir(), 'kittykat-'))
      const fallback = data.exact ? exactVideo(compatible, data.quality) : combined
      result = await download(post, fallback, temp, signal, data)
    }
    const { files, resolution, qualities } = result
    const body = new FormData()
    body.append('resolution', Number.isFinite(resolution) ? String(resolution) : '')
    body.append('qualities', JSON.stringify(qualities))
    files.forEach((file, i) => body.append(i ? 'audio' : 'source', file, i ? 'audio' : 'source'))
    const payload = new Response(body)
    response.writeHead(200, { 'Content-Type': payload.headers.get('Content-Type') })
    await pipeline(payload.body, response, { signal })
    console.log(post.platform, data.format, 'source bytes', files.map(file => file.size).join(' + '))
  } catch (error) {
    if (signal.aborted) return fail(response, 504, 'Download stopped or timed out. Try a shorter clip.')
    throw error
  } finally {
    busy.delete(controller)
    if (temp) await rm(temp, { recursive: true, force: true })
  }
}

const server = createServer(async (request, response) => {
  response.setHeader('Cache-Control', 'no-store')
  response.setHeader('X-Content-Type-Options', 'nosniff')
  response.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
  response.setHeader('X-Frame-Options', request.url.split('?')[0] === '/analytics.html' ? 'SAMEORIGIN' : 'DENY')
  try {
    if (request.headers.host !== host) return fail(response, 403, 'Invalid host.')
    const route = request.url.split('?')[0]
    if (route === '/api/source') {
      if (request.method !== 'POST') return fail(response, 405, 'Use POST.')
      return await source(request, response)
    }
    // Shortcuts use a fresh entry point outside the service worker's cache.
    // During a tunnel change an installed Shortcut can still hit the old
    // address. Advertise the active origin using only our own local config.
    if (route === '/assets/share.html' || route === '/' || route === '/index.html') {
      if (!['GET', 'HEAD'].includes(request.method)) return fail(response, 405, 'Use GET.')
      const [page, phone] = await Promise.all([readFile(join(root, 'index.html'), 'utf8'), phoneAddress()])
      const base = route === '/assets/share.html' ? '<base href="/">' : ''
      const active = phone ? `<meta name="kittykat-phone" content="${phone.origin}">` : ''
      response.writeHead(200, { 'Content-Type': mime['.html'] })
      return response.end(request.method === 'HEAD' ? undefined : page.replace('<head>', '<head>' + base + active))
    }
    if (route === '/assets/KittyKat.shortcut') {
      if (!['GET', 'HEAD'].includes(request.method)) return fail(response, 405, 'Use GET.')
      const phone = await phoneAddress()
      const file = phone && await readFile(phone.file).catch(() => null)
      if (!file) return fail(response, 404, 'No signed Shortcut for this address.')
      response.writeHead(200, {
        'Content-Type': 'application/octet-stream', 'Content-Length': file.length,
        'Content-Disposition': 'attachment; filename="Send to KittyKit.shortcut"',
      })
      return response.end(request.method === 'HEAD' ? undefined : file)
    }
    const asset = route.slice(1)
    if (!assets.has(asset) || !['GET','HEAD'].includes(request.method)) return fail(response, 404, 'Not found.')
    const file = join(root, asset)
    response.writeHead(200, { 'Content-Type': mime[extname(file)], 'Content-Length': (await stat(file)).size })
    if (request.method === 'HEAD') return response.end()
    await pipeline(createReadStream(file), response)
  } catch (error) {
    if (error instanceof RequestError) return fail(response, error.status, error.message, error.reason)
    if (!response.destroyed) console.error('Local source error', error.code || error.name)
    fail(response, 502, 'The local download failed. Check your connection and try again.')
  }
})

await ensureDownloader(executable)
const version = execFileSync('python3', [executable, '--ignore-config', '--version'], { encoding: 'utf8' }).trim()
server.listen(port, '127.0.0.1', () => console.log('KittyKit · yt-dlp ' + version + ' · ' + origin + '/'))
for (const event of ['SIGINT','SIGTERM']) process.once(event, () => {
  for (const job of busy) job.abort()
  server.close()
  server.closeAllConnections()
})
