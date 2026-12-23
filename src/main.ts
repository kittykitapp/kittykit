import '@fontsource/jersey-10/latin.css'
import './style.css'
import { createIcons, Link2, Clipboard, Download, X, ArrowRight } from 'lucide'
import { publicPost, RestrictedPostError, social } from './links'
import { setupInstall } from './dialog'
import { extractLink, incoming, phoneMode, shortcutInput } from './platform'
import type { Format, Output } from './media'

if (location.pathname === '/assets/share.html' || location.hash.startsWith('#pair=')) {
  const hash = location.hash.startsWith('#pair=') ? '' : location.hash
  history.replaceState(null, '', '/' + location.search + hash)
}
createIcons({ icons: { Link2, Clipboard, Download, X, ArrowRight }, inTemplates: true, attrs: { 'aria-hidden': 'true' } })
setupInstall()

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const form = el<HTMLFormElement>('convert')
const url = el<HTMLInputElement>('url')
const video = el<HTMLVideoElement>('video')
const audio = el<HTMLAudioElement>('audio')
const choices = el('choices')
const result = el('result')
const chooseVideo = el('chooseVideo')
const savedVideo = el<HTMLInputElement>('savedVideo')
let operation: AbortController | undefined
let timer: number | undefined
let shared: File | undefined
let releaseCover: (() => void) | undefined

function buttons() {
  el('paste').hidden = !!url.value
  el('clear').hidden = !url.value
  el('submit').hidden = !url.value || !!operation || !result.hidden || !el('retry').hidden || !chooseVideo.hidden
}

function warn(message: string, retry = false, offerVideo = false) {
  el('message').textContent = message
  el('notice').hidden = false
  el('retry').hidden = !retry
  chooseVideo.hidden = !offerVideo
  buttons()
}

function reset() {
  clearTimeout(timer)
  operation?.abort()
  operation = undefined
  releaseCover?.()
  video.removeAttribute('poster')
  for (const player of [video, audio]) {
    player.onerror = null
    if (player.hasAttribute('src')) {
      player.pause()
      player.removeAttribute('src')
      player.load()
    }
  }
  for (const a of choices.querySelectorAll<HTMLAnchorElement>('a[download]')) URL.revokeObjectURL(a.href)
  choices.replaceChildren()
  result.hidden = true
  el('playbackError').hidden = true
  el('status').textContent = ''
  el('progress').hidden = el('retry').hidden = el('notice').hidden = chooseVideo.hidden = true
  buttons()
}

function progress(percent: number, label: string) {
  el('progress').hidden = false
  el('phase').textContent = label + (percent > 0 && percent < 100 ? ' · ' + percent + '%' : '…')
}

function row(format: Format, resolution?: number) {
  const template = el<HTMLTemplateElement>('choice')
  const item = template.content.firstElementChild!.cloneNode(true) as HTMLLIElement
  item.querySelector(format === 'mp4' ? '.music' : '.video')!.remove()
  const title = item.querySelector('strong')!
  const detail = item.querySelector('.detail span')!
  const spinner = item.querySelector<HTMLElement>('.spinner')!
  const action = item.querySelector('a')!
  title.textContent = format === 'mp3' ? 'MP3' : 'MP4' + (resolution ? ' · ' + resolution + 'p' : '')
  detail.textContent = 'Queued'
  choices.append(item)
  return { item, title, detail, spinner, action }
}

function ready(option: ReturnType<typeof row>, file: Output) {
  const { title, detail, spinner, action } = option
  title.textContent = file.format.toUpperCase() + (file.resolution ? ' · ' + file.resolution + 'p' : '')
  const size = file.blob.size
  detail.textContent = size < 1024 ** 2 ? Math.ceil(size / 1024) + ' KB' : (size / 1024 ** 2).toFixed(1) + ' MB'
  spinner.hidden = true
  action.href = URL.createObjectURL(file.blob)
  action.download = file.name
  action.setAttribute('aria-label', 'Save ' + title.textContent)
  action.hidden = false
  el('status').textContent = title.textContent + ' ready to save'
  return action.href
}

// Some clips open on black. Read a later frame from the same local blob
// independently of the player so playback can always start at zero.
function cover(src: string) {
  const frame = document.createElement('video')
  const deadline = setTimeout(dispose, 5000)
  let frameCallback: number | undefined
  let fallback: number | undefined
  function dispose() {
    clearTimeout(deadline)
    clearTimeout(fallback)
    if (frameCallback !== undefined) frame.cancelVideoFrameCallback(frameCallback)
    frame.onloadedmetadata = frame.onseeked = frame.onerror = null
    frame.removeAttribute('src')
    frame.load()
    releaseCover = undefined
  }
  releaseCover = dispose
  frame.muted = true
  frame.playsInline = true
  frame.preload = 'auto'
  frame.onerror = dispose
  frame.onloadedmetadata = () => {
    if (!Number.isFinite(frame.duration) || frame.duration <= 0) return dispose()
    frame.currentTime = Math.min(2, frame.duration / 4)
  }
  frame.onseeked = () => {
    // WebKit can signal seeked before the new pixels are available. A paused
    // or offscreen video may also never receive a presentation callback.
    frameCallback = frame.requestVideoFrameCallback?.(drawCover)
    fallback = window.setTimeout(drawCover, 300)
  }
  function drawCover() {
    try {
      if (!frame.videoWidth || !frame.videoHeight || !video.paused || video.currentTime > 0) return
      const canvas = document.createElement('canvas')
      const scale = Math.min(1, 720 / Math.max(frame.videoHeight, frame.videoWidth))
      canvas.width = Math.round(frame.videoWidth * scale)
      canvas.height = Math.round(frame.videoHeight * scale)
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.drawImage(frame, 0, 0, canvas.width, canvas.height)
      video.poster = canvas.toDataURL('image/jpeg', .86)
    } finally { dispose() }
  }
  frame.src = src
}

