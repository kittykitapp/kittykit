import {fileType} from '../files/files'
import {encode,imageCopy} from '../files/prepare'
import {zipCopy} from '../files/file-zip'

type Report=(label:string,percent?:number)=>void

// Canvas flattens multi-frame images. Only re-encode known stills and keep
// animated or multi-resolution originals intact inside a lossless archive.
async function still(file:File,type:string){
  if(['image/bmp','image/jpeg'].includes(type))return true
  if(type!=='image/png' && type!=='image/webp')return false
  const data=new DataView(await file.slice(0,65536).arrayBuffer())
  const png=type==='image/png'
  for(let i=png?8:12;i+8<=data.byteLength;){
    const tag=data.getUint32(png?i+4:i)
    if(tag===0x6163544c || tag===0x414e494d)return false // acTL, ANIM
    if(tag===0x49444154 || tag===0x56503820 || tag===0x5650384c)return true // IDAT, VP8, VP8L
    const size=data.getUint32(png?i:i+4,!png)
    i+=size+(png?12:8+size%2)
  }
  return false
}

export async function compressMedia(file:File,player:HTMLImageElement|HTMLMediaElement,
  signal:AbortSignal,report:Report){
  const zip=()=>zipCopy(file,signal,p=>report('Compressing',p))
  if(player instanceof HTMLImageElement){
    const type=fileType(file.name,file.type)
    if(!await still(file,type))return zip()
    signal.throwIfAborted()
    const target=type==='image/jpeg'?'jpeg':'webp'
    try{
      const out=await imageCopy(player,file.name,target,signal,.74)
      return {...out,name:out.name.replace(/\.[^.]+$/,'-compressed.'+target)}
    }catch{
      signal.throwIfAborted()
      return zip()
    }
  }
  if(player instanceof HTMLAudioElement){
    // Aim below the source bitrate, including when the input is already MP3.
    const rate=player.duration>0?file.size*8/(1000*player.duration):192
    const kbps=[128,112,96,80,64,56,48,40].find(k=>k<=rate*.78) ?? 32
    return encode(file,'mp3',signal,report,undefined,undefined,kbps)
  }
  if(player instanceof HTMLVideoElement){
    let short=Math.min(player.videoWidth,player.videoHeight)
    if(!short && import.meta.env.MODE==='videos'){
      short=await (await import('../files/compress')).av1ShortEdge(file).catch(()=>undefined) || 0
    }
    signal.throwIfAborted()
    if(short<4)return zip()
    const target=Math.min(720,Math.floor(short*7/20)*2)
    if(import.meta.env.MODE==='videos')return (await import('../files/compress')).compress(file,target,signal,report)
    return encode(file,'mp4',signal,report,target)
  }
  return zip()
}
