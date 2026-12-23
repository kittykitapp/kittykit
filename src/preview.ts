import {encode, imageCopy} from './prepare'
import type {Output} from './media'
import {track} from './analytics'

const panel = document.querySelector<HTMLDialogElement>('#local')!
const media = document.getElementById('media')!
const format = document.querySelector<HTMLSelectElement>('#format')!
const download = document.querySelector<HTMLAnchorElement>('#download')!
const status = document.getElementById('converting')!
const picker = document.querySelector<HTMLInputElement>('#picker')!
const urls: string[] = []
let job = new AbortController()
let exportURL = ''

function stopExport() {
  job.abort()
  job = new AbortController()
  download.removeAttribute('href')
  status.textContent = ''
  if (exportURL) URL.revokeObjectURL(exportURL)
  exportURL = ''
}
function reset() {
  stopExport()
  media.querySelector('video,audio')?.removeAttribute('src')
  media.replaceChildren()
  format.onchange = null
  format.replaceChildren()
  for (const url of urls.splice(0)) URL.revokeObjectURL(url)
  picker.value = ''
}
function local(blob: Blob) {
  const url = URL.createObjectURL(blob)
  urls.push(url)
  return url
}
function ready(href: string, name: string) {
  download.download = name
  download.href = href
  status.textContent = ''
}
panel.onclose = reset
document.getElementById('done')!.onclick = () => panel.close()
download.onclick = () => { if (download.hasAttribute('href')) track('save_tap') }
window.addEventListener('pagehide', () => { panel.close(); reset() })

export function showFile(file: File, preview?: Output) {
  reset()
  const original = local(file)
  const source = preview ? local(preview.blob) : original
  const name = document.getElementById('name')!
  name.textContent = name.title = file.name
  const type = preview?.blob.type ?? file.type
  const player = document.createElement(type.startsWith('image/') ? 'img' : type.startsWith('audio/') ? 'audio' : 'video')
  const size = file.size < 1048576 ? Math.max(1, Math.ceil(file.size / 1024)) + ' KB' : (file.size / 1048576).toFixed(1) + ' MB'
  format.add(new Option('Original · ' + size, 'original'))
  ready(original, file.name)
  if (player instanceof HTMLImageElement) {
    player.alt = file.name
    for (const kind of ['png','jpeg','webp']) {
      if (file.type !== 'image/' + kind) format.add(new Option(kind.toUpperCase(), kind))
    }
  } else {
    player.controls = true
    if (player instanceof HTMLVideoElement) {
      player.playsInline = true
      format.add(new Option('MP4', 'mp4'))
      player.onloadedmetadata = () => {
        if (!media.contains(player)) return
        const height = preview?.resolution || Math.min(player.videoWidth, player.videoHeight)
        if (format.querySelector('[data-resize]')) return
        for (const res of [1080,720,480,360,240,144]) {
          if (res >= height) continue
          const option = new Option('MP4 · ' + res + 'p', String(res))
          option.dataset.resize = ''
          format.add(option)
        }
      }
    }
    if (preview?.hasAudio !== false) format.add(new Option('MP3', 'mp3'))
    if (preview) {
      format.value = preview.format
      ready(source, preview.name)
    }
  }
  format.onchange = async () => {
    stopExport()
    const {signal} = job
    const key = format.value
    if (key === 'original') return ready(original, file.name)
    if (preview && key === preview.format) return ready(source, preview.name)
    const report = (text: string) => { if (!signal.aborted) status.textContent = text }
    report('Preparing your download…')
    try {
      const out = player instanceof HTMLImageElement
        ? await imageCopy(player, file.name, key, signal)
        : await encode(file, key === 'mp3' ? 'mp3' : 'mp4', signal, report, Number(key) || undefined)
      signal.throwIfAborted()
      exportURL = URL.createObjectURL(out.blob)
      ready(exportURL, out.name)
      if (player instanceof HTMLMediaElement && player.error) {
        // Keep this preview usable when the next format selection releases its download URL.
        player.src = local(out.blob)
      }
      track('export_ready')
    } catch (error) {
      if (signal.aborted) return
      format.value = 'original'
      ready(original, file.name)
      report(error instanceof Error ? error.message : 'Choose another format.')
      track('export_error')
    }
  }
  player.onerror = () => {
    if (media.contains(player)) status.textContent = 'This browser can’t preview the original. Choose another format.'
  }
  player.src = source
  media.replaceChildren(player)
  if (!panel.open) panel.showModal()
  track('preview_open')
}
