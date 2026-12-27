import {documentPreview} from '../documents/documents'
import {diskThreshold} from '../files/scratch'
import {kindOf,validate} from '../files/files'
import {checkedFile} from './drive'
import {fileLimit,read,request,tooLarge,type Report,type Source} from './source'

const corrupt = 'The file appears incomplete or damaged. Try another link.'
const silentMovies=new WeakSet<File>()
export const hasAudioTrack=(file:File)=>!silentMovies.has(file)

// Check the handler type inside each track's mdia box. Audio-only MP4s
// (including ones with a poster) cannot qualify as a video.
function trackTypes(view:DataView){
  const types=new Set<number>()
  const parents=[0x6d6f6f76,0x7472616b,0x6d646961] // moov, trak, mdia
  function visit(start:number,end:number,depth:number){
    for(let at=start;at+8<=end;){
      const type=view.getUint32(at+4)
      let size=view.getUint32(at) || end-at
      const header=size===1?16:8
      if(at+header>end)throw Error(corrupt)
      if(header===16)size=Number(view.getBigUint64(at+8))
      if(size<header || at+size>end)throw Error(corrupt)
      if(type===parents[depth])visit(at+header,at+size,depth+1)
      if(depth===3 && type===0x68646c72 && size>=header+12)types.add(view.getUint32(at+header+8)) // hdlr
      at+=size
    }
  }
  visit(0,view.byteLength,0)
  return types
}

// Metadata at the front of a fast-start MP4 can load even when the transfer
// ended halfway through the media. Walk the outer boxes without copying mdat.
async function checkMovie(file: File, signal: AbortSignal) {
  let offset=0, movie=false, media=false
  for(let i=0; offset<file.size && i<4096; i++){
    signal.throwIfAborted()
    const view=new DataView(await file.slice(offset,offset+16).arrayBuffer())
    if(view.byteLength<8)throw Error(corrupt)
    const kind=view.getUint32(4)
    let length=view.getUint32(0)
    if(length===1){
      if(view.byteLength<16)throw Error(corrupt)
      length=Number(view.getBigUint64(8))
      if(length<16)throw Error(corrupt)
    }else if(length===0) length=file.size-offset
    if(length<8 || length>file.size-offset)throw Error(corrupt)
    if(kind===0x6d6f6f76){
      if(file.type==='video/mp4' || file.type==='video/quicktime' || file.type==='audio/mp4'){
        if(length>24*1024*1024 || movie)throw Error(corrupt)
        const tracks=trackTypes(new DataView(await file.slice(offset,offset+length).arrayBuffer()))
        if(file.type==='audio/mp4'){
          if(!tracks.has(0x736f756e))throw Error('This link has no audio track.')
        }else{
          if(!tracks.has(0x76696465))throw Error('This link has no video track.') // vide
          if(!tracks.has(0x736f756e))silentMovies.add(file) // soun
        }
      }
      movie=true
    }
    if(kind===0x6d646174 && length>8)media=true // mdat
    offset+=length
  }
  if(offset!==file.size || !movie || !media)throw Error(corrupt)
}

// Decode real samples before making a local download URL available. This
// rejects mislabeled audio-only MP4s as well as files with just a valid header.
async function checkPlayback(file: File, signal: AbortSignal, retry: boolean, report:Report) {
  signal.throwIfAborted()
  const video=kindOf(file)==='video'
  const player=document.createElement(video?'video':'audio')
  const url=URL.createObjectURL(file)
  player.preload='auto'
  player.muted=true
  if(player instanceof HTMLVideoElement)player.playsInline=true
  if(retry){
    // Some mobile WebKit decoders stop loading media detached from the page.
    // Keep the second probe in the document without playing it or taking focus.
    player.setAttribute('aria-hidden','true')
    player.style.cssText='position:fixed;inset:0;width:1px;height:1px;opacity:0;pointer-events:none'
    document.body.append(player)
  }
  let poll=0
  const events=new AbortController()
  try{
    await new Promise<void>((resolve,reject)=>{
      const options={signal:events.signal}
      const fail=()=>reject(Error('This browser couldn’t play the file. Try another link.'))
      let nudged=false, target=0
      // A detached WebKit player can have a decoded frame without delivering
      // loadeddata or seeked. Check its actual state on events and a short poll.
      const inspect=()=>{
        if(player.error)return fail()
        if(player.seeking || player.readyState<HTMLMediaElement.HAVE_METADATA)return
        const duration=player.duration
        // A little way into the clip avoids many black opening frames.
        // Use the verification decoder so playback still starts at zero.
        if(report.preview && video && !nudged && !target && Number.isFinite(duration) && duration>.4){
          nudged=true
          try{player.currentTime=Math.min(.8,duration*.14)}catch{fail()}
          return
        }
        if(player.readyState<HTMLMediaElement.HAVE_CURRENT_DATA){
          // Request a still without playing audio, just like the visible preview.
          if(!nudged && !target && duration>0.1){
            nudged=true
            try{player.currentTime=0.01}catch{fail()}
          }
          return
        }
        if(player instanceof HTMLVideoElement && (!player.videoWidth || !player.videoHeight))return fail()
        if(!(duration>0))return fail()
        if(!target && player instanceof HTMLVideoElement)report.preview?.(player)
        if(!Number.isFinite(duration) || duration<0.4)return resolve()
        if(target){
          if(player.currentTime>=target-0.05)resolve()
          return
        }
        // A second probe avoids a possible gap between the final video and audio samples.
        target=duration-(retry?Math.min(1,duration/4):0.15)
        try{player.currentTime=target}catch{fail()}
      }
      signal.addEventListener('abort',()=>reject(signal.reason),options)
      player.addEventListener('error',fail,options)
      for(const event of ['loadedmetadata','loadeddata','canplay','seeked','timeupdate']){
        player.addEventListener(event,inspect,options)
      }
      poll=window.setInterval(inspect,200)
      player.src=url
      player.load()
    })
  }finally{
    window.clearInterval(poll)
    events.abort()
    player.pause()
    player.removeAttribute('src')
    player.load()
    player.remove()
    URL.revokeObjectURL(url)
  }
}

