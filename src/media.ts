import { FFmpeg, FFFSType } from '@ffmpeg/ffmpeg'
import coreURL from '@ffmpeg/core?url'
import wasmURL from '@ffmpeg/core/wasm?url'
import { mediaUrl, publicPost, social, type Post } from './links'

export type Format = 'mp3' | 'mp4'
type Progress = (percent: number, label: string) => void
type Inputs = { file: File; audioFile?: File; qualities?: number[]; resolution?: number }
export type Output = { blob: Blob; name: string; format: Format; resolution?: number; hasAudio: boolean }
type Track = {
  index: number
  codec_type: string
  codec_name: string
  pix_fmt?: string
  channels?: number
  width?: number
  height?: number
  disposition?: { attached_pic?: number }
}

// The browser can read local files in slices, but the output and any downloaded
// input may each need several copies in memory while the worker is running.
const limit = 256 * 1024 * 1024
const input = '/input/source'
const readOptions = ['-v', 'error', '-protocol_whitelist', 'file']
const invalidMedia = 'Couldn’t read this media. Try another video link.'
const tooLarge = 'This exceeds the browser’s 256 MiB limit. Try a shorter clip.'

class MediaError extends Error {}

export async function converterURL(signal: AbortSignal) {
  if (!import.meta.env.PROD) return wasmURL
  const compressed = await fetch(wasmURL + '.bin', { signal })
  if (!compressed.ok || !compressed.body) throw Error('Converter unavailable')
  const bytes = compressed.body.pipeThrough(new DecompressionStream('gzip'))
  const wasm = await new Response(bytes, { headers: { 'Content-Type': 'application/wasm' } }).blob()
  signal.throwIfAborted()
  return URL.createObjectURL(wasm)
}

async function laptopSource(post: Post, signal: AbortSignal, progress: Progress, quality?: number, audioFile?: File): Promise<Inputs> {
  progress(-1, 'Fetching video')
  const selection = quality === undefined ? { preview: true, quality: 720 }
    : { exact: true, quality, videoOnly: !!audioFile }
  const response = await fetch('./api/source', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: post.url, format: 'mp4', ...selection }), signal,
    credentials: 'same-origin', cache: 'no-store', redirect: 'error',
  }).catch(() => {
    signal.throwIfAborted()
    throw new MediaError('Check that your laptop is awake and KittyKat is running.')
  })
  if (!response.ok) {
    const result = await response.json().catch(() => null)
    throw new MediaError(result?.message || 'The laptop could not retrieve this video.')
  }
  progress(-1, 'Receiving video')
  const data = await response.formData().catch(() => {
    signal.throwIfAborted()
    throw new MediaError('The download was interrupted. Try again.')
  })
  const main = data.get('source')
  const audio = data.get('audio') ?? audioFile ?? null
  if (!(main instanceof File) || !main.size || (audio !== null && (!(audio instanceof File) || !audio.size))) {
    throw new MediaError(invalidMedia)
  }
  if (main.size + (audio?.size ?? 0) > limit) throw new MediaError(tooLarge)
  const offered = JSON.parse(String(data.get('qualities') || '[]'))
  const qualities = Array.isArray(offered)
    ? offered.filter(q => Number.isInteger(q) && q >= 144 && q <= 4320) : []
  return {
    file: new File([main], post.platform + '-' + post.id),
    audioFile: audio ?? undefined, resolution: Number(data.get('resolution')) || undefined, qualities,
  }
}

