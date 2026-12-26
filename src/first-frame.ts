import {track} from './analytics'

// Sample the same response being saved. A fast-start movie may decode before
// its last byte arrives. Others supply the first frame during playback checks.
export type FrameSample = Blob | HTMLVideoElement | 'complete' | null
export function firstFrame(pane:HTMLElement,signal:AbortSignal){
  let stop:(()=>void)|undefined
  let still:HTMLCanvasElement|undefined
  function clear(){
    stop?.()
    still?.remove()
    still=undefined
  }
  signal.addEventListener('abort',clear,{once:true})
  function draw(player:HTMLVideoElement){
    if(signal.aborted || !pane.isConnected || player.readyState<2 || !player.videoWidth)return
    const scale=Math.min(1,760/Math.max(player.videoWidth,player.videoHeight))
    const frame=document.createElement('canvas')
    frame.width=Math.max(1,Math.round(player.videoWidth*scale))
    frame.height=Math.max(1,Math.round(player.videoHeight*scale))
    const ctx=frame.getContext('2d')
    if(!ctx)return
    try{ctx.drawImage(player,0,0,frame.width,frame.height)}catch{return}
    frame.setAttribute('aria-label','Video preview')
    if(still)still.replaceWith(frame)
    else{
      pane.prepend(frame)
      track('frame_preview')
    }
    still=frame
  }
  return (sample:FrameSample)=>{
    if(!sample)return clear()
    if(signal.aborted || (still && sample instanceof Blob))return
    stop?.()
    // Release the partial movie before the full-file decoder starts, retaining
    // the still. Short transfers should never need two decoders on a phone.
    if(sample==='complete')return
    if(sample instanceof HTMLVideoElement)return draw(sample)
    const probe=document.createElement('video')
    probe.muted=true
    probe.playsInline=true
    probe.preload='auto'
    const url=URL.createObjectURL(sample)
    // Let quick responses finish before spending resources decoding a prefix.
    const start=window.setTimeout(()=>{probe.src=url},180)
    const timer=window.setTimeout(release,5000)
    function release(){
      window.clearTimeout(start)
      window.clearTimeout(timer)
      probe.onloadeddata=probe.onerror=probe.onloadedmetadata=null
      probe.removeAttribute('src')
      probe.load()
      URL.revokeObjectURL(url)
      stop=undefined
    }
    stop=release
    probe.onloadedmetadata=()=>{if(probe.readyState<2 && probe.duration>.1)probe.currentTime=.01}
    probe.onloadeddata=()=>{draw(probe);release()}
    probe.onerror=release
  }
}
