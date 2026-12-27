import type {Post} from './links'
import type {Pair} from '../files/inspect'
import {videoPlayer} from '../media/player'
import {track} from '../analytics/analytics'

// No publisher iframe. Only preview actual tracks, on a user gesture.
export function postPreview(media:HTMLElement, source:Post, pair:Pair,
  signal:AbortSignal, unavailable:()=>void) {
  const button=document.createElement('button')
  button.type='button'
  button.className='post-play'
  button.setAttribute('aria-label','Preview video')
  const poster=new Image()
  poster.referrerPolicy='no-referrer'
  poster.alt=''
  poster.crossOrigin='anonymous'
  poster.onerror=()=>poster.remove()
  poster.src='https://i.ytimg.com/vi/'+source.id+'/hqdefault.jpg'
  const label=document.createElement('span')
  label.textContent='Preview'
  button.append(poster,label)
  media.replaceChildren(button)
  button.onclick=()=>{
    track('preview_tap')
    playTracks(media,pair,signal,unavailable)
  }
}

// A native element may be able to play a file even if JavaScript cannot read
// its bytes. Keep both tracks on the publisher and release them on navigation.
function playTracks(media:HTMLElement,pair:Pair,signal:AbortSignal,unavailable:()=>void) {
  const controller=new AbortController()
  const local=controller.signal
  const video=document.createElement('video')
  const sound=new Audio()
  video.playsInline=true
  media.replaceChildren(videoPlayer(video,document.querySelector<HTMLElement>('.tool')!,local))
  const release=()=>{
    controller.abort()
    for(const el of [sound,video]){
      el.pause()
      el.removeAttribute('src')
      el.load()
    }
  }
  signal.addEventListener('abort',release,{once:true})
  function fail(){
    if(local.aborted)return
    signal.removeEventListener('abort',release)
    release()
    unavailable()
  }
  const sync=()=>{
    if(sound.readyState && Math.abs(video.currentTime-sound.currentTime)>0.2)sound.currentTime=video.currentTime
  }
  function startSound(){
    if(local.aborted||video.paused||video.seeking)return
    sync()
    if(sound.paused)void sound.play().catch(e=>{if(e.name!=='AbortError')fail()})
  }
  const pauseSound=()=>sound.pause()
  for(const el of [video,sound])el.addEventListener('error',fail,{signal:local})
  for(const name of ['pause','ended','seeking','waiting'])video.addEventListener(name,pauseSound,{signal:local})
  for(const name of ['playing','seeked'])video.addEventListener(name,startSound,{signal:local})
  video.addEventListener('timeupdate',sync,{signal:local})
  video.addEventListener('volumechange',()=>{
    sound.muted=video.muted
    sound.volume=video.volume
  },{signal:local})
  video.addEventListener('ratechange',()=>{sound.playbackRate=video.playbackRate},{signal:local})
  video.src=pair.video.url
  sound.src=pair.audio.url
  void Promise.all([video.play(),sound.play()]).catch(e=>{if(e.name!=='AbortError')fail()})
}