export async function download(link: string, signal: AbortSignal, progress: Progress, quality?: number, audioFile?: File): Promise<Inputs> {
  let url: URL
  try {
    url = new URL(link)
  } catch {
    throw new MediaError('Enter a complete link to a video or audio file.')
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new MediaError('Use a public HTTP or HTTPS media link without login details.')
  }

  let name = url.pathname.split('/').pop() || 'KittyKat'
  const post = publicPost(link)
  if (social(url.hostname)) {
    if (!post) throw new MediaError('Paste a full HTTPS link to a single public video.')
    if (import.meta.env.MODE === 'laptop') return laptopSource(post, signal, progress, quality, audioFile)
    progress(-1, 'Checking ' + post.platform)
    const result = await fetch('./api/resolve', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: post.url }), signal, credentials: 'omit',
      redirect: 'error', cache: 'no-store',
    }).then(response => response.json()).catch(() => {
      signal.throwIfAborted()
      throw new MediaError('Couldn’t reach the video service. Check your connection and try again.')
    })
    const media = mediaUrl(post.platform, result.media)
    if (!media || result.platform !== post.platform) {
      throw new MediaError(result.message || 'This post did not return a downloadable file.')
    }
    url = new URL(media)
    name = post.platform + '-' + result.id
  }
  progress(-1, post ? 'Fetching ' + post.platform + ' video' : 'Connecting to source')
  const response = await fetch(url, {
    signal,
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
  }).catch(() => {
    signal.throwIfAborted()
    if (post) throw new MediaError(post.platform + ' supplied a file link, but the browser could not read it. The link may have expired or the host may restrict downloads.')
    throw new MediaError('The browser couldn’t read this link. Check your connection or try a different link.')
  })

  const size = Number(response.headers.get('content-length'))
  const type = response.headers.get('content-type') ?? ''
  if (!response.ok || !response.body || size > limit || /^(text\/|application\/(json|xhtml|xml|.*mpegurl))/i.test(type)) {
    await response.body?.cancel()
    if (!response.ok) throw new MediaError(`The source returned HTTP ${response.status}. Try a different link.`)
    if (size > limit) throw new MediaError(tooLarge)
    throw new MediaError('This link doesn’t point to a media file. Paste a direct download link.')
  }

  // Also enforce the limit for chunked transfers and incorrect Content-Length.
  let received = 0
  let last = -2
  const stream = response.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      received += chunk.byteLength
      if (received > limit) throw new MediaError(tooLarge)
      const percent = size > 0 ? Math.min(30, Math.floor(received / size * 30)) : -1
      if (percent !== last) progress(percent, 'Downloading media')
      last = percent
      controller.enqueue(chunk)
    },
  }))
  const data = await new Response(stream).blob().catch(() => {
    signal.throwIfAborted()
    throw new MediaError(received > limit ? tooLarge : 'Download interrupted. Check your connection and try again.')
  })
  try { name = decodeURIComponent(name) } catch { /* Keep the original path segment. */ }
  return { file: new File([data], name, { type }) }
}

async function tracks(ffmpeg: FFmpeg, path: string, reportName: string): Promise<Track[]> {
  // ffprobe in core 0.12.10 can return -1 on success. Check the JSON itself.
  await ffmpeg.ffprobe([
    ...readOptions, '-show_entries',
    'stream=index,codec_type,codec_name,pix_fmt,channels,width,height:stream_disposition=attached_pic',
    '-of', 'json', '-o', reportName, path,
  ])
  const report = await ffmpeg.readFile(reportName, 'utf8')
  const result = JSON.parse(String(report))
  if (!result.streams?.length) throw new MediaError(invalidMedia)
  return result.streams
}

