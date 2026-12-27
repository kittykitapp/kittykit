import {videoEdition} from '../build'
import {soundMotion} from './sound-motion'
import {track} from '../analytics/analytics'
const paths = {
  play:'M7 4.6a1 1 0 0 1 1.5-.87l12 7.4a1 1 0 0 1 0 1.74l-12 7.4A1 1 0 0 1 7 19.4Z',
  pause:'M6 5h4v14H6zM15 5h4v14h-4z',
  sound:'M11 4 6 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h3l5 4Z',
  mute:'M11 4 6 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h3l5 4Z',
  expand:'M14 10 21 3m-7 0h7v7M10 14l-7 7m7 0H3v-7',
  shrink:'M21 3l-7 7m0-7v7h7M3 21l7-7m-7 0h7v7',
}

export function clock(seconds: number) {
  if (!Number.isFinite(seconds)) return '–:––'
  const s = Math.max(0,Math.floor(seconds))
  const h = Math.floor(s/3600)
  const m = Math.floor(s/60)%60
  return (h ? h+':'+String(m).padStart(2,'0') : m)+':'+String(s%60).padStart(2,'0')
}

function icon(button: HTMLButtonElement, name: keyof typeof paths, label: string) {
  const shape = document.createElementNS('http://www.w3.org/2000/svg','svg')
  shape.setAttribute('viewBox','0 0 24 24')
  shape.setAttribute('aria-hidden','true')
  const path = document.createElementNS(shape.namespaceURI,'path')
  path.setAttribute('d',paths[name])
  shape.append(path)
  if (name==='sound' || name==='mute') {
    const waves = document.createElementNS(shape.namespaceURI,'path')
    waves.setAttribute('d',name==='sound' ? 'M15 9a4.3 4.3 0 0 1 0 6m3.5-9a8.4 8.4 0 0 1 0 12' : 'M16 9l6 6m0-6-6 6')
    shape.append(waves)
  }
  button.replaceChildren(shape)
  button.setAttribute('aria-label',label)
  button.title = label
}

