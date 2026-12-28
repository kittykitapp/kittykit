import {track} from '../analytics/analytics'
import {extension, fileType, sizeLabel} from './files'

const info = document.getElementById('fileInfo') as HTMLButtonElement
const details = document.getElementById('fileDetails')!
const name = document.getElementById('name')!
const rows = details.querySelector('dl')!
const size = document.getElementById('size')!
const media = document.getElementById('media')!
export function sourceInfo(label:string){details.dataset.source=label}
let selected: {url:string, type:string, bytes:number} | undefined
let probe: HTMLMediaElement | undefined

function row(label: string, value: string) {
  const key = document.createElement('dt')
  const data = document.createElement('dd')
  key.textContent = label
  data.textContent = value
  rows.append(key,data)
}

function describe(player: HTMLMediaElement | HTMLImageElement) {
  const width = player instanceof HTMLImageElement ? player.naturalWidth : player instanceof HTMLVideoElement ? player.videoWidth : 0
  const height = player instanceof HTMLImageElement ? player.naturalHeight : player instanceof HTMLVideoElement ? player.videoHeight : 0
  if (width && height) row('Dimensions',width+' × '+height+' px')
  if (player instanceof HTMLMediaElement && Number.isFinite(player.duration)) {
    const s = Math.round(player.duration)
    const parts = [Math.floor(s/60)%60,s%60].map(n=>String(n).padStart(2,'0'))
    if (s >= 3600) parts.unshift(String(Math.floor(s/3600)))
    row('Duration',parts.join(':'))
  }
}

function fill() {
  if (!selected) return
  rows.replaceChildren()
  const {url,type,bytes} = selected
  const ext = extension(name.textContent || '').toUpperCase()
  if(details.dataset.source)row('Source',details.dataset.source)
  row('Format',ext || type || 'File')
  if (ext && type && type !== 'application/octet-stream') row('MIME type',type)
  row('Size',bytes.toLocaleString()+' bytes')
  const doc = media.querySelector<HTMLElement>('.document')
  if (doc?.dataset.pages) row('Pages',doc.dataset.pages)
  if (doc?.dataset.entries) row('Entries',doc.dataset.entries)
  const player = media.querySelector<HTMLMediaElement|HTMLImageElement>('img,video,audio')
  if (!player) return
  // Image copies keep the source dimensions. A video export may change them.
  if (player.src === url || player instanceof HTMLImageElement) {
    describe(player)
  } else if (/^(video|audio)\//.test(type)) {
    const source = probe = document.createElement(type.startsWith('video/') ? 'video' : 'audio')
    source.preload = 'metadata'
    source.onloadedmetadata = () => { if (probe === source) describe(source) }
    source.src = url
  }
}

function close() {
  if (probe) {
    probe.onloadedmetadata = null
    probe.removeAttribute('src')
    probe = undefined
  }
  if (!details.hidden) track('details_close')
  details.hidden = true
  info.setAttribute('aria-expanded','false')
  rows.replaceChildren()
}
info.onclick = () => {
  if (!details.hidden) return close()
  fill()
  details.hidden = false
  track('details_open')
  info.setAttribute('aria-expanded','true')
}
document.addEventListener('pointerdown',event=>{
  const target = event.target as Node
  if (!details.hidden && !info.contains(target) && !details.contains(target)) close()
})
document.addEventListener('keydown',event=>{
  if (details.hidden || event.key !== 'Escape') return
  event.preventDefault()
  close()
  info.focus({preventScroll:true})
})
details.querySelector('button')!.onclick = () => {
  close()
  info.focus({preventScroll:true})
}
export function clearInfo() {
  close()
  selected = undefined
  info.disabled = true
  name.textContent = size.textContent = ''
}
export function setInfo(url: string, filename: string, blob: Blob) {
  close()
  selected = {url,type:fileType(filename,blob.type),bytes:blob.size}
  name.textContent = filename
  size.textContent = sizeLabel(blob.size)
  info.setAttribute('aria-label','File details, '+size.textContent)
  info.disabled = false
}
export function refreshInfo() {
  if (!details.hidden && !probe) fill()
}