function preview(file: Output) {
  const src = ready(row(file.format, file.resolution), file)
  const isAudio = file.format === 'mp3'
  video.hidden = isAudio
  audio.hidden = !isAudio
  const player = isAudio ? audio : video
  player.onerror = () => {
    player.hidden = true
    el('playbackError').hidden = false
  }
  player.src = src
  if (!isAudio) cover(src)
  el('progress').hidden = true
  result.hidden = false
}

async function load(source: string | File) {
  const controller = operation = new AbortController()
  const { signal } = controller
  const rows = new Map<number | 'mp3', ReturnType<typeof row>>()
  buttons()
  progress(-1, 'Preparing preview')
  try {
    const { prepare } = await import('./prepare')
    await prepare(source, signal, {
      progress: (percent, label) => { if (!signal.aborted) progress(percent, label) },
      preview: (first, others) => {
        preview(first)
        for (const key of others) rows.set(key, key === 'mp3' ? row('mp3') : row('mp4', key))
      },
      preparing: (key, label) => { rows.get(key)!.detail.textContent = label },
      complete: (key, file) => ready(rows.get(key)!, file),
      duplicate: key => rows.get(key)!.item.remove(),
      failed: (key, message) => {
        const option = rows.get(key)!
        option.spinner.hidden = true
        option.detail.textContent = message
        option.item.classList.add('failed')
      },
    })
  } catch (error) {
    if (signal.aborted) return
    if (error instanceof RestrictedPostError) warn(error.message, false, true)
    else warn(error instanceof Error ? error.message : 'Couldn’t prepare this video.', true)
  } finally {
    if (operation === controller) {
      operation = undefined
      el('progress').hidden = true
      buttons()
    }
  }
}

function start() {
  reset()
  const link = extractLink(url.value)
  if (!shared) {
    let parsed: URL
    try { parsed = new URL(link) } catch {
      warn('Enter a full video link starting with https://.')
      return
    }
    if (parsed.username || parsed.password || (social(parsed.hostname) && !publicPost(link))) {
      warn('Paste a full link to a single public video.')
      return
    }
    // Keep an existing Shortcut working while its previous tunnel is still
    // online. Pass only the canonical post, never the full incoming fragment.
    const active = document.querySelector<HTMLMetaElement>('meta[name="kittykat-phone"]')?.content
    if (phoneMode && active && active !== location.origin && /^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/.test(active)) {
      const video = publicPost(link)
      if (video) return location.replace(active + '/assets/share.html#url=' + encodeURIComponent(video.url))
    }
    url.value = link
  }
  url.blur()
  void load(shared ?? link)
}

function receive(data: string | File) {
  shared = typeof data === 'string' ? undefined : data
  url.readOnly = !!shared
  url.value = typeof data === 'string' ? extractLink(data) : data.name
  // Unrecognized shared text must not trigger an arbitrary network request.
  if (shared || publicPost(url.value) || /^https:\/\/[^\s]+\.(mp4|mov|m4v|webm|mkv|mp3|m4a|ogg|wav|aac|flac)(?:[?#]|$)/i.test(url.value)) return start()
  reset()
  if (!url.value) warn('No video link found. Copy a link and try again.')
}

form.onsubmit = event => {
  event.preventDefault()
  if (!el('submit').hidden) start()
}
url.oninput = () => {
  reset()
  if (publicPost(extractLink(url.value))) timer = window.setTimeout(start, 500)
}
url.onpaste = event => {
  const text = event.clipboardData?.getData('text') ?? ''
  if (extractLink(text)) {
    event.preventDefault()
    receive(text)
  }
}
function clearInput() {
  shared = undefined
  url.value = ''
  url.readOnly = false
  reset()
}
el('clear').onclick = () => {
  clearInput()
  url.focus()
}
el('paste').onclick = async () => {
  try {
    receive(await navigator.clipboard.readText())
  } catch {
    url.focus()
    warn('Paste the link directly into the field.')
  }
}
el('cancel').onclick = reset
el('retry').onclick = start
chooseVideo.onclick = () => savedVideo.click()
savedVideo.onchange = () => {
  const file = savedVideo.files?.[0]
  savedVideo.value = ''
  if (file) receive(file)
}

window.addEventListener('pagehide', clearInput)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {
    warn('Offline mode is unavailable. Try reopening KittyKat while online.')
  })
}

// Shortcuts can navigate a new tab or change the fragment of an open one.
// Keep the installed Android multipart inbox independent of URL handoffs.
async function readShare() {
  const fromInbox = new URL(location.href).searchParams.has('share')
  try {
    const data = shortcutInput() ?? await incoming()
    if (data !== undefined) receive(data)
  } catch (error) {
    if (fromInbox || (error instanceof Error && error.message.startsWith('This share'))) {
      warn(error instanceof Error ? error.message : 'Couldn’t read this share. Try again.')
    }
  }
}
void readShare()
window.addEventListener('hashchange', readShare)