async function checkMedia(file:File,signal:AbortSignal,report:Report){
  const movie=['video/mp4','video/quicktime','audio/mp4'].includes(file.type)
  let checked=false
  for(const retry of [false,true]){
    signal.throwIfAborted()
    if(retry)report('Retrying playback on this device…')
    const timeout=AbortSignal.timeout(retry?8000:6000)
    const stop=AbortSignal.any([signal,timeout])
    try{
      if(movie && !checked){
        // Blob.slice().arrayBuffer() itself has no cancellation API.
        await new Promise<void>((resolve,reject)=>{
          const abort=()=>reject(stop.reason)
          stop.addEventListener('abort',abort,{once:true})
          checkMovie(file,stop).then(resolve,reject).finally(()=>stop.removeEventListener('abort',abort))
        })
        checked=true
      }
      if(!retry)report('Checking '+(kindOf(file)==='video'?'video':'audio')+' playback…')
      await checkPlayback(file,stop,retry,report)
      return
    }catch(error){
      signal.throwIfAborted()
      if(!timeout.aborted)throw error
      if(retry)throw Error('Playback check timed out. Try again.')
      // Retry this same file with a fresh decoder before asking any other source.
    }
  }
}

export async function verifyFile(file: File, signal: AbortSignal, report:Report){
  signal.throwIfAborted()
  report('Checking the file…')
  const kind=kindOf(file)
  if(kind==='audio' || kind==='video'){
    await checkMedia(file,signal,report)
  }else if(kind==='image'){
    await validate(file,signal)
  }else if(kind==='pdf' || kind==='zip'){
    // Use the same local readers as the visible preview. Never extract files.
    if(kind==='pdf' && !/%%EOF\s*$/.test(await file.slice(-2048).text()))throw Error(corrupt)
    // Avoid allocating two PDF.js range buffers for large originals.
    // The visible reader can fail independently of saving a valid PDF.
    if(kind==='pdf' && file.size>=diskThreshold)return file
    const holder=document.createElement('div')
    const release=new AbortController()
    try{
      await documentPreview(holder,file,AbortSignal.any([signal,release.signal]))
      if(!holder.querySelector(kind==='pdf'?'canvas[aria-label]':'.document[data-entries]'))throw Error(corrupt)
    }catch{throw Error('The document couldn’t be verified. Check that it opens without a password.')}
    finally{release.abort()}
  }else throw Error('This file type can’t be checked here.')
  signal.throwIfAborted()
  return file
}

export async function fetchVerified(url:URL, name:string, signal:AbortSignal, report:Report, expected?:'video'|'image'|'audio'){
  return verifyResponse(await request(url,signal,'error'),name,signal,report,expected)
}

export async function verifyResponse(source:Source,name:string,signal:AbortSignal,report:Report,expected?:'video'|'image'|'audio'){
  if(expected==='video' && source.type && !/^(?:video\/|application\/octet-stream$)/i.test(source.type)){
    await source.body.cancel()
    throw Error('This link didn’t return a video. Paste a public video link.')
  }
  if(source.type && !/^(?:(?:audio|video|image)\/[-+.\w]+|application\/(?:pdf|zip|x-zip-compressed|octet-stream|ogg))$/i.test(source.type)){
    await source.body.cancel()
    throw Error('The host returned a page or an unsupported file.')
  }
  const data=await read(source,signal,fileLimit,tooLarge,report)
  report.preview?.('complete')
  if(source.size && data.size!==source.size)throw Error(corrupt)
  const file=await checkedFile(data,source.type,name)
  if(expected && kindOf(file)!==expected)throw Error('The provider returned the wrong file type.')
  return verifyFile(file,signal,report)
}