function encodeOptions(streams: Track[], format: Format, separateAudio?: Track[]): string[] {
  const audio = (separateAudio ?? streams).find(t => t.codec_type === 'audio')
  if (separateAudio && !audio) throw new MediaError('The downloaded audio track is missing.')
  const video = streams.find(t => t.codec_type === 'video' && !t.disposition?.attached_pic)

  if (format === 'mp3') {
    if (!audio) throw new MediaError('This file has no audio track. Choose MP4 to save the video.')
    return [
      '-map', `0:${audio.index}`,
      ...(audio.codec_name === 'mp3' ? ['-c:a', 'copy'] : ['-c:a', 'libmp3lame', '-q:a', '2']),
      ...((audio.channels ?? 0) > 2 ? ['-ac', '2'] : []),
    ]
  }

  if (!video) throw new MediaError('This file has no video track. Choose MP3 to save the audio.')
  // Avoid a slow, lossy re-encode when the source codecs already work in MP4.
  const copyVideo = video.codec_name === 'h264' && video.pix_fmt === 'yuv420p'
  return [
    '-map', `0:${video.index}`, '-map', separateAudio ? '1:a:0' : '0:a:0?',
    ...(copyVideo ? ['-c:v', 'copy'] : [
      '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '22', '-pix_fmt', 'yuv420p',
      '-vf', 'pad=ceil(iw/2)*2:ceil(ih/2)*2',
    ]),
    ...(audio?.codec_name === 'aac' ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', '192k', '-ac', '2']),
    '-movflags', '+faststart',
  ]
}


export async function convert(
  source: Inputs,
  target: Format | 'preview',
  wasm: string,
  signal: AbortSignal,
  progress: Progress,
): Promise<Output> {
  signal.throwIfAborted()
  // For an audio export mount just the soundtrack at input zero. All YouTube
  // video variants reuse that same downloaded audio file.
  const { file, audioFile } = target === 'mp3' && source.audioFile ? { file: source.audioFile } : source
  if (!file.size) throw new MediaError('This file is empty. Try a different clip.')
  if (file.size + (audioFile?.size ?? 0) > limit) throw new MediaError(tooLarge)

  const ffmpeg = new FFmpeg()
  // Aborting an individual ffmpeg message leaves the encoder running. End the
  // worker itself to stop it immediately and release the whole virtual disk.
  signal.addEventListener('abort', ffmpeg.terminate, { once: true })
  let failure = 'Couldn’t load the local converter. Reopen KittyKat while online and try again.'
  const loadTimeout = setTimeout(ffmpeg.terminate, 120_000)
  try {
    progress(-1, 'Loading converter')
    await ffmpeg.load({ coreURL, wasmURL: wasm })
    clearTimeout(loadTimeout)
    failure = invalidMedia
    progress(-1, 'Reading media')
    const blobs = [{ name: 'source', data: file }]
    if (audioFile) blobs.push({ name: 'audio', data: audioFile })
    await ffmpeg.createDir('/input')
    await ffmpeg.mount(FFFSType.WORKERFS, { blobs }, '/input')
    const streams = await tracks(ffmpeg, input, 'tracks.json')
    const audio = audioFile ? await tracks(ffmpeg, '/input/audio', 'audio.json') : undefined
    const picture = streams.find(track => track.codec_type === 'video' && !track.disposition?.attached_pic)
    const format = target === 'preview' ? (picture ? 'mp4' : 'mp3') : target
    const options = encodeOptions(streams, format, audio)
    const resolution = format === 'mp4' && picture?.width && picture.height
      ? Math.min(picture.width, picture.height) : undefined
    const hasAudio = (audio ?? streams).some(t => t.codec_type === 'audio')

    const label = audioFile ? 'Merging video and audio' : `Creating ${format.toUpperCase()}`
    let last = 0
    progress(0, label)
    ffmpeg.on('progress', ({ progress: fraction }) => {
      const percent = Math.min(98, Math.floor(fraction * 98))
      if (percent > last) {
        last = percent
        progress(percent, label)
      }
    })
    failure = `Couldn’t create this ${format.toUpperCase()}. Try a shorter clip or another file.`
    const output = `result.${format}`
    const status = await ffmpeg.exec([
      ...readOptions, '-i', input, ...(audioFile ? ['-protocol_whitelist', 'file', '-i', '/input/audio'] : []),
      ...options, '-map_metadata', '-1',
      '-abort_on', 'empty_output', '-fs', String(limit), output,
    ])
    if (status !== 0) throw new MediaError(failure)
    progress(99, 'Finishing')
    const bytes = await ffmpeg.readFile(output)
    if (typeof bytes === 'string' || !bytes.length || !(bytes.buffer instanceof ArrayBuffer)) {
      throw new MediaError(failure)
    }
    // FFmpeg's -fs stops successfully at the cap. Never offer a partial file.
    if (bytes.length >= limit) throw new MediaError(tooLarge)
    const blob = new Blob([bytes.buffer], { type: format === 'mp3' ? 'audio/mpeg' : 'video/mp4' })
    const base = source.file.name.replace(/\.[^.]+$/, '').replace(/[\p{C}<>:"/\\|?*]/gu, '_').trim().slice(0, 100) || 'KittyKat'
    progress(100, 'Ready to save')
    const name = base + (resolution ? '-' + resolution + 'p' : '') + '.' + format
    return { blob, name, resolution, format, hasAudio }
  } catch (error) {
    signal.throwIfAborted()
    if (error instanceof MediaError) throw error
    throw new MediaError(failure, { cause: error })
  } finally {
    clearTimeout(loadTimeout)
    signal.removeEventListener('abort', ffmpeg.terminate)
    ffmpeg.terminate()
  }
}
