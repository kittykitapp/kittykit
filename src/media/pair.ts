import type {Pair} from '../files/inspect'
import {encode} from '../files/prepare'
import {sizeLabel} from '../files/files'
import {limit} from '../sources/source'
import {track} from '../analytics/analytics'
import type {Menu} from '../ui/menu'

const pair = document.getElementById('pair')!
const drop = document.getElementById('pairDrop')!
const input = document.querySelector<HTMLInputElement>('#pairFiles')!
const status = document.getElementById('offerStatus')!
const heading = drop.querySelector('strong')!
const sub = drop.querySelector('span')!
const anchors = pair.querySelectorAll('a')
const download = document.querySelector<HTMLButtonElement>('#saveAsset')!
const menu = document.querySelector<HTMLButtonElement>('#edition')!

function busy(value:boolean) {
  input.disabled = download.disabled = menu.disabled = value
  drop.classList.toggle('busy',value)
  drop.classList.remove('over')
  input.value=''
}

export function clearPair() {
  pair.hidden = true
  download.removeAttribute('aria-controls')
  download.removeAttribute('aria-expanded')
  for (const a of anchors) a.removeAttribute('href')
  input.onchange = drop.ondrop = null
  busy(false)
}

drop.ondragover = e => {
  e.preventDefault()
  if (!input.disabled) drop.classList.add('over')
}
drop.ondragleave = () => drop.classList.remove('over')

// A page cannot monitor native downloads. The user chooses what to share back
// for a local merge or conversion. A native M4A save needs no second step.
export function presentPair(tracks:Pair, title:string, signal:AbortSignal, edition:Menu, ready:(file:File)=>void) {
  const touch=matchMedia('(pointer: coarse)').matches
  const details=document.getElementById('assetDetails')!
  const baseline=details.textContent
  edition.add('mp4','MP4 · '+tracks.height+'p')
  edition.add('m4a','M4A · Audio')
  if(tracks.audio.size<=limit)edition.add('mp3','MP3 · Audio')
  menu.hidden=download.hidden=false
  download.setAttribute('aria-controls','pair')
  for (const [i,t] of [tracks.video,tracks.audio].entries()) {
    anchors[i].href = t.url
    anchors[i].querySelector('small')!.textContent = sizeLabel(t.size)
  }
  function select() {
    busy(false)
    const video=edition.value==='mp4'
    pair.hidden=true
    download.setAttribute('aria-expanded','false')
    anchors[0].hidden=!video
    drop.hidden=edition.value==='m4a'
    input.multiple=video
    input.setAttribute('aria-label',video?'Choose the saved video and audio files':'Choose the saved audio file')
    const item=video?'each track':'the audio track'
    pair.querySelector('p')!.textContent=touch?'Touch and hold '+item+' to save it if your browser allows.':
      'Right-click '+item+' and choose “Save Link As…”'
    heading.textContent=video?'Choose both files to join them':'Choose the audio file to make an MP3'
    sub.textContent=touch?'Processed on this device':video?'or drop them here':'or drop it here'
    const bytes=tracks.audio.size+(video?tracks.video.size:0)
    details.textContent=[baseline,sizeLabel(bytes)+(edition.value==='mp3'?' source':'')].filter(Boolean).join('  ·  ')
    status.textContent=''
  }
  select()
  edition.onChange=key=>{
    select()
    track('format_select',{output_format:key})
  }
  download.onclick=()=>{
    pair.hidden=!pair.hidden
    download.setAttribute('aria-expanded',String(!pair.hidden))
    if(!pair.hidden) {
      track('save_tap',{output_format:edition.value})
      pair.scrollIntoView({block:'nearest'})
    }
  }

  async function join(files:FileList | null) {
    drop.classList.remove('over')
    if (!files?.length || input.disabled || signal.aborted || pair.hidden || drop.hidden) return
    const mp3=edition.value==='mp3'
    const [video,audio] = [tracks.video,tracks.audio].map(t=>Array.from(files).find(f=>f.size===t.size))
    if (!audio || (mp3 ? files.length!==1 : (files.length!==2 || !video || video===audio))) {
      busy(false)
      status.textContent = mp3?'Choose the complete audio file from this page.':'I need both complete files from this page. Select them together.'
      return
    }
    status.textContent = ''
    busy(true)
    const update = (_text:string, percent?:number) => {
      heading.textContent = (mp3?'Making your MP3':'Joining your files')+(percent ? ' · '+percent+'%' : '…')
      sub.textContent = mp3?'On this device':'Keeping the original quality'
    }
    update('')
    try {
      const result = mp3?await encode(audio,'mp3',signal,update):await encode(video!,'join',signal,update,undefined,audio)
      signal.throwIfAborted()
      const name = title.replace(/[\p{C}<>:"/\\|?*]/gu,'_').trim().slice(0,120) || 'KittyKit'
      ready(new File([result.blob],name+(mp3?'.mp3':'.mp4'),{type:result.blob.type}))
    } catch {
      if (signal.aborted) return
      select()
      pair.hidden=false
      download.setAttribute('aria-expanded','true')
      status.textContent = mp3?'I couldn’t read that audio file.':'I couldn’t join those tracks. Check that both downloads finished and try again.'
    }
  }
  input.onchange = () => { void join(input.files) }
  drop.ondrop = e => {
    e.preventDefault()
    void join(e.dataTransfer?.files ?? null)
  }
}
