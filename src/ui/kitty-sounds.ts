import meow from '../sounds/Kitty-Meow.mp3?url'
import purr from '../sounds/Kitty-Purr.mp3?url'
import {track} from '../analytics/analytics'

const key='kittykit.petSounds'
let enabled=true
let context:AudioContext|undefined
const clips=new Map<string,Promise<AudioBuffer>>()
let current:{source:AudioBufferSourceNode,gain:GainNode}|undefined
let sequence=0, release=0, voice=0, idle=0

function canPlay(){
  return enabled && !document.hidden && !Array.from(document.querySelectorAll<HTMLMediaElement>('#media video,#media audio'))
    .some(media=>!media.paused && !media.ended)
}

// Leave the audio device free between visits to Kitty, especially on phones.
function rest(){
  clearTimeout(idle)
  idle=window.setTimeout(()=>{
    if(!current && context?.state==='running')void context.suspend().catch(()=>{})
  },4000)
}

// Unlock on the gesture itself. Some touch browsers wait until the finger lifts.
function wake(){
  if(!canPlay() || !window.AudioContext)return
  try{
    context??=new AudioContext()
    if(context.state!=='running')void context.resume().catch(()=>{})
    rest()
    return context
  }catch{/* Visual reactions still work without audio. */}
}

function clip(ctx:AudioContext,url:string){
  let pending=clips.get(url)
  if(!pending){
    pending=fetch(url).then(async response=>{
      if(!response.ok)throw Error('Sound unavailable')
      return ctx.decodeAudioData(await response.arrayBuffer())
    })
    clips.set(url,pending)
    pending.catch(()=>clips.delete(url))
  }
  return pending
}

function stop(fade=0.04){
  sequence++
  clearTimeout(release)
  if(context)rest()
  if(!current)return
  const {source,gain}=current
  current=undefined
  const now=source.context.currentTime
  gain.gain.linearRampToValueAtTime(0,now+fade)
  source.stop(now+fade)
}

export async function playKittySound(held=false){
  const ctx=wake()
  if(!ctx || (!held && current))return
  stop()
  const ticket=sequence
  // Bound even a missed release, and discard a delayed tap on a locked browser.
  release=window.setTimeout(()=>stop(),held?30000:1200)
  try{
    const buffer=await clip(ctx,held?purr:meow)
    if(ticket!==sequence || !canPlay())return
    const source=ctx.createBufferSource(), gain=ctx.createGain()
    source.buffer=buffer
    source.loop=held
    source.playbackRate.value=held?1:[1,1.09,0.96][voice++%3]
    gain.gain.value=held?0.71:0.46
    source.connect(gain).connect(ctx.destination)
    source.onended=()=>{
      source.disconnect()
      gain.disconnect()
      if(current?.source===source)current=undefined
    }
    source.start()
    current={source,gain}
  }catch{/* A missing sound should never interrupt a preview. */}
}

export function setupSoundSwitch(button:HTMLButtonElement){
  try{enabled=localStorage.getItem(key)!=='off'}catch{}
  const render=()=>button.setAttribute('aria-checked',String(enabled))
  render()
  button.onclick=()=>{
    enabled=!enabled
    if(!enabled)stop()
    render()
    const value=enabled?'on':'off'
    try{localStorage.setItem(key,value)}catch{}
    track('cat_sound_change',{cat_sound:value})
  }
}

export function setupPetting(cat:HTMLButtonElement,canPet:(y:number)=>boolean,react:(held:boolean)=>void){
  let press:{id:number,x:number,timer:number}|undefined
  let stroked=false
  function stroke(){
    if(!press || stroked)return
    stroked=true
    react(true)
    void playKittySound(true)
  }
  function reset(){
    if(press)clearTimeout(press.timer)
    press=undefined
  }
  function cancel(){
    reset()
    stop()
  }
  cat.onpointerdown=event=>{
    if(!event.isPrimary || event.button!==0 || !canPet(event.clientY))return
    reset()
    stroked=false
    cat.setPointerCapture(event.pointerId)
    press={id:event.pointerId,x:event.clientX,timer:window.setTimeout(stroke,350)}
    const ctx=wake()
    if(ctx)void clip(ctx,meow)
  }
  cat.onpointermove=event=>{
    if(press?.id===event.pointerId && Math.abs(event.clientX-press.x)>14)stroke()
  }
  cat.onpointerup=event=>{
    if(press?.id!==event.pointerId)return
    reset()
    if(stroked){
      wake()
      clearTimeout(release)
      release=window.setTimeout(()=>stop(0.18),580)
    }
  }
  cat.onlostpointercapture=cat.onpointercancel=event=>{
    if(press?.id===event.pointerId)cancel()
  }
  cat.onclick=event=>{
    if(event.detail && (stroked || !canPet(event.clientY)))return
    react(false)
    void playKittySound()
  }
  document.addEventListener('play',event=>{
    if(event.target instanceof HTMLMediaElement)cancel()
  },true)
  document.addEventListener('visibilitychange',()=>{if(document.hidden)cancel()})
  window.addEventListener('pagehide',cancel)
  window.addEventListener('blur',cancel)
}
