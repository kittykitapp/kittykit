import {fileType, kindOf} from './files'
import {clearInfo, refreshInfo, setInfo} from './info'
import {details, documentPreview} from './documents'
import {Menu} from './menu'
import {videoPlayer} from './player'
import {encode, imageCopy} from './prepare'
import type {Output} from './media'
import type {Variants} from './device'
import {elapsed, failureReason, finish, formatFields, mediaContext, pageView, track} from './analytics'
import {publicPost} from './links'
import {countLink} from './counter'

const panel = document.getElementById('local')!
const entry = document.getElementById('entry')!
const route = '#/download'
const media = document.getElementById('media')!
const format = new Menu('format')
const download = document.querySelector<HTMLAnchorElement>('#download')!
const downloadLabel = download.querySelector('span')!
let startedTimer = 0
function clearStarted() {
  clearTimeout(startedTimer)
  download.classList.remove('started')
  downloadLabel.textContent = 'Download'
}
const status = document.getElementById('converting')!
const making = document.getElementById('making')!
const picker = document.querySelector<HTMLInputElement>('#picker')!
const urls: string[] = []
let job = new AbortController()
let viewing = new AbortController()
let exportURL = ''

function stopExport() {
  if (!making.hidden) track('export_cancel',{action_result:panel.hidden?'closed':'superseded'})
  clearStarted()
  making.hidden = true
  clearInfo()
  job.abort()
  job = new AbortController()
  download.removeAttribute('href')
  download.removeAttribute('download')
  download.setAttribute('aria-disabled', 'true')
  status.textContent = ''
  if (exportURL) URL.revokeObjectURL(exportURL)
  exportURL = ''
}
function reset() {
  viewing.abort()
  viewing = new AbortController()
  stopExport()
  media.querySelector('video,audio')?.removeAttribute('src')
  media.replaceChildren()
  format.clear()
  for (const url of urls.splice(0)) URL.revokeObjectURL(url)
  picker.value = ''
}
function local(blob: Blob) {
  const url = URL.createObjectURL(blob)
  urls.push(url)
  return url
}
function ready(href: string, fileName: string, blob: Blob) {
  making.hidden = true
  setInfo(href,fileName,blob)
  download.removeAttribute('aria-disabled')
  download.download = fileName
  download.href = href
  status.textContent = ''
}
// Only the view name enters history. The private file and source URL stay out of it.
function showEntry() {
  if (panel.hidden) return
  if (media.querySelector('.shared:not(.unavailable)')) track('open_cancel')
  finish()
  panel.hidden = true
  entry.hidden = false
  pageView()
  document.title = 'KittyKit'
  reset()
  entry.querySelector('form')!.focus({preventScroll:true})
  window.scrollTo(0, 0)
}
function syncView() {
  if (location.hash !== route) showEntry()
  // A refresh or a forward navigation can't recover a released file.
  else if (panel.hidden) history.replaceState(null, '', location.pathname)
}
syncView()
window.addEventListener('popstate', syncView)
window.addEventListener('pageshow', syncView)
document.getElementById('done')!.onclick = () => {
  // Focus during the tap so a phone can open the keyboard immediately.
  showEntry()
  const input = entry.querySelector('input')!
  input.value = ''
  input.focus({preventScroll:true})
  history.back()
}
download.onclick = () => {
  if (!download.hasAttribute('href')) return
  track('save_tap',formatFields(format.value))
  clearTimeout(startedTimer)
  download.classList.add('started')
  downloadLabel.textContent = 'Started'
  startedTimer = window.setTimeout(clearStarted,2000)
}
window.addEventListener('pagehide', showEntry)

function openPanel() {
  if (location.hash !== route) history.pushState(null, '', route)
  entry.hidden = true
  panel.hidden = false
  pageView()
  document.title = 'Download · KittyKit'
  panel.focus({preventScroll:true})
  window.scrollTo(0, 0)
}

// Show a shared link immediately. The pending view owns the request, so
// changing the share or leaving the page cancels it before it can update UI.
export async function openSharedLink(link: string) {
  const url = new URL(link)
  if (!['https:','http:'].includes(url.protocol) || url.username || url.password) {
    throw Error('Share a public link without login details.')
  }
  const publisher = publicPost(link)?.platform || url.hostname.replace(/^www\./,'')
  reset()
  const {signal} = job
  const card = document.createElement('div')
  card.className = 'shared'
  card.setAttribute('role','status')
  const title = document.createElement('strong')
  title.textContent = 'Opening '+publisher+'…'
  const message = document.createElement('span')
  message.textContent = 'Looking for your file…'
  card.append(title,message)
  media.replaceChildren(card)
  openPanel()
  track('link_submit')
  try {
    const result = await window.openKittyAsset(url.href,signal,text=>{
      if (!signal.aborted) message.textContent = text
    })
    signal.throwIfAborted()
    showFile(result.file,result.preview,result.variants)
    countLink()
    track('link_ready')
  } catch (error) {
    if (signal.aborted) return
    if (error instanceof DOMException && error.name === 'AbortError') return history.back()
    card.classList.add('unavailable')
    title.textContent = 'Couldn’t open '+publisher
    message.textContent = error instanceof Error ? error.message : 'Try sharing the file or a direct link.'
    if (publisher === 'Instagram') message.append(' Try sharing the file itself or a direct download link.')
    track('open_error',{reason:failureReason(message.textContent || '')})
  }
}

