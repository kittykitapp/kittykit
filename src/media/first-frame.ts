import {track} from '../analytics/analytics'
import {read,request} from '../sources/source'

export type FrameSample = Blob | HTMLVideoElement | URL | {clip:Blob} | 'complete' | null

// Only publisher thumbnail routes chosen by the app may be requested. Decode
// a bounded raster blob locally, without cookies, referrer or third-party HTML.
async function loadCover(url:URL,signal:AbortSignal){
  const stop=AbortSignal.any([signal,AbortSignal.timeout(5000)])
  const source=await request(url,stop,'error')
  if(!/^image\/(jpeg|webp|png)$/.test(source.type)){
    await source.body.cancel()
    return
  }
  const bytes=await read(source,stop,768*1024,'Cover too large')
  stop.throwIfAborted()
  const image=new Image()
  const src=URL.createObjectURL(bytes)
  try{
    image.alt='Post thumbnail'
    image.className='postCover'
    image.src=src
    await image.decode()
    if(image.naturalWidth>=120 && image.naturalHeight>=80)return image
  }finally{URL.revokeObjectURL(src)}
}

export function firstFrame(pane:HTMLElement,signal:AbortSignal,youtubeId?:string){
  let stop:(()=>void)|undefined
  let still:HTMLCanvasElement|undefined
  let cover:AbortController|undefined
  const stage=document.createElement('div')
  stage.className='earlyFrame'
  function removeCover(){
    cover?.abort()
    stage.querySelector('img')?.remove()
  }
  function thumbnail(url:URL){
    removeCover()
    cover=new AbortController()
    const current=AbortSignal.any([signal,cover.signal])
    void loadCover(url,current).then(image=>{
      if(!image || current.aborted || still || !pane.isConnected)return
      stage.prepend(image)
      pane.prepend(stage)
      track('cover_preview')
    }).catch(()=>{/* An optional thumbnail never delays the movie. */})
  }
  if(youtubeId && /^[\w-]{11}$/.test(youtubeId)){
    thumbnail(new URL('https://i.ytimg.com/vi/'+youtubeId+'/mqdefault.jpg'))
  }
  function clear(){
    stop?.()
    still?.remove()
    still=undefined
    if(!youtubeId || signal.aborted || pane.classList.contains('unavailable'))removeCover()
    if(!stage.childElementCount)stage.remove()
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
      removeCover()
      stage.prepend(frame)
      pane.prepend(stage)
      track('frame_preview')
    }
    still=frame
  }
  return (sample:FrameSample)=>{
    if(!sample)return clear()
    if(signal.aborted || (still && sample instanceof Blob))return
    if(sample instanceof URL)return thumbnail(sample)
    stop?.()
    // Release the temporary decoder before validating the full file.
    if(sample==='complete')return
    if(sample instanceof HTMLVideoElement)return draw(sample)
    const clip=!(sample instanceof Blob)
    const probe=document.createElement('video')
    probe.muted=true
    probe.playsInline=true
    probe.preload='auto'
    probe.setAttribute('aria-hidden','true')
    probe.className='peekMovie'
    const url=URL.createObjectURL(clip?sample.clip:sample)
    const timer=window.setTimeout(release,5000)
    let nudge=0
    function cancelWatch(){
      window.clearTimeout(timer)
      window.clearTimeout(nudge)
      probe.onloadeddata=probe.oncanplay=probe.onseeked=probe.onloadedmetadata=null
    }
    const play=document.createElement('button')
    function release(){
      cancelWatch()
      probe.onerror=probe.onended=null
      play.remove()
      probe.pause()
      probe.removeAttribute('src')
      probe.load()
      probe.remove()
      URL.revokeObjectURL(url)
      stop=undefined
    }
    stop=release
    // A seek at loadedmetadata can invalidate Firefox's first loadeddata
    // event. Nudge only if the decoder really stalls at metadata.
    probe.onloadedmetadata=()=>{
      nudge=window.setTimeout(()=>{
        if(probe.readyState<2 && probe.duration>.1)probe.currentTime=.01
      },220)
    }
    probe.onloadeddata=probe.oncanplay=probe.onseeked=()=>{
      if(probe.readyState<2 || probe.seeking || !probe.videoWidth)return
      cancelWatch()
      if(!still)draw(probe)
      if(!clip || !still)return release()
      play.type='button'
      play.className='peekPlay'
      const rewind=()=>{
        probe.pause()
        probe.currentTime=0
        probe.classList.remove('showPeek')
        play.setAttribute('aria-label','Play a muted preview')
      }
      rewind()
      play.onclick=()=>{
        if(!probe.paused)return rewind()
        track('preview_tap')
        probe.classList.add('showPeek')
        play.setAttribute('aria-label','Stop preview')
        void probe.play().catch(()=>{if(stop===release)release()})
      }
      probe.onended=rewind
      stage.append(probe,play)
    }
    probe.onerror=release
    // Keep the probe attached for WebKit without placing it in the player.
    document.body.append(probe)
    probe.src=url
    probe.load()
  }
}
