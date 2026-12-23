import type {Pair} from './inspect'
import {encode} from './prepare'
import {sizeLabel} from './files'

const pair = document.getElementById('pair')!
const drop = document.getElementById('pairDrop')!
const input = document.querySelector<HTMLInputElement>('#pairFiles')!
const status = document.getElementById('offerStatus')!
const heading = drop.querySelector('strong')!
const sub = drop.querySelector('span')!
const anchors = pair.querySelectorAll('a')

function prompt() {
  heading.textContent = 'Drop both files here'
  sub.textContent = 'or click to choose them'
  input.disabled = false
  input.value = ''
  drop.classList.remove('busy','over')
}

export function clearPair() {
  pair.hidden = true
  for (const a of anchors) a.removeAttribute('href')
  input.onchange = drop.ondrop = null
  prompt()
}

drop.ondragover = e => {
  e.preventDefault()
  if (!input.disabled) drop.classList.add('over')
}
drop.ondragleave = () => drop.classList.remove('over')

// Firefox owns the downloads. A web page cannot monitor their progress or
// access the saved files until the user selects or drops them here.
export function presentPair(tracks:Pair, title:string, signal:AbortSignal, ready:(file:File)=>void) {
  pair.hidden = false
  if (matchMedia('(pointer: coarse)').matches) {
    pair.querySelector('p')!.textContent = 'Touch and hold each track to save it if your browser allows.'
    sub.textContent = 'or tap to choose them'
  }
  for (const [i,track] of [tracks.video,tracks.audio].entries()) {
    anchors[i].href = track.url
    anchors[i].querySelector('small')!.textContent = sizeLabel(track.size)
  }

  async function join(files:FileList | null) {
    drop.classList.remove('over')
    if (!files?.length || input.disabled || signal.aborted) return
    const [video,audio] = [tracks.video,tracks.audio].map(t=>Array.from(files).find(f=>f.size===t.size))
    if (files.length!==2 || !video || !audio || video===audio) {
      prompt()
      status.textContent = 'I need both complete files from this page. Select them together.'
      return
    }
    status.textContent = ''
    input.disabled = true
    drop.classList.add('busy')
    const update = (_text:string, percent?:number) => {
      heading.textContent = 'Joining your files'+(percent ? ' · '+percent+'%' : '…')
      sub.textContent = 'Keeping the original quality'
    }
    update('')
    try {
      const result = await encode(video,'join',signal,update,undefined,audio)
      signal.throwIfAborted()
      const name = title.replace(/[\p{C}<>:"/\\|?*]/gu,'_').trim().slice(0,120) || 'KittyKit'
      ready(new File([result.blob],name+'.mp4',{type:'video/mp4'}))
    } catch {
      if (signal.aborted) return
      prompt()
      status.textContent = 'I couldn’t join those tracks. Check that both downloads finished and try again.'
    }
  }
  input.onchange = () => { void join(input.files) }
  drop.ondrop = e => {
    e.preventDefault()
    void join(e.dataTransfer?.files ?? null)
  }
}
