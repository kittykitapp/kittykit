import '@fontsource/jersey-10/latin.css'
import './style.css'
import { createIcons, Link2, Clipboard, Download, X, ArrowRight } from 'lucide'
import { publicPost, social } from './links'
import { setupInstall } from './dialog'
import { type NativeMessage, extractLink, incoming, native, pairLaptop, phoneMode, post } from './platform'
import type { Format, Output } from './media'

createIcons({ icons: { Link2, Clipboard, Download, X, ArrowRight }, inTemplates: true, attrs: { 'aria-hidden': 'true' } })
setupInstall()

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const form = el<HTMLFormElement>('convert')
const url = el<HTMLInputElement>('url')
const video = el<HTMLVideoElement>('video')
const audio = el<HTMLAudioElement>('audio')
const choices = el('choices')
const result = el('result')
const pairing = phoneMode ? pairLaptop().then(() => true, () => false) : Promise.resolve(true)
let operation: AbortController | undefined
let timer: number | undefined
let shared: Extract<NativeMessage, { type: 'file' }> | undefined
let releaseCover: (() => void) | undefined

function buttons() {
  el('paste').hidden = !!url.value
  el('clear').hidden = !url.value
  el('submit').hidden = !url.value || !!operation || !result.hidden || !el('retry').hidden
}

function warn(message: string, retry = false) {
  el('message').textContent = message
  el('notice').hidden = false
  el('retry').hidden = !retry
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
  el('progress').hidden = el('retry').hidden = el('notice').hidden = true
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
  function dispose() {
    clearTimeout(deadline)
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
    frame.currentTime = Math.min(1, frame.duration / 4)
  }
  frame.onseeked = () => {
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
    if (typeof source === 'string' && publicPost(source) && !(await pairing)) {
      throw Error('Open your private KittyKat link to reconnect to the laptop.')
    }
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
    if (!signal.aborted) warn(error instanceof Error ? error.message : 'Couldn’t prepare this video.', true)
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
    url.value = link
  }
  url.blur()
  if (native) return nativeChoices()
  void load(shared?.file ?? link)
}

function receive(data: Extract<NativeMessage, {type: 'file' | 'link'}>) {
  shared = data.type === 'file' ? data : undefined
  url.readOnly = !!shared
  url.value = data.type === 'file' ? data.name : extractLink(data.text)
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
    receive({ type: 'link', text })
  }
}
el('clear').onclick = () => {
  post('clear')
  shared = undefined
  url.value = ''
  url.readOnly = false
  reset()
  url.focus()
}
el('paste').onclick = async () => {
  if (native) return post('paste')
  try {
    receive({ type: 'link', text: await navigator.clipboard.readText() })
  } catch {
    url.focus()
    warn('Paste the link directly into the field.')
  }
}
el('cancel').onclick = () => native ? post('cancel') : reset()
el('retry').onclick = start

// The optional Android wrapper owns its own converter and writes directly
// to Downloads. Only send it a convert command on a deliberate Save tap.
function nativeChoices() {
  el('preview').hidden = true
  result.hidden = false
  for (const format of ['mp4', 'mp3'] as const) {
    const option = row(format)
    option.detail.textContent = format === 'mp4' ? 'Video' : 'Audio'
    option.spinner.hidden = option.action.hidden = true
    const button = document.createElement('button')
    button.className = 'primary'
    button.textContent = 'Save ' + format.toUpperCase()
    button.onclick = () => post('convert', { file: !!shared, url: shared ? undefined : url.value, format })
    option.item.append(button)
  }
  buttons()
}

if (native) {
  native.onmessage = event => {
    const data: NativeMessage = JSON.parse(event.data)
    switch (data.type) {
      case 'link':
      case 'file': receive(data); break
      case 'progress':
        result.hidden = true
        progress(data.percent, data.label)
        break
      case 'success': {
        reset()
        const open = document.createElement('button')
        open.textContent = 'Open file'
        open.onclick = () => post('open')
        warn('Saved ' + data.name)
        el('message').append(' ', open)
        break
      }
      case 'error': reset(); warn(data.message); break
      case 'cancelled': reset(); break
    }
  }
  post('ready')
} else {
  window.addEventListener('pagehide', () => {
    reset()
    shared = undefined
    url.readOnly = false
    url.value = ''
    buttons()
  })
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').then(async () => {
      if (!phoneMode) return
      const connected = await pairing
      const status = el('connection')
      status.hidden = false
      status.textContent = connected ? 'Connecting…' : 'Open your private KittyKat link to connect.'
      if (!connected) return
      await navigator.serviceWorker.ready
      status.textContent = 'Laptop connected'
      status.classList.add('connected')
    }).catch(() => warn('Sharing is unavailable. Try reopening KittyKat while online.'))
  }
  incoming().then(data => { if (data) receive(data) }).catch(error => {
    if (location.search || error.message.startsWith('This share')) warn(error.message)
  })
}