export function videoPlayer(video: HTMLVideoElement | HTMLAudioElement, tool: HTMLElement, signal: AbortSignal, hasSound=true, localFile?:File) {
  const frame = document.createElement('div')
  const audio=video instanceof HTMLAudioElement
  frame.className = audio?'cinema audioDeck':'cinema waiting'
  frame.setAttribute('role','group')
  frame.setAttribute('aria-label',audio?'Audio player':'Video player')
  video.controls = false
  video.preload = 'auto'
  const controls = document.createElement('div')
  controls.className = 'transport'
  const play = document.createElement('button')
  const sound = document.createElement('button')
  const full = document.createElement('button')
  play.className = 'playback'
  sound.className = 'speaker'
  full.className = 'expand-video'
  const time = document.createElement('span')
  time.className = 'time'
  const elapsed = document.createElement('strong')
  const total = document.createElement('span')
  time.append(elapsed,total)
  const seek = document.createElement('input')
  seek.type = 'range'
  seek.min = '0'
  seek.step = '0.01'
  seek.setAttribute('aria-label','Seek')
  controls.append(play,time,seek)
  if(hasSound)controls.append(sound)
  if(!audio)controls.append(full)
  frame.append(video,controls)
  const listen=videoEdition && hasSound?soundMotion(video,frame,tool,signal,localFile):undefined
  let timer = 0
  let wasFull = false
  const milestones = new Set<number>()
  const orientation = () => audio?undefined:video.videoWidth>video.videoHeight?'landscape':video.videoWidth<video.videoHeight?'portrait':'square'
  for (const [event,name] of [['play','player_play'],['pause','player_pause'],['ended','player_finish']]) {
    video.addEventListener(event,()=>{
      if (!signal.aborted && !(event==='pause' && video.ended)) track(name,{orientation:orientation()})
    })
  }
  video.addEventListener('timeupdate',()=>{
    if (signal.aborted || video.paused || !Number.isFinite(video.duration) || !video.duration) return
    const pct = Math.floor(video.currentTime / video.duration * 4) * 25
    if ([25,50,75].includes(pct) && !milestones.has(pct)) {
      milestones.add(pct)
      track('player_progress',{progress_pct:pct,orientation:orientation()})
    }
  })
  seek.onchange = () => track('player_seek')
  function wake() {
    frame.classList.remove('quiet')
    clearTimeout(timer)
    if (!audio && !video.paused) timer = window.setTimeout(()=>{
      if (!video.paused && !controls.matches(':focus-within:has(:focus-visible),:has(:active)')) frame.classList.add('quiet')
    },2300)
  }
  function setTime() {
    const duration = video.duration
    const finite = duration > 0 && Number.isFinite(duration)
    seek.disabled = !finite
    seek.max = finite ? String(duration) : '1'
    seek.value = String(video.currentTime)
    seek.style.setProperty('--played',(finite ? video.currentTime / duration * 100 : 0)+'%')
    elapsed.textContent = clock(video.currentTime)
    total.textContent = clock(duration)
    seek.setAttribute('aria-valuetext',elapsed.textContent+' of '+total.textContent)
  }
  function playback() {
    if (video.paused || video.ended) icon(play,'play','Play')
    else icon(play,'pause','Pause')
    wake()
  }
  function volume() {
    if (video.muted || !video.volume) icon(sound,'mute','Unmute')
    else icon(sound,'sound','Mute')
  }
  function screen() {
    const active = document.fullscreenElement === frame || frame.classList.contains('wide')
    if (active!==wasFull)track(active?'player_fullscreen':'player_exit_fullscreen')
    wasFull=active
    icon(full,active ? 'shrink' : 'expand',active ? 'Exit fullscreen' : 'Fullscreen')
    wake()
  }
  async function fullscreen() {
    if (document.fullscreenElement === frame) return document.exitFullscreen()
    if (!frame.classList.contains('wide')) {
      if (document.fullscreenEnabled && frame.requestFullscreen) {
        try { await frame.requestFullscreen(); return } catch { /* Use an in-page view. */ }
      }
      const ios = video as HTMLVideoElement & {webkitEnterFullscreen?:()=>void}
      if (ios.webkitEnterFullscreen) {
        try { ios.webkitEnterFullscreen(); return } catch { /* Use an in-page view. */ }
      }
    }
    frame.classList.toggle('wide')
    screen()
  }
  function toggle() {
    // WebKit can reach the last frame with ended=true while paused is still false.
    if (!video.paused && !video.ended) return video.pause()
    if (video.ended) video.currentTime=0
    listen?.()
    void video.play().catch(()=>{if (!signal.aborted) playback()})
  }
  play.onclick = toggle
  video.onclick = () => {
    if (frame.classList.contains('quiet')) wake()
    else toggle()
  }
  sound.onclick = () => {
    video.muted = !video.muted
    track(video.muted?'player_mute':'player_unmute')
    if (video.volume === 0) video.volume = 1
    wake()
  }
  full.onclick = () => void fullscreen()
  seek.oninput = () => {
    video.currentTime = Number(seek.value)
    setTime()
    wake()
  }
  frame.onpointermove = wake
  frame.addEventListener('focusin',wake)
  frame.onkeydown = event => {
    if (event.key === 'Escape' && frame.classList.contains('wide')) {
      frame.classList.remove('wide')
      screen()
    }
    if (event.altKey || event.metaKey || event.ctrlKey) return
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault()
      track('player_seek')
      if (Number.isFinite(video.duration)) video.currentTime = Math.max(0,Math.min(video.duration,video.currentTime+(event.key==='ArrowLeft'?-5:5)))
      wake()
    }
  }
  video.addEventListener('loadedmetadata',()=>{
    if(audio)return
    const ratio = video.videoWidth/video.videoHeight
    if (!Number.isFinite(ratio) || ratio <= 0) return
    tool.style.setProperty('--movie-ratio',String(ratio))
    frame.classList.toggle('tall',ratio<1)
    frame.classList.add('sized')
    // Prompt WebKit to decode a still without starting playback.
    if (video.paused && !video.currentTime && video.duration>0.1 && video.readyState<2) video.currentTime=0.01
  })
  // A very short window can have space on either side of a vertical clip.
  // Use one tiny local frame as a soft backdrop without decoding a second video.
  video.addEventListener('loadeddata',()=>{
    if (audio || !frame.classList.contains('tall')) return
    const tint = document.createElement('canvas')
    tint.width = 12
    tint.height = 20
    tint.className = 'tint'
    tint.setAttribute('aria-hidden','true')
    tint.getContext('2d')?.drawImage(video,0,0,12,20)
    frame.querySelector('.tint')?.remove()
    frame.prepend(tint)
  })
  video.addEventListener('waiting',()=>frame.classList.add('waiting'))
  for (const event of ['playing','loadeddata','seeked','error']) {
    video.addEventListener(event,()=>frame.classList.remove('waiting'))
  }
  video.addEventListener('volumechange',volume)
  for (const event of ['timeupdate','durationchange','loadedmetadata']) video.addEventListener(event,setTime)
  for (const event of ['play','pause','ended']) video.addEventListener(event,playback)
  document.addEventListener('fullscreenchange',screen,{signal})
  signal.addEventListener('abort',()=>{
    video.pause()
    clearTimeout(timer)
    tool.style.removeProperty('--movie-ratio')
  },{once:true})
  setTime()
  volume()
  playback()
  screen()
  return frame
}