export function showFile(file: File, preview?: Output, variants?: Variants) {
  reset()
  mediaContext(file,!!variants)
  const original = local(file)
  const source = preview ? local(preview.blob) : original
  const type = preview?.blob.type ?? fileType(file.name,file.type)
  ready(original, file.name, file)
  const hasFormats = !!preview || ['image','video','audio'].includes(kindOf(file))
  document.getElementById('format')!.hidden = !hasFormats || (import.meta.env.MODE === 'design-kit' && kindOf(file) !== 'image')
  if (hasFormats) {
    showMedia(file, source, type, original, preview, variants)
  } else {
    const {signal} = job
    const loading = document.createElement('span')
    loading.textContent = 'Opening preview…'
    media.replaceChildren(loading)
    documentPreview(media, file, signal).then(refreshInfo).catch(() => {
      if (!signal.aborted) details(media,file)
    })
  }
  openPanel()
  track('preview_open')
}

function showMedia(file: File, source: string, type: string, original: string, preview?: Output, variants?: Variants) {
  const player = document.createElement(type.startsWith('image/') ? 'img' : type.startsWith('audio/') ? 'audio' : 'video')
  format.add('original',variants?.current ? 'MP4 · '+variants.current+'p' : 'Original')
  if (player instanceof HTMLImageElement) {
    player.alt = file.name
    for (const kind of ['png','jpeg','webp']) {
      if (file.type !== 'image/' + kind) format.add(kind, kind.toUpperCase())
    }
  } else {
    player.controls = true
    if (player instanceof HTMLAudioElement) {
      for(const [event,name] of [['play','player_play'],['pause','player_pause'],['ended','player_finish'],['seeked','player_seek']]) {
        player.addEventListener(event,()=>track(name),{signal:viewing.signal})
      }
    }
    if (player instanceof HTMLVideoElement) {
      player.playsInline = true
      if (!variants) format.add('mp4', 'MP4')
      for (const q of variants?.choices ?? []) format.add(String(q),'MP4 · '+q+'p')
      player.onloadedmetadata = () => {
        if (!media.contains(player)) return
        const height = preview?.resolution || Math.min(player.videoWidth, player.videoHeight)
        for (const res of [1080,720,480,360,240,144]) {
          if (res >= height) continue
          format.add(String(res), 'MP4 · ' + res + 'p')
        }
      }
    }
    if (preview?.hasAudio !== false && variants?.hasAudio !== false) format.add('mp3', 'MP3')
    if (preview) {
      format.select(preview.format)
      ready(source, preview.name, preview.blob)
    }
  }
  format.onChange = async key => {
    stopExport()
    const started=performance.now()
    const selected=formatFields(key)
    track('format_select',selected)
    const {signal} = job
    if (key === 'original') return ready(original, file.name, file)
    if (preview && key === preview.format) return ready(source, preview.name, preview.blob)
    const report = (_stage: string, percent = -1) => {
      if (signal.aborted) return
      making.hidden = false
      making.classList.toggle('measuring',percent < 0)
      making.style.setProperty('--progress',Math.max(0,percent)+'%')
      making.querySelector('span')!.textContent = 'Creating '+(Number(key) ? key+'p MP4' : key.toUpperCase())+(percent < 0 ? '…' : '')
      making.querySelector('strong')!.textContent = percent < 0 ? '' : percent+'%'
    }
    report('Preparing')
    try {
      const out = player instanceof HTMLImageElement
        ? await imageCopy(player, file.name, key, signal)
        : variants?.choices.includes(Number(key))
        ? await variants.get(Number(key),signal,report)
        : await encode(file, key === 'mp3' ? 'mp3' : 'mp4', signal, report, Number(key) || undefined)
      signal.throwIfAborted()
      exportURL = URL.createObjectURL(out.blob)
      ready(exportURL, out.name, out.blob)
      if (player instanceof HTMLMediaElement && player.error) {
        // Keep this preview usable when the next format selection releases its download URL.
        player.src = local(out.blob)
      }
      track('export_ready',{...selected,speed_band:elapsed(started)})
    } catch (error) {
      if (signal.aborted) return
      format.select('original')
      ready(original, file.name, file)
      status.textContent = error instanceof Error ? error.message : 'Choose another format.'
      track('export_error',{...selected,speed_band:elapsed(started),reason:failureReason(status.textContent)})
    }
  }
  player.onerror = () => {
    if (!media.contains(player)) return
    track('player_error')
    if (player instanceof HTMLImageElement) {
      document.getElementById('format')!.hidden = true
      details(media,file)
    } else status.textContent = 'This browser can’t preview the original. Choose another format.'
  }
  player.addEventListener(player instanceof HTMLImageElement ? 'load' : 'loadedmetadata',refreshInfo)
  const surface = player instanceof HTMLVideoElement ? videoPlayer(player,panel.parentElement!,viewing.signal) : player
  media.replaceChildren(surface)
  player.src = source
}
